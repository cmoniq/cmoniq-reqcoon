import { hashArtefactText } from "../core/hash.js"
import type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedSrqNode,
  EvaluatedUcNode,
  EvaluatedVisionNode,
  SystemAlignmentReport,
} from "../core/types.js"
import type { RecordsAuditNode } from "./model.js"

/**
 * Deterministic chain-node resolution and disk hashing for `session-audit` records (SRQ-REQ-095).
 *
 * Connected requirement and linked-file hashes are always derived from `reqcoon`'s live graph
 * and files on disk, matching `reqoncile`'s node hash format pre-land and post-land.
 */

const REQUIREMENT_ID_PATTERN = /^(VIS|PRQ|EPI|UC|SRQ)-[A-Z0-9]+-\d+$/
const WORKFLOW_ID_PATTERN = /^WF-[A-Z]{2,4}-\d{2,3}$/
const MISSING_NODE_HASH = "MISSING"

/** Resolved start node kind for a session audit. */
export type AuditStartNodeKind =
  | "vision"
  | "product-requirement"
  | "epic"
  | "use-case"
  | "system-requirement"
  | "workflow"
  | "implementation"
  | "test"
  | "document"
  | "reference"

/** A resolved start node within a system alignment report. */
export interface ResolvedAuditStartNode {
  readonly id: string
  readonly kind: AuditStartNodeKind
}

function findVision(system: SystemAlignmentReport, id: string): EvaluatedVisionNode | undefined {
  return (system.visions ?? []).find((vision) => vision.id === id)
}

function findPrq(system: SystemAlignmentReport, id: string): EvaluatedPrqNode | undefined {
  return system.prqs.find((prq) => prq.id === id)
}

function findEpic(
  system: SystemAlignmentReport,
  id: string,
): { readonly prq: EvaluatedPrqNode; readonly epic: EvaluatedEpicNode } | undefined {
  for (const prq of system.prqs) {
    const epic = prq.epics.find((entry) => entry.id === id)
    if (epic) return { prq, epic }
  }
  return undefined
}

function findUc(
  system: SystemAlignmentReport,
  id: string,
): { readonly prq?: EvaluatedPrqNode; readonly epic?: EvaluatedEpicNode; readonly uc: EvaluatedUcNode } | undefined {
  for (const prq of system.prqs) {
    for (const epic of prq.epics) {
      const uc = epic.ucs.find((entry) => entry.id === id)
      if (uc) return { prq, epic, uc }
    }
    const direct = prq.directUcs.find((entry) => entry.id === id)
    if (direct) return { prq, uc: direct }
  }
  const unattached = system.unattachedUcs.find((entry) => entry.id === id)
  return unattached ? { uc: unattached } : undefined
}

function findSrq(system: SystemAlignmentReport, id: string): EvaluatedSrqNode | undefined {
  return system.srqs.find((srq) => srq.id === id)
}

function visionsAbovePrq(system: SystemAlignmentReport, prq: EvaluatedPrqNode): readonly EvaluatedVisionNode[] {
  const byId = new Map<string, EvaluatedVisionNode>()
  for (const visId of prq.visions ?? []) {
    const found = findVision(system, visId)
    if (found) byId.set(found.id, found)
  }
  for (const vision of system.visions ?? []) {
    if (vision.prqs.some((child) => child.id === prq.id)) byId.set(vision.id, vision)
  }
  return [...byId.values()]
}

function fileKindOf(
  system: SystemAlignmentReport,
  filePath: string,
): "implementation" | "test" | "document" | "reference" | undefined {
  for (const srq of system.srqs) {
    if (srq.impl.some((f) => f.path === filePath)) return "implementation"
    if (srq.tests.some((f) => f.path === filePath)) return "test"
    if (srq.docs.some((f) => f.path === filePath)) return "document"
    if ((srq.references ?? []).some((f) => f.path === filePath)) return "reference"
  }
  if (system.reverseImpl.some((row) => row.path === filePath)) return "implementation"
  return undefined
}

function filesOfSrq(
  srq: EvaluatedSrqNode,
): readonly { path: string; kind: "implementation" | "test" | "document" | "reference"; hash: string }[] {
  return [
    ...srq.impl.map((f) => ({ path: f.path, kind: "implementation" as const, hash: f.exists && f.sha256 ? f.sha256 : MISSING_NODE_HASH })),
    ...srq.tests.map((f) => ({ path: f.path, kind: "test" as const, hash: f.exists && f.sha256 ? f.sha256 : MISSING_NODE_HASH })),
    ...srq.docs
      .filter((f) => f.path !== srq.file)
      .map((f) => ({ path: f.path, kind: "document" as const, hash: f.exists && f.sha256 ? f.sha256 : MISSING_NODE_HASH })),
    ...(srq.references ?? []).map((f) => ({
      path: f.path,
      kind: "reference" as const,
      hash: f.exists && f.sha256 ? f.sha256 : MISSING_NODE_HASH,
    })),
  ]
}

/** Resolve a requirement ID or project-relative file path inside one system report. */
export function resolveAuditStartNode(
  system: SystemAlignmentReport,
  nodeId: string,
): ResolvedAuditStartNode | undefined {
  if (WORKFLOW_ID_PATTERN.test(nodeId)) {
    const wf = (system.workflows ?? []).find((entry) => entry.id === nodeId)
    return wf ? { id: wf.id, kind: "workflow" } : undefined
  }
  if (REQUIREMENT_ID_PATTERN.test(nodeId)) {
    if (findSrq(system, nodeId)) return { id: nodeId, kind: "system-requirement" }
    if (findUc(system, nodeId)) return { id: nodeId, kind: "use-case" }
    if (findEpic(system, nodeId)) return { id: nodeId, kind: "epic" }
    if (findPrq(system, nodeId)) return { id: nodeId, kind: "product-requirement" }
    if (findVision(system, nodeId)) return { id: nodeId, kind: "vision" }
    return undefined
  }
  const normalized = nodeId.replace(/\\/g, "/").replace(/^\.\//, "")
  const kind = fileKindOf(system, normalized)
  return kind ? { id: normalized, kind } : undefined
}

/**
 * Collect connected requirement and linked-file nodes with deterministic disk hashes,
 * matching `reqoncile`'s `recordNodes(connectedNodes(...))` node set.
 */
export function collectAuditChainNodes(
  system: SystemAlignmentReport,
  start: ResolvedAuditStartNode,
  workspaceSystems?: readonly SystemAlignmentReport[],
): readonly RecordsAuditNode[] {
  const reqNodes: RecordsAuditNode[] = []
  const fileNodes: RecordsAuditNode[] = []
  const workflowNodes: RecordsAuditNode[] = []
  const seenReq = new Set<string>()
  const seenFiles = new Set<string>()
  const seenWorkflows = new Set<string>()
  const workflowById = new Map((system.workflows ?? []).map((wf) => [wf.id, wf]))
  for (const other of workspaceSystems ?? []) {
    for (const wf of other.workflows ?? []) {
      if (!workflowById.has(wf.id)) workflowById.set(wf.id, wf)
    }
  }

  const addReq = (id: string, hash: string): void => {
    if (seenReq.has(id)) return
    seenReq.add(id)
    reqNodes.push({ id, kind: "requirement", hash })
  }
  const addWorkflow = (wfId: string): void => {
    if (seenWorkflows.has(wfId)) return
    const wf = workflowById.get(wfId)
    if (!wf) return
    seenWorkflows.add(wfId)
    workflowNodes.push({ id: wf.id, kind: "workflow", hash: wf.workflowHash })
  }
  const addArtefact = (id: string, file: string, contentHash?: string): void => {
    const hash =
      contentHash || (file ? hashArtefactText(system.rootDir, file) || MISSING_NODE_HASH : MISSING_NODE_HASH)
    addReq(id, hash)
  }
  const addFile = (path: string, kind: "implementation" | "test" | "document" | "reference", hash: string): void => {
    if (seenFiles.has(path)) return
    seenFiles.add(path)
    fileNodes.push({ id: path, kind, hash })
  }
  const addVisions = (prq: EvaluatedPrqNode | undefined): void => {
    if (!prq) return
    for (const vis of visionsAbovePrq(system, prq)) addArtefact(vis.id, vis.file, vis.contentHash)
  }
  const addSrqWithFiles = (srq: EvaluatedSrqNode): void => {
    addReq(srq.id, srq.srqHash)
    for (const file of filesOfSrq(srq)) addFile(file.path, file.kind, file.hash)
    for (const wfId of srq.workflows ?? []) addWorkflow(wfId)
  }
  const collectUc = (uc: EvaluatedUcNode): void => {
    addArtefact(uc.id, uc.file)
    for (const wfId of uc.workflows ?? []) addWorkflow(wfId)
    const ids = new Set(uc.srqs.map((s) => s.id))
    for (const srq of system.srqs) {
      if (ids.has(srq.id)) addSrqWithFiles(srq)
    }
  }
  const collectPrq = (prq: EvaluatedPrqNode): void => {
    addArtefact(prq.id, prq.file, prq.contentHash)
    for (const epic of prq.epics) {
      addArtefact(epic.id, epic.file)
      for (const uc of epic.ucs) collectUc(uc)
    }
    for (const uc of prq.directUcs) collectUc(uc)
  }

  if (start.kind === "workflow") {
    const wf = workflowById.get(start.id)
    if (!wf) throw new Error(`Unknown workflow "${start.id}" in "${system.id}".`)
    addWorkflow(wf.id)
    for (const reqId of wf.tracesTo) {
      const srq = findSrq(system, reqId)
      if (srq) {
        addSrqWithFiles(srq)
        continue
      }
      const ucFound = findUc(system, reqId)
      if (ucFound) {
        addArtefact(ucFound.uc.id, ucFound.uc.file)
      }
    }
    for (const proof of wf.proofs) {
      addFile(proof.path, "test", proof.exists && proof.sha256 ? proof.sha256 : MISSING_NODE_HASH)
    }
    return [...reqNodes, ...workflowNodes, ...fileNodes]
  }

  if (
    start.kind === "implementation" ||
    start.kind === "test" ||
    start.kind === "document" ||
    start.kind === "reference"
  ) {
    let matchedHash: string | undefined
    for (const srq of system.srqs) {
      const hit = filesOfSrq(srq).find((f) => f.path === start.id)
      if (!hit) continue
      addReq(srq.id, srq.srqHash)
      matchedHash = hit.hash
    }
    const diskHash = matchedHash ?? (hashArtefactText(system.rootDir, start.id) || MISSING_NODE_HASH)
    addFile(start.id, start.kind, diskHash)
    return [...reqNodes, ...fileNodes]
  }

  if (start.kind === "system-requirement") {
    const srq = findSrq(system, start.id)
    if (!srq) throw new Error(`Unknown system requirement "${start.id}" in "${system.id}".`)
    for (const ucId of srq.serves) {
      const found = findUc(system, ucId)
      if (!found) continue
      addVisions(found.prq)
      if (found.prq) addArtefact(found.prq.id, found.prq.file, found.prq.contentHash)
      if (found.epic) addArtefact(found.epic.id, found.epic.file)
      addArtefact(found.uc.id, found.uc.file)
    }
    addSrqWithFiles(srq)
  } else if (start.kind === "use-case") {
    const found = findUc(system, start.id)
    if (!found) throw new Error(`Unknown use case "${start.id}" in "${system.id}".`)
    addVisions(found.prq)
    if (found.prq) addArtefact(found.prq.id, found.prq.file, found.prq.contentHash)
    if (found.epic) addArtefact(found.epic.id, found.epic.file)
    collectUc(found.uc)
  } else if (start.kind === "epic") {
    const found = findEpic(system, start.id)
    if (!found) throw new Error(`Unknown epic "${start.id}" in "${system.id}".`)
    addVisions(found.prq)
    addArtefact(found.prq.id, found.prq.file, found.prq.contentHash)
    addArtefact(found.epic.id, found.epic.file)
    for (const uc of found.epic.ucs) collectUc(uc)
  } else if (start.kind === "vision") {
    const vision = findVision(system, start.id)
    if (!vision) throw new Error(`Unknown vision "${start.id}" in "${system.id}".`)
    addArtefact(vision.id, vision.file, vision.contentHash)
    const childPrqs = system.prqs.filter(
      (prq) => (prq.visions ?? []).includes(vision.id) || vision.prqs.some((child) => child.id === prq.id),
    )
    for (const prq of childPrqs) collectPrq(prq)
  } else {
    const prq = findPrq(system, start.id)
    if (!prq) throw new Error(`Unknown product requirement "${start.id}" in "${system.id}".`)
    addVisions(prq)
    collectPrq(prq)
  }

  return [...reqNodes, ...workflowNodes, ...fileNodes]
}

/** Resolve the project-relative source file of a VIS, PRQ, EPI, or UC chain node. */
export function findChainArtefactFile(
  system: SystemAlignmentReport,
  nodeId: string,
): string | undefined {
  if (nodeId.startsWith("VIS-")) return findVision(system, nodeId)?.file
  if (nodeId.startsWith("PRQ-")) return findPrq(system, nodeId)?.file
  if (nodeId.startsWith("EPI-")) return findEpic(system, nodeId)?.epic.file
  if (nodeId.startsWith("UC-")) return findUc(system, nodeId)?.uc.file
  return undefined
}
