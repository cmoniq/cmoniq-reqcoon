/**
 * The show of a workspace: the requirements a developer names, with their chain and
 * their proof.
 *
 * The show is one thing — it is what `reqcoon show` answers — and it lives in a module
 * of its own, so that the query of a workspace stays a query.
 */

import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  buildChainForEpic,
  buildChainForPrq,
  buildChainForSrq,
  buildChainForUc,
  collectSystemEpics,
  collectSystemUcs,
} from "./chain.js"
import { buildChainForVision } from "./vision-chain.js"
import { buildTestsInfo } from "./show-tests.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import type {
  ShownRequirementItem,
  ShowRequirementsOptions,
  ShowRequirementsResult,
} from "./query-types.js"
import type { WorkspaceAlignmentReport } from "./report-types.js"
import { ontologyNeighbors, ontologyWarning } from "./ontology.js"
import { evaluateWorkspace } from "./report.js"
import { selectManifestsForIds } from "./requirement-hashes.js"
import { filterSystems } from "./search.js"
import type { EvaluatedWorkflowNode, SystemAlignmentReport, SystemManifest } from "./types.js"
import { visionRefs } from "./vision-chain.js"

function buildChainForWorkflow(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  wf: EvaluatedWorkflowNode,
) {
  const ucs = collectSystemUcs(sys)
  const epics = collectSystemEpics(sys)
  const tracedIds = new Set(wf.tracesTo)
  const matchedSrqs = sys.srqs.filter((s) => tracedIds.has(s.id) || s.serves.some((ucId) => tracedIds.has(ucId)))
  const ucIds = new Set<string>([
    ...wf.tracesTo.filter((id) => id.startsWith("UC-")),
    ...matchedSrqs.flatMap((s) => s.serves),
  ])
  const matchedUcs = ucs.filter((u) => ucIds.has(u.id))
  const epicIds = new Set(matchedUcs.flatMap((u) => u.epics))
  const prqIds = new Set(matchedUcs.flatMap((u) => u.prqs))
  const matchedEpics = epics.filter((e) => epicIds.has(e.id))
  const matchedPrqs = sys.prqs.filter(
    (p) =>
      tracedIds.has(p.id) ||
      prqIds.has(p.id) ||
      p.epics.some((e) => epicIds.has(e.id)) ||
      p.directUcs.some((u) => ucIds.has(u.id)),
  )
  const srqIds = new Set(matchedSrqs.map((s) => s.id))
  const edges = report.edges.filter(
    (e) => (e.from === sys.id || e.to === sys.id) && (!e.srq || srqIds.has(e.srq)),
  )
  return {
    visions: visionRefs(sys, matchedPrqs),
    prqs: matchedPrqs.map((p) => ({ id: p.id, title: p.title, file: p.file, state: p.rollup.state })),
    epics: matchedEpics.map((e) => ({ id: e.id, title: e.title, file: e.file, state: e.rollup.state })),
    ucs: matchedUcs.map((u) => ({ id: u.id, title: u.title, file: u.file, state: u.rollup.state })),
    srqs: matchedSrqs.map((s) => ({
      id: s.id,
      requirement: s.requirement,
      alignmentState: s.alignmentState,
      testStatus: s.testStatus,
    })),
    edges,
  }
}

function workflowsForIds(
  sys: SystemAlignmentReport,
  workflowIds: readonly string[] | undefined,
): readonly EvaluatedWorkflowNode[] {
  if (!workflowIds || workflowIds.length === 0 || !sys.workflows?.length) return []
  const byId = new Map(sys.workflows.map((wf) => [wf.id, wf]))
  return workflowIds
    .map((id) => byId.get(id))
    .filter((wf): wf is EvaluatedWorkflowNode => wf !== undefined)
}

function readArtefactText(rootDir: string, relFile: string): string | undefined {
  const full = resolve(rootDir, relFile)
  if (!existsSync(full)) return undefined
  try {
    return readFileSync(full, "utf8").trim()
  } catch {
    return undefined
  }
}

export function showRequirements(
  workspaceRoot: string,
  options: ShowRequirementsOptions,
): ShowRequirementsResult {
  const allManifestPaths = discoverWorkspaceManifests(workspaceRoot)
  const allManifests = allManifestPaths.map(loadSystemManifest)
  const visible = new Set(
    allManifests
      .filter((m) => (!options.project || m.id === options.project) && (!options.allowProjects || options.allowProjects.has(m.id)))
      .map((m) => m.id),
  )
  const targetManifestPaths = options.chain
    ? undefined
    : selectManifestsForIds(allManifests, options.ids, {
        ...(options.project ? { project: options.project } : {}),
        ...(options.allowProjects ? { allowProjects: options.allowProjects } : {}),
      }).map((m) => m.manifestPath)
  const report = evaluateWorkspace(workspaceRoot, targetManifestPaths, undefined, options.records)
  const systems = filterSystems(report, options.project, options.allowProjects)
  const ontology = report.ontology
  const manifestsById = new Map<string, SystemManifest>()
  if (options.tests) {
    for (const m of allManifests) manifestsById.set(m.id, m)
  }

  const items: ShownRequirementItem[] = []
  const notFound: string[] = []

  for (const rawId of options.ids) {
    const needle = rawId.trim().toUpperCase()
    if (!needle) continue
    let matchedAny = false

    for (const sys of systems) {
      const manifest = manifestsById.get(sys.id)

      const workflow = (sys.workflows ?? []).find((w) => w.id.toUpperCase() === needle)
      if (workflow) {
        matchedAny = true
        const tracedSrqs = sys.srqs.filter((s) => workflow.tracesTo.includes(s.id))
        const proofTestsInfo = options.tests
          ? (() => {
              const base = buildTestsInfo(sys, manifest, tracedSrqs)
              const byPath = new Map(base.linkedTestFiles.map((f) => [f.path, f]))
              for (const proof of workflow.proofs) {
                byPath.set(proof.path, { path: proof.path, exists: proof.exists })
              }
              return {
                ...base,
                linkedTestFiles: [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path)),
              }
            })()
          : undefined
        items.push({
          project: sys.id,
          kind: "WF",
          id: workflow.id,
          workflowKind: workflow.kind,
          workflowHash: workflow.workflowHash,
          title: workflow.title,
          file: workflow.file,
          tracesTo: workflow.tracesTo,
          actorSurfaces: workflow.actorSurfaces,
          trigger: workflow.trigger,
          interactionBudget: workflow.interactionBudget,
          successCriterion: workflow.successCriterion,
          proofs: workflow.proofs,
          connections: workflow.connections,
          ...(workflow.connectionStates ? { connectionStates: workflow.connectionStates } : {}),
          ...(workflow.mapView ? { mapView: workflow.mapView } : {}),
          ...(workflow.mapViewStatus ? { mapViewStatus: workflow.mapViewStatus } : {}),
          steps: workflow.steps,
          moments: workflow.moments,
          recoveryBranches: workflow.recoveryBranches,
          hasStatechart: workflow.hasStatechart,
          workflowValid: workflow.valid,
          ...(sys.systemVersion ? { systemVersion: sys.systemVersion } : {}),
          ...(sys.release ? { release: sys.release } : {}),
          ...(options.chain ? { chain: buildChainForWorkflow(report, sys, workflow) } : {}),
          ...(proofTestsInfo ? { testsInfo: proofTestsInfo } : {}),
        })
        continue
      }

      // The vision statement sits above the product requirements: it is shown first,
      // because a product requirement names it upward.
      const vision = sys.visions.find((v) => v.id.toUpperCase() === needle)
      if (vision) {
        matchedAny = true
        items.push({
          project: sys.id,
          kind: "VIS",
          id: vision.id,
          title: vision.title,
          draftState: vision.draftState,
          file: vision.file,
          ...(vision.references.length ? { references: vision.references } : {}),
          content: readArtefactText(sys.rootDir, vision.file),
          prqs: vision.prqs.map((p) => p.id),
          ...(options.chain ? { chain: buildChainForVision(report, sys, vision) } : {}),
        })
        continue
      }

      const srq = sys.srqs.find((s) => s.id.toUpperCase() === needle)
      if (srq) {
        matchedAny = true
        const srqWorkflows = workflowsForIds(sys, srq.workflows)
        items.push({
          project: sys.id,
          kind: "SRQ",
          id: srq.id,
          textHash: srq.textHash,
          ...ontologyNeighbors(ontology, srq.id, visible),
          area: srq.area,
          requirement: srq.requirement,
          verification: srq.verification,
          docState: srq.docState,
          draftState: srq.draftState,
          alignmentState: srq.alignmentState,
          agenticState: srq.agenticState,
          ...(srq.semanticAudit ? { semanticAudit: srq.semanticAudit } : {}),
          requirementReview: srq.requirementReview,
          alignmentReview: srq.alignmentReview,
          testStatus: srq.testStatus,
          isAiDraft: srq.isAiDraft,
          ...(srq.aiReason ? { aiReason: srq.aiReason } : {}),
          serves: srq.serves,
          file: srq.file,
          impl: srq.impl.map((f) => ({ path: f.path, exists: f.exists })),
          tests: srq.tests.map((f) => ({ path: f.path, exists: f.exists })),
          docs: srq.docs.map((f) => ({ path: f.path, exists: f.exists })),
          ...(srq.references.length ? { references: srq.references } : {}),
          ...(srqWorkflows.length ? { workflows: srqWorkflows } : {}),
          ...(sys.systemVersion ? { systemVersion: sys.systemVersion } : {}),
          ...(sys.release ? { release: sys.release } : {}),
          staleReasons: srq.staleReasons,
          ...(options.chain ? { chain: buildChainForSrq(report, sys, srq) } : {}),
          ...(options.tests ? { testsInfo: buildTestsInfo(sys, manifest, [srq]) } : {}),
        })
        continue
      }

      const ucs = collectSystemUcs(sys)
      const uc = ucs.find((u) => u.id.toUpperCase() === needle)
      if (uc) {
        matchedAny = true
        const ucWorkflows = workflowsForIds(sys, uc.workflows)
        const ucIsAiDraft =
          (uc.draftState === "ai-generated" || Boolean(uc.aiReason)) &&
          !(uc.requirementReview.human === "accepted" && !uc.requirementReview.stale)
        items.push({
          project: sys.id,
          kind: "UC",
          id: uc.id,
          textHash: uc.textHash,
          title: uc.title,
          draftState: uc.draftState,
          isAiDraft: ucIsAiDraft,
          ...(uc.aiReason ? { aiReason: uc.aiReason } : {}),
          prqs: uc.prqs,
          epics: uc.epics,
          realised: uc.realised,
          needs: uc.needs,
          file: uc.file,
          ...(uc.references.length ? { references: uc.references } : {}),
          ...(ucWorkflows.length ? { workflows: ucWorkflows } : {}),
          content: readArtefactText(sys.rootDir, uc.file),
          agenticState: uc.agenticState,
          ...(uc.semanticAudit ? { semanticAudit: uc.semanticAudit } : {}),
          requirementReview: uc.requirementReview,
          ...(sys.systemVersion ? { systemVersion: sys.systemVersion } : {}),
          ...(sys.release ? { release: sys.release } : {}),
          ...(options.chain ? { chain: buildChainForUc(report, sys, uc) } : {}),
          ...(options.tests ? { testsInfo: buildTestsInfo(sys, manifest, uc.srqs) } : {}),
        })
        continue
      }

      const epics = collectSystemEpics(sys)
      const epic = epics.find((e) => e.id.toUpperCase() === needle)
      if (epic) {
        matchedAny = true
        const epicSrqs = [...new Map(epic.ucs.flatMap((u) => u.srqs).map((s) => [s.id, s])).values()]
        const epicIsAiDraft =
          (epic.draftState === "ai-generated" || Boolean(epic.aiReason)) &&
          !(epic.requirementReview.human === "accepted" && !epic.requirementReview.stale)
        items.push({
          project: sys.id,
          kind: "EPI",
          id: epic.id,
          textHash: epic.textHash,
          title: epic.title,
          draftState: epic.draftState,
          isAiDraft: epicIsAiDraft,
          ...(epic.aiReason ? { aiReason: epic.aiReason } : {}),
          prqs: epic.prqs,
          file: epic.file,
          ...(epic.references.length ? { references: epic.references } : {}),
          content: readArtefactText(sys.rootDir, epic.file),
          agenticState: epic.agenticState,
          ...(epic.semanticAudit ? { semanticAudit: epic.semanticAudit } : {}),
          requirementReview: epic.requirementReview,
          ...(sys.systemVersion ? { systemVersion: sys.systemVersion } : {}),
          ...(sys.release ? { release: sys.release } : {}),
          ...(options.chain ? { chain: buildChainForEpic(report, sys, epic) } : {}),
          ...(options.tests ? { testsInfo: buildTestsInfo(sys, manifest, epicSrqs) } : {}),
        })
        continue
      }

      const prq = sys.prqs.find((p) => p.id.toUpperCase() === needle)
      if (prq) {
        matchedAny = true
        const prqUcs = [...prq.directUcs, ...prq.epics.flatMap((e) => e.ucs)]
        const prqSrqs = [...new Map(prqUcs.flatMap((u) => u.srqs).map((s) => [s.id, s])).values()]
        const prqIsAiDraft =
          (prq.draftState === "ai-generated" || Boolean(prq.aiReason)) &&
          !(prq.requirementReview.human === "accepted" && !prq.requirementReview.stale)
        items.push({
          project: sys.id,
          kind: "PRQ",
          id: prq.id,
          textHash: prq.textHash,
          title: prq.title,
          draftState: prq.draftState,
          isAiDraft: prqIsAiDraft,
          ...(prq.aiReason ? { aiReason: prq.aiReason } : {}),
          epics: prq.epics.map((e) => e.id),
          visions: prq.visions,
          file: prq.file,
          ...(prq.references.length ? { references: prq.references } : {}),
          content: readArtefactText(sys.rootDir, prq.file),
          agenticState: prq.agenticState,
          ...(prq.semanticAudit ? { semanticAudit: prq.semanticAudit } : {}),
          requirementReview: prq.requirementReview,
          ...(sys.systemVersion ? { systemVersion: sys.systemVersion } : {}),
          ...(sys.release ? { release: sys.release } : {}),
          ...(options.chain ? { chain: buildChainForPrq(report, sys, prq) } : {}),
          ...(options.tests ? { testsInfo: buildTestsInfo(sys, manifest, prqSrqs) } : {}),
        })
      }
    }

    if (!matchedAny) notFound.push(rawId)
  }

  const warning = ontologyWarning(ontology)
  return {
    generatedAt: report.generatedAt,
    ontology: { state: ontology.state, diagnostics: ontology.diagnostics },
    ...(warning && { ontologyWarning: warning }),
    readOnly: true,
    items,
    notFound,
  }
}
