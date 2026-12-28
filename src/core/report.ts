import { existsSync } from "node:fs"
import { resolve } from "node:path"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { latestTestsByKind } from "../records/version-view.js"
import { buildArtefactTree } from "./artefact-tree.js"
import { evaluateElements } from "./element-report.js"
import { checkMissingProject, checkUcFindings, checkVisionFindings } from "./findings.js"
import { readTestResultFile } from "./functional-test-results.js"
import { buildLinkIndex, emptyLinkIndexEntry } from "./link-index.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import { ontologyView, readWorkspaceOntology } from "./ontology.js"
import { checkShadowedOntologyTerms } from "./ontology-terms.js"
import { readArtefactDir, readSrqDir, readVisionDir } from "./parser.js"
import { loadSystemRattorneyData } from "./rattorney-bridge.js"
import type { RattorneyOngoing } from "./rattorney-types.js"
import { readReleaseRecord } from "./release.js"
import {
  buildUpstreamChainHashResolver,
  collectTrackedIncompleteSrqs,
  rattorneyReportFor,
  reqoncileReportFor,
  resolveSystemTestStatus,
} from "./report-sections.js"
import { rollupFromSrqs } from "./rollup.js"
import { loadProjectInstructionSet, loadWorkspaceInstructions } from "./rizzstructions-bridge.js"
import { applyScopeSlice } from "./scope-slice.js"
import { evaluateSrq } from "./srq-alignment.js"
import {
  availableSystemVersions,
  buildSystemVersionBindings,
  buildSystemVersionTestResults,
  formatWorkspaceVersionConfigurationName,
  resolveSystemVersionRecord,
  systemVersionFor,
} from "./system-version.js"
import { expandTrackedFiles } from "./tracked-files.js"
import type {
  AlignmentFinding,
  EvaluatedSrqNode,
  ReverseImplRow,
  SystemAlignmentReport,
  SystemManifest,
  WorkspaceAlignmentReport,
} from "./types.js"

/** The summary of a set of requirements — it lives with the function that builds it. */
export { rollupFromSrqs } from "./rollup.js"

/** Optional evaluation parameters for selecting a specific system version (SRQ-REQ-057). */
export interface EvaluateSystemOptions {
  /** Select a specific system version by ID, canonical name, or release tag. */
  readonly selectedVersion?: string
}

/** Optional workspace evaluation parameters (SRQ-REQ-057). */
export interface EvaluateWorkspaceOptions {
  /** Select one system version across matching systems (ID, canonical name, or release tag). */
  readonly selectedVersion?: string
  /** Select a specific system version per project ID. */
  readonly selectedVersions?: Readonly<Record<string, string>>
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
  const { items: prqMap, duplicates: dupPrq } = readArtefactDir(manifest.paths.intent, "PRQ", manifest.rootDir)
  const { items: epicMap, duplicates: dupEpi } = readArtefactDir(manifest.paths.epics, "EPI", manifest.rootDir)
  const { items: ucMap, duplicates: dupUc } = readArtefactDir(manifest.paths.useCases, "UC", manifest.rootDir)
  const { items: visionMap, duplicates: dupVision } = readVisionDir(manifest.paths.vision, manifest.rootDir)
  const rawSrqs = readSrqDir(manifest.paths.requirements, manifest.rootDir)

  // Apply optional semantic `[scope]` slice over a shared requirement tree (induced subgraph).
  const slice = manifest.scope
    ? applyScopeSlice(prqMap, epicMap, ucMap, rawSrqs, manifest.scope)
    : { prqs: prqMap, epics: epicMap, ucs: ucMap, srqs: rawSrqs }

  for (const d of [...dupPrq, ...dupEpi, ...dupUc]) {
    findings.push({ severity: "warning", kind: "duplicate-id", nodeId: d.id, path: d.file, message: `Duplicate artefact id ${d.id}` })
  }
  for (const d of dupVision) {
    findings.push({ severity: "warning", kind: "duplicate-id", nodeId: d.id, path: d.file, message: `Duplicate vision id ${d.id}` })
  }
  // A product requirement that names a vision statement that is not there.
  findings.push(...checkVisionFindings(slice.prqs, visionMap))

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
  const selectedVersion = options?.selectedVersion
  const explicitVersionSelected = selectedVersion !== undefined
  const activeVersionRecord = resolveSystemVersionRecord(
    records,
    manifest.id,
    selectedVersion,
    manifest.rootDir,
  )
  const systemVersion = systemVersionFor(records, manifest.id, manifest.rootDir, selectedVersion)
  const availableVersions = availableSystemVersions(records, manifest.id)
  const versionTestReports =
    records?.available && activeVersionRecord
      ? latestTestsByKind(
          records.testReports.filter((r) => r.systemVersionId === activeVersionRecord.id),
        )
      : undefined
  const testResultsByKind = buildSystemVersionTestResults({
    records,
    versionId: activeVersionRecord?.id,
    localTestResults: testResults,
    explicitVersionSelected,
  })
  const versionBindings = buildSystemVersionBindings(records, activeVersionRecord)
  const upstreamChainHashesForSrq = buildUpstreamChainHashResolver({
    rootDir: manifest.rootDir,
    visions: visionMap,
    prqs: slice.prqs,
    epics: slice.epics,
    ucs: slice.ucs,
  })

  const seenSrqIds = new Set<string>()
  const evaluatedSrqs: EvaluatedSrqNode[] = []
  const claimedImplToSrqs = new Map<string, Set<string>>()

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
  const trackedFiles =
    manifest.mode === "external"
      ? []
      : expandTrackedFiles(manifest.rootDir, manifest.trackedImpl, manifest.ignoreImpl)
  const allImplPaths = new Set<string>([...trackedFiles, ...claimedImplToSrqs.keys()])
  const reverseImpl: ReverseImplRow[] = [...allImplPaths]
    .sort()
    .map((p) => {
      const srqs = [...(claimedImplToSrqs.get(p) ?? [])].sort()
      const exists = existsSync(resolve(manifest.rootDir, p))
      const orphan = srqs.length === 0
      if (orphan) {
        findings.push({
          severity: "warning",
          kind: "orphan-impl",
          path: p,
          message: `Orphan IMPL file not claimed by any SRQ: ${p}`,
        })
      }
      return { path: p, exists, srqs, orphan }
    })

  // Assemble hierarchical PRQ -> EPI -> UC -> SRQ tree.
  const tree = buildArtefactTree({
    manifest,
    prqs: slice.prqs,
    epics: slice.epics,
    ucs: slice.ucs,
    visions: visionMap,
    srqsByUc,
    rawSrqs: slice.srqs,
    ...(testResults ? { testResults } : {}),
    ...(records ? { records } : {}),
    wipRequests,
  })
  findings.push(...tree.referenceFindings)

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
    dependencies: manifest.dependencies,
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
  const paths = manifestPaths ? [...manifestPaths] : discoverWorkspaceManifests(workspaceRoot)
  const ontology = ontologyView(readWorkspaceOntology(workspaceRoot))
  const systems = paths.map((p) => {
    const manifest = loadSystemManifest(p)
    const selectedVersion = options?.selectedVersions?.[manifest.id] ?? options?.selectedVersion
    const system = evaluateSystem(
      manifest,
      workspaceRoot,
      rattorneyOngoing,
      records,
      selectedVersion !== undefined ? { selectedVersion } : undefined,
    )
    const shadowedTerms = checkShadowedOntologyTerms(manifest, ontology, workspaceRoot)
    const instructionSet = loadProjectInstructionSet(workspaceRoot, manifest)
    if (!instructionSet) {
      const withTerms = shadowedTerms.length ? { ...system, findings: [...system.findings, ...shadowedTerms] } : system
      return evaluateElements(manifest, withTerms)
    }
    // A missing instruction file is a warning, never an incident: the project still builds,
    // it merely points at rules or skills that are not on disk.
    const missing = instructionSet.missingFiles.map((path) => ({
      severity: "warning" as const,
      kind: "missing-instruction" as const,
      path,
      message: `Project handbook "${instructionSet.targetId}": declared file is missing: ${path}`,
    }))
    const withInstruction = {
      ...system,
      instructionSet,
      findings: [...system.findings, ...shadowedTerms, ...missing],
    }
    return evaluateElements(manifest, withInstruction)
  })

  const edges: WorkspaceAlignmentReport["edges"][number][] = []
  for (const sys of systems) {
    for (const dep of sys.dependencies) {
      edges.push({
        from: sys.id,
        to: dep.target,
        kind: dep.kind,
        ...(dep.srq ? { srq: dep.srq } : {}),
        ...(dep.note ? { note: dep.note } : {}),
      })
    }
  }

  const allSrqs = systems.flatMap((s) => s.srqs)
  const totalOrphans = systems.reduce((acc, s) => acc + s.rollup.orphanImpl, 0)
  const totalIncidents = systems.reduce((acc, s) => acc + s.rollup.incidents, 0)

  // The instructions of the workspace itself — the always-on layer and the domains. The
  // bridge only reads; a workspace without `rizzstructions` has no such report.
  const workspaceInstructions = loadWorkspaceInstructions(workspaceRoot, systems)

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
