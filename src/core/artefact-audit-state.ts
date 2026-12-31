/**
 * Whole-chain semantic audit state for product requirements, epics, and use cases, plus
 * shared audit-change and difference helpers (SRQ-REQ-006, SRQ-REQ-008).
 *
 * Kept separate from `records-state.ts` so per-SRQ audit freshness and upper-tier chain
 * freshness each stay focused under the file-size budget without circular imports.
 */

import type { RecordsSemanticAuditRecord } from "../records/model.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import {
  requirementNodeMatchesCurrent,
  selectSemanticAudit,
  testResultChangedSinceAudit,
} from "./audit-freshness.js"
import { combineFileHashes } from "./hash.js"
import { getRecordsLookupIndex } from "./records-index.js"
import type { ReqoncileDifference, ReqoncileSrqAudit } from "./reqoncile-types.js"
import type { FileHashEntry, SrqTestStatus } from "./types.js"

/**
 * The groups of files and chain inputs of a requirement that changed since the audit was made.
 *
 * The groups are the kinds of artefacts a requirement depends on. An audit of a chain
 * names the files of the other requirements of the chain too, and unrelated sibling SRQs
 * say nothing about this requirement: the groups are therefore checked per path and per
 * upstream chain node.
 */
export interface AuditChanges {
  /** The requirement itself changed. */
  readonly requirement: boolean
  /** An implementation file of the requirement changed. */
  readonly implementation: boolean
  /** A test file of the requirement changed. */
  readonly tests: boolean
  /** A documentation file of the requirement changed. */
  readonly documentation: boolean
  /** A normative reference file of the requirement changed. */
  readonly references: boolean
  /** A traced workflow section (`WF-*`) of the requirement changed (SRQ-REQ-097). */
  readonly workflows: boolean
  /** An upstream/chain requirement node (`VIS`, `PRQ`, `EPI`, `UC`) named in the audit changed. */
  readonly chain: boolean
  /** A recorded test result covering this requirement changed since the audit. */
  readonly testResults: boolean
  /** Only the implementation changed: the requirement, docs, references, and upstream chain stayed as they were. */
  readonly implementationAlone: boolean
}

/** The audit of a requirement, with the change it has seen since it was made. */
export interface RequirementAudit extends ReqoncileSrqAudit {
  /** What changed since the audit was made. */
  readonly changes: AuditChanges
}

/** Current chain state for judging an audit of a PRQ, epic, or use case (SRQ-REQ-006, SRQ-REQ-008). */
export interface CurrentArtefactChainState {
  readonly systemId: string
  /** Accepted current hashes for the target node itself (`[contentHash, fileHash, textHash]`). */
  readonly selfHashes: readonly string[]
  /** Normative reference files declared on the target artefact. */
  readonly references: readonly FileHashEntry[]
  /** Traced workflow sections (`WF-*`) attached to the target artefact (SRQ-REQ-097). */
  readonly workflows?: readonly { readonly id: string; readonly workflowHash: string }[]
  /** Accepted current hashes for other chain artefacts (`VIS`, `PRQ`, `EPI`, `UC`) connected to the target. */
  readonly chainNodeHashes: ReadonlyMap<string, readonly string[]>
  /** Downstream SRQs in the subtree of this PRQ, epic, or use case. */
  readonly downstreamSrqs: readonly {
    readonly id: string
    readonly srqHash: string
    readonly wording: string
    readonly termsHash?: string
    readonly impl: readonly FileHashEntry[]
    readonly tests: readonly FileHashEntry[]
    readonly docs: readonly FileHashEntry[]
    readonly references: readonly FileHashEntry[]
    readonly workflows?: readonly { readonly id: string; readonly workflowHash: string }[]
    readonly localTestResult?: {
      readonly status: SrqTestStatus
      readonly generatedAt?: string
    }
  }[]
}

/** Set of stored system-version IDs belonging to one system, when known. */
export function systemVersionIdsFor(
  records: WorkspaceRecords,
  systemId: string | undefined,
): ReadonlySet<string> | undefined {
  if (!systemId) return undefined
  const ids = getRecordsLookupIndex(records).versionIdsByProject.get(systemId)
  return ids && ids.size > 0 ? ids : undefined
}

/** True when no tracked input to an audit has changed since it ran. */
export function isFreshChanges(changes: AuditChanges): boolean {
  return (
    !changes.requirement &&
    !changes.implementation &&
    !changes.tests &&
    !changes.documentation &&
    !changes.references &&
    !changes.workflows &&
    !changes.chain &&
    !changes.testResults
  )
}

/** Whether a report covers an SRQ. */
export function coversNode(report: RecordsSemanticAuditRecord, srqId: string): boolean {
  if (report.startNode === srqId) return true
  return report.nodes.some((node) => node.kind === "requirement" && node.id === srqId)
}

/** Whether a report covers any requirement tier node (PRQ, EPI, UC, or SRQ). */
export function coversAnyNode(report: RecordsSemanticAuditRecord, targetId: string): boolean {
  if (report.startNode === targetId) return true
  return report.nodes.some((node) => node.id === targetId)
}

/** The hashes of the nodes of an audit, as the cockpit counts them. */
export function auditHashes(
  report: RecordsSemanticAuditRecord,
  targetId: string,
): {
  srqHash: string
  implHash: string
  testHash: string
  docHash: string
} {
  const files = { impl: [] as FileHashEntry[], test: [] as FileHashEntry[], docs: [] as FileHashEntry[] }
  let srqHash = ""
  for (const node of report.nodes) {
    const entry: FileHashEntry = { path: node.id, exists: true, sha256: node.hash }
    if (node.id === targetId) {
      srqHash = node.hash
      continue
    }
    switch (node.kind) {
      case "implementation":
        files.impl.push(entry)
        break
      case "test":
        files.test.push(entry)
        break
      case "document":
        files.docs.push(entry)
        break
    }
  }
  return {
    srqHash,
    implHash: combineFileHashes(files.impl),
    testHash: combineFileHashes(files.test),
    docHash: combineFileHashes(files.docs),
  }
}

/** The key of a difference: the nodes it names, not the words of its evidence. */
function differenceKey(difference: { evidence: string; nodes: readonly string[] }): string {
  return [...difference.nodes].sort().join("|")
}

/**
 * The differences of the newest report, and the ones that are gone.
 *
 * A difference that an older report named and the newest one does not name any more is
 * `gone`: it was reported once and is not there any more.
 */
export function differenceStates(
  reports: readonly RecordsSemanticAuditRecord[],
  targetId: string,
  newest: RecordsSemanticAuditRecord,
  anyNodeKind = false,
): ReqoncileDifference[] {
  const open = newest.differences.map(
    (difference): ReqoncileDifference => ({
      evidence: difference.evidence,
      nodes: [...difference.nodes],
      status: "open",
    }),
  )
  const openKeys = new Set(open.map(differenceKey))
  const gone: ReqoncileDifference[] = []
  const seen = new Set<string>()
  for (const report of reports) {
    if (report.auditedAt >= newest.auditedAt) continue
    if (!(anyNodeKind ? coversAnyNode(report, targetId) : coversNode(report, targetId))) continue
    for (const difference of report.differences) {
      const key = differenceKey(difference)
      if (openKeys.has(key) || seen.has(key)) continue
      seen.add(key)
      gone.push({ evidence: difference.evidence, nodes: [...difference.nodes], status: "gone" })
    }
  }
  return [...open, ...gone]
}

/**
 * The audit of a product requirement, epic, or use case, with full-chain freshness
 * across itself, its upstream/connected chain artefacts, its downstream SRQs, linked
 * files, and test results (SRQ-REQ-006, SRQ-REQ-008).
 */
export function artefactAuditState(
  records: WorkspaceRecords | undefined,
  targetId: string,
  current: CurrentArtefactChainState,
): RequirementAudit | undefined {
  if (!records?.available) return undefined
  const index = getRecordsLookupIndex(records)
  const audits = index.auditsCoveringAnyNode(current.systemId, targetId)
  if (audits.length === 0) return undefined
  const systemVersionIds = systemVersionIdsFor(records, current.systemId)
  const changesFor = (candidate: RecordsSemanticAuditRecord): AuditChanges =>
    artefactAuditChanges(records, candidate, targetId, current, systemVersionIds)
  const report = selectSemanticAudit(
    audits,
    (candidate) => coversAnyNode(candidate, targetId),
    (candidate) => isFreshChanges(changesFor(candidate)),
  )
  if (!report) return undefined
  const hashes = auditHashes(report, targetId)
  const changes = changesFor(report)
  const matchesCurrentHashes = isFreshChanges(changes)
  return {
    srq: targetId,
    kind: report.kind,
    verdict: report.result,
    confidence: report.confidence,
    auditedAt: report.auditedAt,
    agent: report.auditor,
    ...(report.model ? { model: report.model } : {}),
    ...(report.kind === "session-audit" && report.sessionId ? { sessionId: report.sessionId } : {}),
    ...(report.kind === "session-audit" && report.requestId ? { requestId: report.requestId } : {}),
    reasoning: report.evidence,
    differences: differenceStates(audits, targetId, report, true),
    srqHash: hashes.srqHash,
    implHash: hashes.implHash,
    testHash: hashes.testHash,
    docHash: hashes.docHash,
    matchesCurrentHashes,
    changes,
  }
}

function artefactAuditChanges(
  records: WorkspaceRecords,
  report: RecordsSemanticAuditRecord,
  targetId: string,
  current: CurrentArtefactChainState,
  systemVersionIds: ReadonlySet<string> | undefined,
): AuditChanges {
  let requirement = false
  let implementation = false
  let tests = false
  let documentation = false
  let references = false
  let workflows = false
  let chain = false
  let testResults = false

  const srqById = new Map(current.downstreamSrqs.map((s) => [s.id, s]))
  const fileGroupByPath = new Map<string, "implementation" | "tests" | "documentation" | "references">()
  const fileHashByPath = new Map<string, string | undefined>()
  const workflowHashById = new Map<string, string>()

  for (const wf of current.workflows ?? []) {
    workflowHashById.set(wf.id, wf.workflowHash)
  }
  for (const ref of current.references) {
    fileGroupByPath.set(ref.path, "references")
    fileHashByPath.set(ref.path, ref.sha256)
  }
  for (const srq of current.downstreamSrqs) {
    for (const wf of srq.workflows ?? []) {
      workflowHashById.set(wf.id, wf.workflowHash)
    }
    for (const f of srq.impl) {
      fileGroupByPath.set(f.path, "implementation")
      fileHashByPath.set(f.path, f.sha256)
    }
    for (const f of srq.tests) {
      fileGroupByPath.set(f.path, "tests")
      fileHashByPath.set(f.path, f.sha256)
    }
    for (const f of srq.docs) {
      fileGroupByPath.set(f.path, "documentation")
      fileHashByPath.set(f.path, f.sha256)
    }
    for (const f of srq.references) {
      fileGroupByPath.set(f.path, "references")
      fileHashByPath.set(f.path, f.sha256)
    }
  }

  for (const node of report.nodes) {
    if (node.id === targetId) {
      if (current.selfHashes.length > 0 && !current.selfHashes.includes(node.hash)) {
        requirement = true
      }
      continue
    }
    const chainHashes = current.chainNodeHashes.get(node.id)
    if (chainHashes) {
      if (!chainHashes.includes(node.hash)) chain = true
      continue
    }
    const downstream = srqById.get(node.id)
    if (downstream) {
      const snapNode =
        report.systemVersionId !== undefined
          ? getRecordsLookupIndex(records).snapshotRequirementNode(
              report.systemVersionId,
              downstream.id,
            )
          : undefined
      if (
        !requirementNodeMatchesCurrent({
          auditedHash: node.hash,
          currentHash: downstream.srqHash,
          currentWording: downstream.wording,
          currentTermsHash: downstream.termsHash,
          auditedSnapshotNode: snapNode,
        })
      ) {
        chain = true
      }
      continue
    }
    if (node.kind === "workflow") {
      const currentWfHash = workflowHashById.get(node.id)
      if (currentWfHash !== undefined && currentWfHash !== node.hash) {
        workflows = true
      }
      continue
    }
    const group = fileGroupByPath.get(node.id)
    if (group && fileHashByPath.get(node.id) !== node.hash) {
      if (group === "implementation") implementation = true
      else if (group === "tests") tests = true
      else if (group === "references") references = true
      else documentation = true
    }
  }

  for (const [wfId] of workflowHashById) {
    if (!report.nodes.some((node) => node.kind === "workflow" && node.id === wfId)) {
      workflows = true
      break
    }
  }

  const index = getRecordsLookupIndex(records)
  const scopedTestReports = systemVersionIds
    ? (index.testReportsByProject.get(current.systemId) ?? [])
    : records.testReports
  const coveredDownstream = current.downstreamSrqs.filter((srq) =>
    report.nodes.some((node) => node.id === srq.id),
  )
  const srqsToCheck = coveredDownstream.length > 0 ? coveredDownstream : current.downstreamSrqs
  for (const srq of srqsToCheck) {
    if (
      testResultChangedSinceAudit({
        report,
        srqId: srq.id,
        testReports: scopedTestReports,
        systemVersionIds,
        hasLinkedTests: srq.tests.length > 0,
        ...(srq.localTestResult ? { localTestResult: srq.localTestResult } : {}),
      })
    ) {
      testResults = true
      break
    }
  }

  return {
    requirement,
    implementation,
    tests,
    documentation,
    references,
    workflows,
    chain,
    testResults,
    implementationAlone: implementation && !requirement && !documentation && !references && !workflows && !chain,
  }
}
