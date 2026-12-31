import type { ConnectionData } from "@cmoniq/cmoniq-config"
import { resolve } from "node:path"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { latestTestsByKind } from "../records/version-view.js"
import { buildArtefactTree } from "./artefact-tree.js"
import { checkMissingProject, checkUcFindings, checkVisionFindings } from "./findings.js"
import { readTestResultFile } from "./functional-test-results.js"
import { buildLinkIndex, emptyLinkIndexEntry } from "./link-index.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import {
  loadWorkspaceConnectionMap,
  resolveProjectMapConnections,
  type ResolvedWorkspaceConnectionMap,
} from "./map-connections.js"
import { ontologyView, readWorkspaceOntology, type WorkspaceOntologyView } from "./ontology.js"
import { loadSystemRattorneyData } from "./rattorney-bridge.js"
import type { RattorneyOngoing } from "./rattorney-types.js"
import { readReleaseRecord } from "./release.js"
import {
  attachWorkspaceProjectExtras,
  buildUpstreamChainHashResolver,
  buildWorkspaceEdges,
  collectTrackedIncompleteSrqs,
  evaluateReverseImplCoverage,
  rattorneyReportFor,
  reqoncileReportFor,
  resolveSystemTestStatus,
} from "./report-sections.js"
import { rollupFromSrqs } from "./rollup.js"
import { loadWorkspaceInstructions } from "./rizzstructions-bridge.js"
import { evaluateSrq } from "./srq-alignment.js"
import {
  availableSystemVersions,
  buildSystemVersionBindings,
  buildSystemVersionTestResults,
  formatWorkspaceVersionConfigurationName,
  resolveSystemVersionRecord,
  systemVersionViewFromRecord,
} from "./system-version.js"
import { getRecordsLookupIndex } from "./records-index.js"
import { createWorkflowMapContext, type WorkflowMapContext } from "./workflow-map.js"
import {
  evaluateSystemWorkflows,
  type CrossProjectWorkflowIndex,
  type EvaluatedWorkflowsResult,
} from "./workflow-report.js"
import {
  loadManifestSpecs,
  mergeWorkflowLookupMaps,
  preEvaluateWorkspaceWorkflowsForRoot,
  type LoadedManifestSpecs,
} from "./workflow-workspace.js"
import type {
  AlignmentFinding,
  EvaluatedSrqNode,
  FileHashEntry,
  ReverseImplRow,
  SystemAlignmentReport,
  SystemManifest,
  WorkspaceAlignmentReport,
} from "./types.js"

/** The summary of a set of requirements — it lives with the function that builds it. */
export { rollupFromSrqs } from "./rollup.js"

/** Optional evaluation parameters for selecting a specific system version (SRQ-REQ-057) and map data (SRQ-REQ-007). */
export interface EvaluateSystemOptions {
  /** Select a specific system version by ID, canonical name, or release tag. */
  readonly selectedVersion?: string
  /** Optional `@cmoniq/cmoniq-config` machine connection data for workflow & map checks (SRQ-REQ-007, SRQ-REQ-097). */
  readonly connectionData?: ConnectionData
  /** Optional shared workflow map context across a workspace evaluation. */
  readonly mapContext?: WorkflowMapContext
  /** Pre-resolved workspace map shared across systems in `evaluateWorkspace`. */
  readonly workspaceMap?: ResolvedWorkspaceConnectionMap
  /** Environment override used when reading connection data. */
  readonly env?: NodeJS.ProcessEnv
  /** Skip heavy extras while keeping identical SRQ verdicts (fast `< 1s` Requirements map layer). */
  readonly lightweight?: boolean
  /** Optional per-run cache of resolved git HEAD SHAs keyed by git worktree root. */
  readonly checkoutHeadCache?: Map<string, string | undefined>
  /** Pre-loaded `.specify/` specs reused from workspace pre-evaluation to avoid duplicate disk reads. */
  readonly preloadedSpecs?: LoadedManifestSpecs
  /** Pre-evaluated own workflows for this system from workspace-level evaluation (SRQ-REQ-097). */
  readonly preEvaluatedWorkflows?: EvaluatedWorkflowsResult
  /** Permitted cross-project workflows tracing to this system's UCs/SRQs (SRQ-REQ-097). */
  readonly externalWorkflows?: CrossProjectWorkflowIndex
}

/** Optional workspace evaluation parameters (SRQ-REQ-057, SRQ-REQ-007). */
export interface EvaluateWorkspaceOptions {
  /** Select one system version across matching systems (ID, canonical name, or release tag). */
  readonly selectedVersion?: string
  /** Select a specific system version per project ID. */
  readonly selectedVersions?: Readonly<Record<string, string>>
  /** Optional `@cmoniq/cmoniq-config` machine connection data for workflow & map checks. */
  readonly connectionData?: ConnectionData
  /** Environment override used when reading connection data. */
  readonly env?: NodeJS.ProcessEnv
  /** Skip ontology/elements/instruction/tree extras while computing identical SRQ verdicts. */
  readonly lightweight?: boolean
}

/**
 * Evaluate one autonomous system strictly in report-only mode.
 * Never throws on broken links or stale hashes — reports every finding truthfully.
 */
export function evaluateSystem(
  manifest: SystemManifest,
  workspaceRoot?: string,
  rattorneyOngoing?: RattorneyOngoing,
  records?: WorkspaceRecords,
  options?: EvaluateSystemOptions,
): SystemAlignmentReport {
  const findings: AlignmentFinding[] = []
  const missingReason = checkMissingProject(manifest, findings)
  const specs = options?.preloadedSpecs ?? loadManifestSpecs(manifest)
  const { visions: visionMap, dupPrq, dupEpi, dupUc, dupVision, definedSpecIds } = specs
  const slice = specs
  for (const d of [...dupPrq, ...dupEpi, ...dupUc]) findings.push({ severity: "warning", kind: "duplicate-id", nodeId: d.id, path: d.file, message: `Duplicate artefact id ${d.id}` })
  for (const d of dupVision) findings.push({ severity: "warning", kind: "duplicate-id", nodeId: d.id, path: d.file, message: `Duplicate vision id ${d.id}` })
  findings.push(...checkVisionFindings(slice.prqs, visionMap))
  const evaluatedWorkflows = options?.preEvaluatedWorkflows ?? evaluateSystemWorkflows({
    manifest, definedSpecIds,
    ...(options?.lightweight ? { lightweight: true } : {}),
    ...(options?.mapContext ? { mapContext: options.mapContext } : {}),
    ...(options?.connectionData ? { connectionData: options.connectionData } : {}),
  })
  const effectiveWorkflowsBySrq = mergeWorkflowLookupMaps(evaluatedWorkflows.workflowsBySrq, options?.externalWorkflows?.workflowsBySrq)
  const effectiveWorkflowsByUc = mergeWorkflowLookupMaps(evaluatedWorkflows.workflowsByUc, options?.externalWorkflows?.workflowsByUc)
  findings.push(...evaluatedWorkflows.findings)

  const linkBySrq = buildLinkIndex(manifest.links)

  const recordedResults = readTestResultFile(manifest.paths.testResults, manifest.id)
  // The release the copy of the workspace holds: the report names it, and a verdict
  // that was produced at another release says nothing about the release judged here.
  const release = readReleaseRecord(manifest.paths.release)
  const resultFromAnotherRelease =
    recordedResults?.release && release && recordedResults.release.tag !== release.tag
      ? recordedResults.release.tag
      : undefined
  const testResults = resultFromAnotherRelease ? undefined : recordedResults
  if (resultFromAnotherRelease) {
    findings.push({
      severity: "warning",
      kind: "stale-test-result",
      nodeId: manifest.id,
      message: `${manifest.id}: the recorded test result is from the release ${resultFromAnotherRelease}, not from the release ${release?.tag} this report judges`,
    })
  }
  // The ongoing work of `rattorney`: another tool owns those records, Reqcoon only reads.
  const rattorneyData = loadSystemRattorneyData(manifest.id, rattorneyOngoing)
  const wipRequests = rattorneyData?.requests ?? []
  const trackedIncompleteSrqs = collectTrackedIncompleteSrqs(rattorneyOngoing, wipRequests)
  const lightweight = options?.lightweight === true
  const checkoutHeadCache = options?.checkoutHeadCache ?? new Map<string, string | undefined>()
  const selectedVersion = options?.selectedVersion
  const explicitVersionSelected = selectedVersion !== undefined
  const activeVersionRecord = resolveSystemVersionRecord(
    records,
    manifest.id,
    selectedVersion,
    manifest.rootDir,
    checkoutHeadCache,
  )
  const systemVersion = systemVersionViewFromRecord(
    activeVersionRecord,
    manifest.rootDir,
    checkoutHeadCache,
  )
  const availableVersions = lightweight ? [] : availableSystemVersions(records, manifest.id)
  const versionTestReports =
    records?.available && activeVersionRecord
      ? latestTestsByKind(
          getRecordsLookupIndex(records).testReportsByVersion.get(activeVersionRecord.id) ?? [],
        )
      : undefined
  const testResultsByKind = buildSystemVersionTestResults({
    records,
    versionId: activeVersionRecord?.id,
    localTestResults: testResults,
    explicitVersionSelected,
  })
  const versionBindings = lightweight ? undefined : buildSystemVersionBindings(records, activeVersionRecord)
  const upstreamChainHashesForSrq = lightweight && !records?.available
    ? () => new Map<string, readonly string[]>()
    : buildUpstreamChainHashResolver({ rootDir: manifest.rootDir, visions: visionMap, prqs: slice.prqs, epics: slice.epics, ucs: slice.ucs })

  const seenSrqIds = new Set<string>()
  const evaluatedSrqs: EvaluatedSrqNode[] = []
  const claimedImplToSrqs = new Map<string, Set<string>>()
  const fileHashCache = new Map<string, FileHashEntry>()

  for (const raw of slice.srqs) {
    if (seenSrqIds.has(raw.id)) {
      findings.push({ severity: "warning", kind: "duplicate-id", nodeId: raw.id, path: raw.file, message: `Duplicate SRQ id ${raw.id}` })
    }
    seenSrqIds.add(raw.id)

    const evaluation = evaluateSrq({
      manifest,
      raw,
      declared: linkBySrq.get(raw.id) ?? emptyLinkIndexEntry(),
      ucs: slice.ucs,
      ...(testResults ? { testResults } : {}),
      ...(versionTestReports ? { versionTestReports } : {}),
      ...(explicitVersionSelected ? { explicitVersionSelected } : {}),
      ...(records ? { records } : {}),
      chainNodeHashes: upstreamChainHashesForSrq(raw.serves),
      workflows: effectiveWorkflowsBySrq.get(raw.id) ?? [],
      fileHashCache,
      ...(lightweight ? { lightweight: true } : {}),
      wipRequests,
    })
    evaluatedSrqs.push(evaluation.node)
    findings.push(...evaluation.findings)
    // SRQ-REQ-091: warn on `partial` or `open` SRQs with no active request or unfinished non-audit task.
    if (
      rattorneyOngoing?.available &&
      (raw.docState === "partial" || raw.docState === "open") &&
      !trackedIncompleteSrqs.has(raw.id)
    ) {
      findings.push({
        severity: "warning",
        kind: "untracked-incomplete-srq",
        nodeId: raw.id,
        path: raw.file,
        message: `${raw.id}: state "${raw.docState}" is cited by neither an active rattorney request nor an unfinished non-audit-plans task`,
      })
    }
    for (const path of evaluation.claimedImplPaths) {
      const set = claimedImplToSrqs.get(path) ?? new Set<string>()
      set.add(raw.id)
      claimedImplToSrqs.set(path, set)
    }
  }

  // Check uncovered use cases.
  const srqsByUc = new Map<string, EvaluatedSrqNode[]>()
  for (const s of evaluatedSrqs) {
    for (const ucId of s.serves) {
      const list = srqsByUc.get(ucId) ?? []
      list.push(s)
      srqsByUc.set(ucId, list)
    }
  }
  findings.push(...checkUcFindings(slice.ucs, srqsByUc))

  // Reverse IMPL coverage & orphan detection.
  // External projects operate on a read-only contribution slice and never scan whole repos for orphans.
  const reverseImpl: ReverseImplRow[] = lightweight
    ? []
    : evaluateReverseImplCoverage(manifest, claimedImplToSrqs, findings)

  // Assemble hierarchical PRQ -> EPI -> UC -> SRQ tree.
  const tree = lightweight
    ? { prqs: [], visions: [], unattachedUcs: [], referenceFindings: [] }
    : buildArtefactTree({
        manifest, prqs: slice.prqs, epics: slice.epics, ucs: slice.ucs, visions: visionMap, srqsByUc, rawSrqs: slice.srqs,
        ...(testResults ? { testResults } : {}),
        ...(records ? { records } : {}),
        workflowsByUc: effectiveWorkflowsByUc, workflowsBySrq: effectiveWorkflowsBySrq, wipRequests,
      })
  findings.push(...tree.referenceFindings)

  const resolvedMap = lightweight
    ? undefined
    : resolveProjectMapConnections({
        projectId: manifest.id,
        manifestPath: manifest.manifestPath,
        dependencies: manifest.dependencies,
        workspaceMap:
          options?.workspaceMap ??
          loadWorkspaceConnectionMap({
            ...(options?.connectionData !== undefined ? { connectionData: options.connectionData } : {}),
            ...(options?.env !== undefined ? { env: options.env } : {}),
          }),
      })
  if (resolvedMap) findings.push(...resolvedMap.findings)

  const orphanCount = reverseImpl.filter((r) => r.orphan).length
  const incidentCount = findings.filter((f) => f.severity === "incident").length
  const reqoncile = reqoncileReportFor(records, manifest.id, evaluatedSrqs)
  const rattorney = rattorneyReportFor(rattorneyData)
  const testStatus = resolveSystemTestStatus(
    manifest,
    testResultsByKind,
    testResults,
    explicitVersionSelected,
  )

  return {
    id: manifest.id,
    name: manifest.name,
    prefix: manifest.prefix,
    mode: manifest.mode,
    colour: manifest.colour ?? "info",
    description: manifest.description ?? "",
    ...(manifest.docsUrl ? { docsUrl: manifest.docsUrl } : {}),
    rootDir: manifest.rootDir, manifestPath: manifest.manifestPath, ...(missingReason ? { missing: true, missingReason } : {}),
    generatedAt: new Date().toISOString(),
    testStatus,
    testResultsByKind,
    ...(release ? { release } : {}),
    ...(systemVersion ? { systemVersion } : {}),
    ...(availableVersions.length > 0 ? { availableVersions } : {}),
    ...(versionBindings ? { versionBindings } : {}),
    rollup: rollupFromSrqs(evaluatedSrqs, { orphanImpl: orphanCount, incidents: incidentCount }),
    prqs: tree.prqs,
    visions: tree.visions,
    unattachedUcs: tree.unattachedUcs,
    srqs: evaluatedSrqs,
    reverseImpl,
    ...(evaluatedWorkflows.workflows.length > 0 ? { workflows: evaluatedWorkflows.workflows } : {}),
    dependencies: manifest.dependencies,
    ...(resolvedMap ? { mapConnections: resolvedMap.report } : {}),
    findings,
    ...(reqoncile ? { reqoncile } : {}),
    ...(rattorney ? { rattorney } : {}),
  }
}

/** Evaluate all systems in a workspace and assemble the System Dependency Graph + rollups. */
export function evaluateWorkspace(
  workspaceRoot: string,
  manifestPaths?: readonly string[],
  rattorneyOngoing?: RattorneyOngoing,
  records?: WorkspaceRecords,
  options?: EvaluateWorkspaceOptions,
): WorkspaceAlignmentReport {
  const lightweight = options?.lightweight === true
  const paths = manifestPaths ? [...manifestPaths] : discoverWorkspaceManifests(workspaceRoot)
  const ontology: WorkspaceOntologyView = lightweight
    ? { state: "absent", diagnostics: [], concepts: [], dependsOn: [] }
    : ontologyView(readWorkspaceOntology(workspaceRoot))
  let sharedMapContext: WorkflowMapContext | undefined
  const getMapContext = (): WorkflowMapContext => {
    if (!sharedMapContext) sharedMapContext = createWorkflowMapContext(options?.connectionData)
    return sharedMapContext
  }
  const workspaceMap = lightweight
    ? undefined
    : loadWorkspaceConnectionMap({
        ...(options?.connectionData !== undefined ? { connectionData: options.connectionData } : {}),
        ...(options?.env !== undefined ? { env: options.env } : {}),
      })
  const checkoutHeadCache = new Map<string, string | undefined>()
  const targetManifests = paths.map(loadSystemManifest)
  const preEvaluatedWorkspace = preEvaluateWorkspaceWorkflowsForRoot(workspaceRoot, targetManifests, {
    targetManifestsCoverWorkspace: manifestPaths === undefined,
    getMapContext,
    ...(options?.connectionData ? { connectionData: options.connectionData } : {}),
    ...(lightweight ? { lightweight: true } : {}),
  })
  const systems = targetManifests.map((manifest) => {
    const selectedVersion = options?.selectedVersions?.[manifest.id] ?? options?.selectedVersion
    const preloadedSpecs = preEvaluatedWorkspace.specsByProject.get(manifest.id)
    const preEvaluatedWorkflows = preEvaluatedWorkspace.ownByProject.get(manifest.id)
    const externalWorkflows = preEvaluatedWorkspace.externalByTarget.get(manifest.id)
    const system = evaluateSystem(manifest, workspaceRoot, rattorneyOngoing, records, {
      ...(selectedVersion !== undefined ? { selectedVersion } : {}),
      ...(options?.connectionData ? { connectionData: options.connectionData } : {}),
      ...(options?.env !== undefined ? { env: options.env } : {}),
      ...(workspaceMap ? { workspaceMap } : {}),
      ...(!lightweight && manifest.paths.workflows.length > 0 ? { mapContext: getMapContext() } : {}),
      ...(preloadedSpecs ? { preloadedSpecs } : {}),
      ...(preEvaluatedWorkflows ? { preEvaluatedWorkflows } : {}),
      ...(externalWorkflows ? { externalWorkflows } : {}),
      ...(lightweight ? { lightweight: true } : {}),
      checkoutHeadCache,
    })
    return lightweight ? system : attachWorkspaceProjectExtras(workspaceRoot, manifest, system, ontology)
  })

  const edges = buildWorkspaceEdges(systems)

  const allSrqs = systems.flatMap((s) => s.srqs)
  const totalOrphans = systems.reduce((acc, s) => acc + s.rollup.orphanImpl, 0)
  const totalIncidents = systems.reduce((acc, s) => acc + s.rollup.incidents, 0)

  const workspaceInstructions = lightweight ? undefined : loadWorkspaceInstructions(workspaceRoot, systems)
  const versionConfigurationName = formatWorkspaceVersionConfigurationName(systems)

  return {
    workspaceRoot: resolve(workspaceRoot),
    generatedAt: new Date().toISOString(),
    ...(versionConfigurationName ? { versionConfigurationName } : {}),
    rollup: rollupFromSrqs(allSrqs, { orphanImpl: totalOrphans, incidents: totalIncidents }),
    systems,
    edges,
    ...(workspaceInstructions ? { workspaceInstructions } : {}),
    ontology,
  }
}
