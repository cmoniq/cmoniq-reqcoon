/**
 * Workspace-level cross-project workflow indexing and reverse attachment helpers (SRQ-REQ-097).
 *
 * Pre-evaluates declared `paths.workflows` once across all discovered workspace manifests so:
 * 1. `Traces to:` validates cross-project requirement IDs against projects explicitly listed
 *    in the declaring project's `dependencies[]`, even when `--project` narrows evaluation.
 * 2. Each `WF-<PREFIX>-NN` stays owned solely by its declaring project in `system.workflows`
 *    and `system-version` snapshots, while reverse `workflowsBySrq` / `workflowsByUc` maps
 *    attach permitted cross-project workflows onto traced target-project nodes.
 */

import { parseWorkflowFile } from "./workflow-parser.js"
import { indexWorkflowSteps } from "./workflow-step-commands.js"
import type { ConnectionData } from "@cmoniq/cmoniq-config"
import type { ParsedArtefact, ParsedSrq, ParsedVision } from "./artefact-types.js"
import { collectSystemEpics, collectSystemUcs } from "./chain.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import type { SystemManifest } from "./manifest-types.js"
import { readArtefactDir, readSrqDir, readVisionDir } from "./parser.js"
import type { SystemAlignmentReport, WorkspaceAlignmentReport } from "./report-types.js"
import { applyScopeSlice } from "./scope-slice.js"
import { visionRefs } from "./vision-chain.js"
import type { WorkflowMapContext } from "./workflow-map.js"
import {
  evaluateSystemWorkflows,
  type CrossProjectWorkflowIndex,
  type EvaluatedWorkflowsResult,
} from "./workflow-report.js"
import type { EvaluatedWorkflowNode } from "./workflow-types.js"

/** Parsed `.specify/` artefacts for one manifest, shared between workflow pre-evaluation and `evaluateSystem`. */
export interface LoadedManifestSpecs {
  readonly prqs: ReadonlyMap<string, ParsedArtefact>
  readonly epics: ReadonlyMap<string, ParsedArtefact>
  readonly ucs: ReadonlyMap<string, ParsedArtefact>
  readonly visions: ReadonlyMap<string, ParsedVision>
  readonly srqs: readonly ParsedSrq[]
  readonly dupPrq: readonly { readonly id: string; readonly file: string }[]
  readonly dupEpi: readonly { readonly id: string; readonly file: string }[]
  readonly dupUc: readonly { readonly id: string; readonly file: string }[]
  readonly dupVision: readonly { readonly id: string; readonly file: string }[]
  readonly definedSpecIds: ReadonlySet<string>
}

/** Pre-evaluated workspace workflow state passed into `evaluateSystem`. */
export interface WorkspaceWorkflowPreEvaluation {
  readonly ownByProject: ReadonlyMap<string, EvaluatedWorkflowsResult>
  readonly externalByTarget: ReadonlyMap<string, CrossProjectWorkflowIndex>
  readonly specsByProject: ReadonlyMap<string, LoadedManifestSpecs>
}

/** One workflow resolved across the workspace together with its declaring project ID. */
export interface WorkspaceWorkflowEntry {
  readonly project: string
  readonly workflow: EvaluatedWorkflowNode
}

/** Read and slice all `.specify/` artefacts for one manifest once. */
export function loadManifestSpecs(manifest: SystemManifest): LoadedManifestSpecs {
  const { items: prqMap, duplicates: dupPrq } = readArtefactDir(manifest.paths.intent, "PRQ", manifest.rootDir)
  const { items: epicMap, duplicates: dupEpi } = readArtefactDir(manifest.paths.epics, "EPI", manifest.rootDir)
  const { items: ucMap, duplicates: dupUc } = readArtefactDir(manifest.paths.useCases, "UC", manifest.rootDir)
  const { items: visionMap, duplicates: dupVision } = readVisionDir(manifest.paths.vision, manifest.rootDir)
  const rawSrqs = readSrqDir(manifest.paths.requirements, manifest.rootDir)
  const slice = manifest.scope
    ? applyScopeSlice(prqMap, epicMap, ucMap, rawSrqs, manifest.scope)
    : { prqs: prqMap, epics: epicMap, ucs: ucMap, srqs: rawSrqs }
  const definedSpecIds = new Set<string>([
    ...visionMap.keys(),
    ...slice.prqs.keys(),
    ...slice.epics.keys(),
    ...slice.ucs.keys(),
    ...slice.srqs.map((s) => s.id),
  ])
  return {
    prqs: slice.prqs,
    epics: slice.epics,
    ucs: slice.ucs,
    visions: visionMap,
    srqs: slice.srqs,
    dupPrq,
    dupEpi,
    dupUc,
    dupVision,
    definedSpecIds,
  }
}

/** Collect all defined requirement IDs (`VIS`, `PRQ`, `EPI`, `UC`, `SRQ`) for one manifest. */
export function collectManifestSpecIds(manifest: SystemManifest): ReadonlySet<string> {
  return loadManifestSpecs(manifest).definedSpecIds
}

/** Build per-project parsed specs and a workspace-wide `reqId -> owningProjectId` lookup. */
export function collectWorkspaceSpecOwners(manifests: readonly SystemManifest[]): {
  readonly specsByProject: ReadonlyMap<string, LoadedManifestSpecs>
  readonly specIdsByProject: ReadonlyMap<string, ReadonlySet<string>>
  readonly workspaceSpecOwners: ReadonlyMap<string, string>
} {
  const specsByProject = new Map<string, LoadedManifestSpecs>()
  const specIdsByProject = new Map<string, ReadonlySet<string>>()
  const workspaceSpecOwners = new Map<string, string>()
  for (const manifest of manifests) {
    const loaded = loadManifestSpecs(manifest)
    specsByProject.set(manifest.id, loaded)
    specIdsByProject.set(manifest.id, loaded.definedSpecIds)
    for (const reqId of loaded.definedSpecIds) {
      if (!workspaceSpecOwners.has(reqId)) {
        workspaceSpecOwners.set(reqId, manifest.id)
      }
    }
  }
  return { specsByProject, specIdsByProject, workspaceSpecOwners }
}

function appendUniqueWorkflow(
  map: Map<string, EvaluatedWorkflowNode[]>,
  reqId: string,
  wf: EvaluatedWorkflowNode,
): void {
  const list = map.get(reqId) ?? []
  if (!list.some((existing) => existing.id === wf.id)) {
    list.push(wf)
    list.sort((a, b) => a.id.localeCompare(b.id))
  }
  map.set(reqId, list)
}

/** Pre-evaluate all workflow-declaring manifests in a workspace and aggregate cross-project links. */
export function preEvaluateWorkspaceWorkflows(
  manifests: readonly SystemManifest[],
  options: {
    readonly getMapContext?: () => WorkflowMapContext
    readonly connectionData?: ConnectionData
    readonly lightweight?: boolean
  } = {},
): WorkspaceWorkflowPreEvaluation {
  const ownByProject = new Map<string, EvaluatedWorkflowsResult>()
  const externalAccum = new Map<
    string,
    { readonly workflowsBySrq: Map<string, EvaluatedWorkflowNode[]>; readonly workflowsByUc: Map<string, EvaluatedWorkflowNode[]> }
  >()

  const hasAnyWorkflows = manifests.some((m) => m.paths.workflows.length > 0)
  if (!hasAnyWorkflows) {
    return { ownByProject, externalByTarget: externalAccum, specsByProject: new Map() }
  }

  const { specsByProject, specIdsByProject, workspaceSpecOwners } = collectWorkspaceSpecOwners(manifests)
  const workspaceWorkflowSteps = indexWorkflowSteps(
    manifests.flatMap((manifest) =>
      manifest.paths.workflows.flatMap((file) => parseWorkflowFile(manifest.rootDir, file).sections),
    ),
  )

  for (const manifest of manifests) {
    if (manifest.paths.workflows.length === 0) continue
    const definedSpecIds = specIdsByProject.get(manifest.id) ?? new Set<string>()
    const result = evaluateSystemWorkflows({
      manifest,
      definedSpecIds,
      workspaceSpecOwners,
      workspaceWorkflowSteps,
      ...(options.lightweight ? { lightweight: true } : {}),
      ...(!options.lightweight && options.getMapContext ? { mapContext: options.getMapContext() } : {}),
      ...(!options.lightweight && options.connectionData ? { connectionData: options.connectionData } : {}),
    })
    ownByProject.set(manifest.id, result)

    for (const [targetProject, crossIndex] of result.crossProjectByTarget) {
      let bucket = externalAccum.get(targetProject)
      if (!bucket) {
        bucket = { workflowsBySrq: new Map(), workflowsByUc: new Map() }
        externalAccum.set(targetProject, bucket)
      }
      for (const [srqId, wfs] of crossIndex.workflowsBySrq) {
        for (const wf of wfs) appendUniqueWorkflow(bucket.workflowsBySrq, srqId, wf)
      }
      for (const [ucId, wfs] of crossIndex.workflowsByUc) {
        for (const wf of wfs) appendUniqueWorkflow(bucket.workflowsByUc, ucId, wf)
      }
    }
  }

  return { ownByProject, externalByTarget: externalAccum, specsByProject }
}

/** Merge local and external cross-project workflow lookup maps without mutating inputs. */
export function mergeWorkflowLookupMaps(
  localMap: ReadonlyMap<string, readonly EvaluatedWorkflowNode[]>,
  externalMap: ReadonlyMap<string, readonly EvaluatedWorkflowNode[]> | undefined,
): ReadonlyMap<string, readonly EvaluatedWorkflowNode[]> {
  if (!externalMap || externalMap.size === 0) return localMap
  const merged = new Map<string, EvaluatedWorkflowNode[]>()
  for (const [reqId, wfs] of localMap) {
    for (const wf of wfs) appendUniqueWorkflow(merged, reqId, wf)
  }
  for (const [reqId, wfs] of externalMap) {
    for (const wf of wfs) appendUniqueWorkflow(merged, reqId, wf)
  }
  return merged
}

/** Build a workspace-wide `workflowId -> { project, workflow }` lookup across all evaluated systems. */
export function buildWorkspaceWorkflowLookup(
  systems: readonly SystemAlignmentReport[],
): ReadonlyMap<string, WorkspaceWorkflowEntry> {
  const byId = new Map<string, WorkspaceWorkflowEntry>()
  for (const sys of systems) {
    for (const wf of sys.workflows ?? []) {
      if (!byId.has(wf.id)) {
        byId.set(wf.id, { project: wf.project ?? sys.id, workflow: wf })
      }
    }
  }
  return byId
}

/** Pre-evaluate workflows across every manifest in `workspaceRoot` plus any explicitly requested target manifests. */
export function preEvaluateWorkspaceWorkflowsForRoot(
  workspaceRoot: string,
  targetManifests: readonly SystemManifest[],
  options: {
    readonly targetManifestsCoverWorkspace?: boolean
    readonly getMapContext?: () => WorkflowMapContext
    readonly connectionData?: ConnectionData
    readonly lightweight?: boolean
  } = {},
): WorkspaceWorkflowPreEvaluation {
  if (options.targetManifestsCoverWorkspace) {
    return preEvaluateWorkspaceWorkflows(targetManifests, options)
  }
  const allManifestByPath = new Map<string, SystemManifest>()
  for (const targetManifest of targetManifests) {
    allManifestByPath.set(targetManifest.manifestPath, targetManifest)
  }
  for (const discoveredPath of discoverWorkspaceManifests(workspaceRoot)) {
    if (allManifestByPath.has(discoveredPath)) continue
    const loaded = loadSystemManifest(discoveredPath)
    allManifestByPath.set(loaded.manifestPath, loaded)
  }
  return preEvaluateWorkspaceWorkflows([...allManifestByPath.values()], options)
}

/** Build the traced requirement chain of a workflow across its declaring project and declared `dependencies[]`. */
export function buildChainForWorkflow(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  wf: EvaluatedWorkflowNode,
) {
  const tracedIds = new Set(wf.tracesTo)
  const declaredDeps = new Set(sys.dependencies.map((d) => d.target))
  const candidateSystems = [
    sys,
    ...report.systems.filter((other) => other.id !== sys.id && declaredDeps.has(other.id)),
  ]
  const seenVisions = new Map<string, { readonly id: string; readonly title: string; readonly file: string; readonly state?: string }>()
  const seenPrqs = new Map<string, { readonly id: string; readonly title: string; readonly file: string; readonly state?: string }>()
  const seenEpics = new Map<string, { readonly id: string; readonly title: string; readonly file: string; readonly state?: string }>()
  const seenUcs = new Map<string, { readonly id: string; readonly title: string; readonly file: string; readonly state?: string }>()
  const seenSrqs = new Map<
    string,
    {
      readonly id: string
      readonly requirement: string
      readonly alignmentState: SystemAlignmentReport["srqs"][number]["alignmentState"]
      readonly testStatus: SystemAlignmentReport["srqs"][number]["testStatus"]
    }
  >()
  const participatingSystemIds = new Set<string>([sys.id])

  for (const targetSys of candidateSystems) {
    const ucs = collectSystemUcs(targetSys)
    const epics = collectSystemEpics(targetSys)
    const matchedSrqs = targetSys.srqs.filter(
      (s) => tracedIds.has(s.id) || s.serves.some((ucId) => tracedIds.has(ucId)),
    )
    const ucIds = new Set<string>([
      ...wf.tracesTo.filter((id) => id.startsWith("UC-")),
      ...matchedSrqs.flatMap((s) => s.serves),
    ])
    const matchedUcs = ucs.filter((u) => ucIds.has(u.id))
    const epicIds = new Set([
      ...wf.tracesTo.filter((id) => id.startsWith("EPI-")),
      ...matchedUcs.flatMap((u) => u.epics),
    ])
    const prqIds = new Set([
      ...wf.tracesTo.filter((id) => id.startsWith("PRQ-")),
      ...matchedUcs.flatMap((u) => u.prqs),
    ])
    const matchedEpics = epics.filter((e) => epicIds.has(e.id))
    const matchedPrqs = targetSys.prqs.filter(
      (p) =>
        tracedIds.has(p.id) ||
        prqIds.has(p.id) ||
        p.epics.some((e) => epicIds.has(e.id)) ||
        p.directUcs.some((u) => ucIds.has(u.id)),
    )
    const directVisions = targetSys.visions.filter((v) => tracedIds.has(v.id))
    if (
      matchedSrqs.length > 0 ||
      matchedUcs.length > 0 ||
      matchedEpics.length > 0 ||
      matchedPrqs.length > 0 ||
      directVisions.length > 0
    ) {
      participatingSystemIds.add(targetSys.id)
    }
    for (const v of [
      ...visionRefs(targetSys, matchedPrqs),
      ...directVisions.map((v) => ({ id: v.id, title: v.title, file: v.file, state: v.rollup.state })),
    ]) {
      if (!seenVisions.has(v.id)) seenVisions.set(v.id, v)
    }
    for (const p of matchedPrqs) {
      if (!seenPrqs.has(p.id)) seenPrqs.set(p.id, { id: p.id, title: p.title, file: p.file, state: p.rollup.state })
    }
    for (const e of matchedEpics) {
      if (!seenEpics.has(e.id)) seenEpics.set(e.id, { id: e.id, title: e.title, file: e.file, state: e.rollup.state })
    }
    for (const u of matchedUcs) {
      if (!seenUcs.has(u.id)) seenUcs.set(u.id, { id: u.id, title: u.title, file: u.file, state: u.rollup.state })
    }
    for (const s of matchedSrqs) {
      if (!seenSrqs.has(s.id)) {
        seenSrqs.set(s.id, {
          id: s.id,
          requirement: s.requirement,
          alignmentState: s.alignmentState,
          testStatus: s.testStatus,
        })
      }
    }
  }

  const edges = report.edges.filter(
    (e) =>
      (participatingSystemIds.has(e.from) || participatingSystemIds.has(e.to)) &&
      (!e.srq || seenSrqs.has(e.srq)),
  )
  return {
    visions: [...seenVisions.values()],
    prqs: [...seenPrqs.values()],
    epics: [...seenEpics.values()],
    ucs: [...seenUcs.values()],
    srqs: [...seenSrqs.values()],
    edges,
  }
}
