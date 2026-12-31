/**
 * Chain propagation and affected-entry assembly for change-start impact lookup (SRQ-REQ-022).
 *
 * Kept separate from `change-start.ts` so upward/downward chain propagation and entry
 * formatting stay isolated from direct signal matching.
 */

import {
  buildChainForEpic,
  buildChainForPrq,
  buildChainForSrq,
  buildChainForUc,
} from "./chain.js"
import {
  addMatchReason,
  collectArtefactsFromSrqs,
  type AffectedRequirementEntry,
  type LinkedArtefactsBundle,
} from "./change-start-signals.js"
import { buildTestsInfo } from "./show-tests.js"
import type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedSrqNode,
  EvaluatedUcNode,
  EvaluatedVisionNode,
  EvaluatedWorkflowNode,
  SystemAlignmentReport,
  SystemManifest,
  WorkspaceAlignmentReport,
} from "./types.js"
import { buildChainForVision } from "./vision-chain.js"
import { buildWorkspaceWorkflowLookup } from "./workflow-workspace.js"

/** Per-tier match reasons accumulated for one evaluated system. */
export interface SystemImpactReasons {
  readonly srqReasons: Map<string, Set<string>>
  readonly ucReasons: Map<string, Set<string>>
  readonly epiReasons: Map<string, Set<string>>
  readonly prqReasons: Map<string, Set<string>>
  readonly visReasons: Map<string, Set<string>>
}

/**
 * Propagate direct hits both downward (`VIS -> PRQ -> EPI -> UC -> SRQ`) and upward
 * (`SRQ -> UC -> EPI -> PRQ -> VIS`) so changing any requirement or linked file surfaces
 * every affected tier in its chain.
 */
export function propagateChainReasons(
  sys: SystemAlignmentReport,
  epics: readonly EvaluatedEpicNode[],
  ucs: readonly EvaluatedUcNode[],
  reasons: SystemImpactReasons,
): void {
  const { srqReasons, ucReasons, epiReasons, prqReasons, visReasons } = reasons

  for (const vis of sys.visions) {
    if (!visReasons.has(vis.id)) continue
    for (const prq of vis.prqs) addMatchReason(prqReasons, prq.id, `chain:${vis.id}`)
  }
  for (const prq of sys.prqs) {
    if (!prqReasons.has(prq.id)) continue
    for (const epi of prq.epics) addMatchReason(epiReasons, epi.id, `chain:${prq.id}`)
    for (const uc of prq.directUcs) addMatchReason(ucReasons, uc.id, `chain:${prq.id}`)
  }
  for (const epic of epics) {
    if (!epiReasons.has(epic.id)) continue
    for (const uc of epic.ucs) addMatchReason(ucReasons, uc.id, `chain:${epic.id}`)
  }
  for (const uc of ucs) {
    if (!ucReasons.has(uc.id)) continue
    for (const srq of uc.srqs) addMatchReason(srqReasons, srq.id, `chain:${uc.id}`)
  }
  // Upward propagation: SRQ -> UC -> EPI -> PRQ -> VIS
  for (const srq of sys.srqs) {
    if (!srqReasons.has(srq.id)) continue
    for (const ucId of srq.serves) addMatchReason(ucReasons, ucId, `chain:${srq.id}`)
  }
  for (const uc of ucs) {
    if (!ucReasons.has(uc.id)) continue
    for (const epiId of uc.epics) addMatchReason(epiReasons, epiId, `chain:${uc.id}`)
    for (const prqId of uc.prqs) addMatchReason(prqReasons, prqId, `chain:${uc.id}`)
  }
  for (const epic of epics) {
    if (!epiReasons.has(epic.id)) continue
    for (const prqId of epic.prqs) addMatchReason(prqReasons, prqId, `chain:${epic.id}`)
  }
  for (const prq of sys.prqs) {
    if (!prqReasons.has(prq.id)) continue
    for (const visId of prq.visions) addMatchReason(visReasons, visId, `chain:${prq.id}`)
  }
}

/** Build affected requirement entries with full chain and linked artefacts for one system. */
export function emitAffectedEntries(input: {
  readonly report: WorkspaceAlignmentReport
  readonly sys: SystemAlignmentReport
  readonly manifest: SystemManifest | undefined
  readonly epics: readonly EvaluatedEpicNode[]
  readonly ucs: readonly EvaluatedUcNode[]
  readonly reasons: SystemImpactReasons
  readonly affected: AffectedRequirementEntry[]
  readonly mergeBundle: (bundle: LinkedArtefactsBundle) => void
}): void {
  const { report, sys, manifest, epics, ucs, reasons, affected, mergeBundle } = input
  const { srqReasons, ucReasons, epiReasons, prqReasons, visReasons } = reasons
  const workflowsById = buildWorkspaceWorkflowLookup(report.systems)
  const collectWorkflows = (
    srqs: readonly EvaluatedSrqNode[],
    ucList: readonly EvaluatedUcNode[] = [],
  ): readonly EvaluatedWorkflowNode[] => {
    const picked = new Map<string, EvaluatedWorkflowNode>()
    for (const srq of srqs) {
      for (const wfId of srq.workflows ?? []) {
        const entry = workflowsById.get(wfId)
        if (entry) picked.set(entry.workflow.id, entry.workflow.project ? entry.workflow : { ...entry.workflow, project: entry.project })
      }
    }
    for (const uc of ucList) {
      for (const wfId of uc.workflows ?? []) {
        const entry = workflowsById.get(wfId)
        if (entry) picked.set(entry.workflow.id, entry.workflow.project ? entry.workflow : { ...entry.workflow, project: entry.project })
      }
    }
    return [...picked.values()]
  }

  const emitVision = (vis: EvaluatedVisionNode): void => {
    const matched = visReasons.get(vis.id)
    if (!matched) return
    const visUcs = vis.prqs.flatMap((p) => [...p.directUcs, ...p.epics.flatMap((e) => e.ucs)])
    const visSrqs = [
      ...new Map(
        visUcs
          .flatMap((u) => u.srqs)
          .map((s) => [s.id, s]),
      ).values(),
    ]
    const artefacts = collectArtefactsFromSrqs(visSrqs, vis.references, collectWorkflows(visSrqs, visUcs))
    mergeBundle(artefacts)
    affected.push({
      project: sys.id,
      kind: "VIS",
      id: vis.id,
      summary: vis.title,
      state: vis.rollup.state,
      file: vis.file,
      matchedBy: [...matched].sort(),
      chain: buildChainForVision(report, sys, vis),
      artefacts,
      testsInfo: buildTestsInfo(sys, manifest, visSrqs),
    })
  }

  const emitPrq = (prq: EvaluatedPrqNode): void => {
    const matched = prqReasons.get(prq.id)
    if (!matched) return
    const prqUcs = [...prq.directUcs, ...prq.epics.flatMap((e) => e.ucs)]
    const prqSrqs = [...new Map(prqUcs.flatMap((u) => u.srqs).map((s) => [s.id, s])).values()]
    const artefacts = collectArtefactsFromSrqs(prqSrqs, prq.references, collectWorkflows(prqSrqs, prqUcs))
    mergeBundle(artefacts)
    affected.push({
      project: sys.id,
      kind: "PRQ",
      id: prq.id,
      summary: prq.title,
      state: prq.rollup.state,
      file: prq.file,
      textHash: prq.textHash,
      agenticState: prq.agenticState,
      matchedBy: [...matched].sort(),
      chain: buildChainForPrq(report, sys, prq),
      artefacts,
      testsInfo: buildTestsInfo(sys, manifest, prqSrqs),
    })
  }

  const emitEpic = (epic: EvaluatedEpicNode): void => {
    const matched = epiReasons.get(epic.id)
    if (!matched) return
    const epicSrqs = [...new Map(epic.ucs.flatMap((u) => u.srqs).map((s) => [s.id, s])).values()]
    const artefacts = collectArtefactsFromSrqs(epicSrqs, epic.references, collectWorkflows(epicSrqs, epic.ucs))
    mergeBundle(artefacts)
    affected.push({
      project: sys.id,
      kind: "EPI",
      id: epic.id,
      summary: epic.title,
      state: epic.rollup.state,
      file: epic.file,
      textHash: epic.textHash,
      agenticState: epic.agenticState,
      matchedBy: [...matched].sort(),
      chain: buildChainForEpic(report, sys, epic),
      artefacts,
      testsInfo: buildTestsInfo(sys, manifest, epicSrqs),
    })
  }

  const emitUc = (uc: EvaluatedUcNode): void => {
    const matched = ucReasons.get(uc.id)
    if (!matched) return
    const artefacts = collectArtefactsFromSrqs(uc.srqs, uc.references, collectWorkflows(uc.srqs, [uc]))
    mergeBundle(artefacts)
    affected.push({
      project: sys.id,
      kind: "UC",
      id: uc.id,
      summary: uc.title,
      state: uc.rollup.state,
      file: uc.file,
      textHash: uc.textHash,
      agenticState: uc.agenticState,
      matchedBy: [...matched].sort(),
      chain: buildChainForUc(report, sys, uc),
      artefacts,
      testsInfo: buildTestsInfo(sys, manifest, uc.srqs),
    })
  }

  const emitSrq = (srq: EvaluatedSrqNode): void => {
    const matched = srqReasons.get(srq.id)
    if (!matched) return
    const artefacts = collectArtefactsFromSrqs([srq], [], collectWorkflows([srq]))
    mergeBundle(artefacts)
    affected.push({
      project: sys.id,
      kind: "SRQ",
      id: srq.id,
      summary: srq.requirement,
      state: srq.alignmentState,
      file: srq.file,
      textHash: srq.textHash,
      agenticState: srq.agenticState,
      matchedBy: [...matched].sort(),
      chain: buildChainForSrq(report, sys, srq),
      artefacts,
      testsInfo: buildTestsInfo(sys, manifest, [srq]),
    })
  }

  for (const vis of sys.visions) emitVision(vis)
  for (const prq of sys.prqs) emitPrq(prq)
  for (const epic of epics) emitEpic(epic)
  for (const uc of ucs) emitUc(uc)
  for (const srq of sys.srqs) emitSrq(srq)
}
