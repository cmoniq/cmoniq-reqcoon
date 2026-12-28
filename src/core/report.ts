import { existsSync } from "node:fs"
import { resolve } from "node:path"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { buildArtefactTree } from "./artefact-tree.js"
import { projectAudits } from "./audit-freshness.js"
import { evaluateElements } from "./element-report.js"
import { checkMissingProject, checkUcFindings, checkVisionFindings } from "./findings.js"
import { readTestResultFile } from "./functional-test-results.js"
import { buildLinkIndex, emptyLinkIndexEntry } from "./link-index.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import { ontologyView, readWorkspaceOntology } from "./ontology.js"
import { checkShadowedOntologyTerms } from "./ontology-terms.js"
import { readArtefactDir, readSrqDir, readVisionDir } from "./parser.js"
import { loadSystemRattorneyData } from "./rattorney-bridge.js"
import type { RattorneyOngoing, SystemRattorneyData } from "./rattorney-types.js"
import { readReleaseRecord } from "./release.js"
import { rollupFromSrqs } from "./rollup.js"
import { loadProjectInstructionSet, loadWorkspaceInstructions } from "./rizzstructions-bridge.js"
import { applyScopeSlice } from "./scope-slice.js"
import { evaluateSrq } from "./srq-alignment.js"
import { systemVersionFor } from "./system-version.js"
import { expandTrackedFiles } from "./tracked-files.js"
import type {
  AlignmentFinding,
  EvaluatedSrqNode,
  ReverseImplRow,
  SystemAlignmentReport,
  SystemManifest,
  SystemRattorneyReport,
  SystemReqoncileReport,
  WorkspaceAlignmentReport,
} from "./types.js"

/** The summary of a set of requirements — it lives with the function that builds it. */
export { rollupFromSrqs } from "./rollup.js"

/**
 * Evaluate one autonomous system strictly in report-only mode.
 * Never throws on broken links or stale hashes — reports every finding truthfully.
 */
export function evaluateSystem(
  manifest: SystemManifest,
  workspaceRoot?: string,
  rattorneyOngoing?: RattorneyOngoing,
  records?: WorkspaceRecords,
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
  const trackedIncompleteSrqs = new Set<string>()
  if (rattorneyOngoing?.available) {
    for (const req of wipRequests) {
      for (const id of req.srqs) trackedIncompleteSrqs.add(id)
    }
    for (const record of rattorneyOngoing.records) {
      for (const req of record.requests) {
        for (const ref of req.requirements) {
          for (const id of ref.srqs) trackedIncompleteSrqs.add(id)
        }
      }
    }
    for (const task of rattorneyOngoing.tasks ?? []) {
      for (const ref of task.requirements) {
        for (const id of ref.srqs) trackedIncompleteSrqs.add(id)
      }
    }
  }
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
      ...(records ? { records } : {}),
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
    ...(records ? { records } : {}),
    wipRequests,
  })
  findings.push(...tree.referenceFindings)

  const orphanCount = reverseImpl.filter((r) => r.orphan).length
  const incidentCount = findings.filter((f) => f.severity === "incident").length
  const reqoncile = reqoncileReportFor(records, manifest.id, evaluatedSrqs)
  const rattorney = rattorneyReportFor(rattorneyData)
  const systemVersion = systemVersionFor(records, manifest.id, manifest.rootDir)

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
    testStatus: manifest.tests ? (testResults?.status ?? "not-run") : "not-configured",
    ...(release ? { release } : {}),
    ...(systemVersion ? { systemVersion } : {}),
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

/**
 * What the report says about the ongoing work of `rattorney`.
 *
 * The summary is there whenever the workspace is connected to `rattorney` — even when no
 * request is in flight, because the count is what tells `reqoncile` that the work is done.
 * When the service cannot be read, the work is unavailable and the report says why.
 */
function rattorneyReportFor(data: SystemRattorneyData | undefined): SystemRattorneyReport | undefined {
  if (!data) return undefined
  return {
    connected: data.available,
    activeCount: data.requests.length,
    requests: data.requests,
    ...(data.asOf ? { asOf: data.asOf } : {}),
    ...(data.reason ? { unavailable: data.reason } : {}),
    ...(data.uiUrl ? { uiUrl: data.uiUrl } : {}),
  }
}

/**
 * What the Cockpit shows about `reqoncile` for one system.
 *
 * The verdict counts are the verdicts of the last audit of every requirement; the outdated
 * count says how many of those audits look at files that have changed since.
 */
function reqoncileReportFor(
  records: WorkspaceRecords | undefined,
  project: string,
  srqs: readonly EvaluatedSrqNode[],
): SystemReqoncileReport | undefined {
  if (!records?.available) return undefined
  let auditedCount = 0
  let alignedCount = 0
  let driftedCount = 0
  let outdatedCount = 0
  for (const srq of srqs) {
    const audit = srq.semanticAudit
    if (!audit) continue
    auditedCount++
    if (!audit.matchesCurrentHashes) outdatedCount++
    if (audit.verdict === "aligned") alignedCount++
    else driftedCount++
  }
  const requirementIds = new Set(srqs.map((srq) => srq.id))
  const lastAuditAt = projectAudits(records, project, requirementIds)
    .map((report) => report.auditedAt)
    .sort()
    .at(-1)
  return {
    connected: true,
    ...(lastAuditAt ? { lastAuditAt } : {}),
    auditedCount,
    alignedCount,
    driftedCount,
    outdatedCount,
  }
}

/** Evaluate all systems in a workspace and assemble the System Dependency Graph + rollups. */
export function evaluateWorkspace(
  workspaceRoot: string,
  manifestPaths?: readonly string[],
  rattorneyOngoing?: RattorneyOngoing,
  records?: WorkspaceRecords,
): WorkspaceAlignmentReport {
  const paths = manifestPaths ? [...manifestPaths] : discoverWorkspaceManifests(workspaceRoot)
  const ontology = ontologyView(readWorkspaceOntology(workspaceRoot))
  const systems = paths.map((p) => {
    const manifest = loadSystemManifest(p)
    const system = evaluateSystem(manifest, workspaceRoot, rattorneyOngoing, records)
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

  return {
    workspaceRoot: resolve(workspaceRoot),
    generatedAt: new Date().toISOString(),
    rollup: rollupFromSrqs(allSrqs, { orphanImpl: totalOrphans, incidents: totalIncidents }),
    systems,
    edges,
    ...(workspaceInstructions ? { workspaceInstructions } : {}),
    ontology,
  }
}
