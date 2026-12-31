/**
 * Auxiliary report projections for `evaluateSystem` (SRQ-REQ-006, SRQ-REQ-008, SRQ-REQ-024, SRQ-REQ-057, SRQ-REQ-091).
 *
 * Kept separate from `report.ts` so the main report orchestration stays concise and focused.
 */

import { existsSync } from "node:fs"
import { resolve } from "node:path"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { acceptedArtefactHashes } from "./artefact-tree.js"
import type { ParsedArtefact, ParsedVision } from "./artefact-types.js"
import { projectAudits } from "./audit-freshness.js"
import { evaluateElements } from "./element-report.js"
import type { AlignmentFinding } from "./findings.js"
import type { TestResultFile } from "./functional-test-types.js"
import type { SystemManifest } from "./manifest-types.js"
import { MAPPED_DEPENDENCY_KIND } from "./map-connections.js"
import type { WorkspaceOntologyView } from "./ontology.js"
import { checkShadowedOntologyTerms } from "./ontology-terms.js"
import type { RattorneyOngoing, RattorneyWipRequest, SystemRattorneyData } from "./rattorney-types.js"
import { loadProjectInstructionSet } from "./rizzstructions-bridge.js"
import type { SystemVersionTestResults } from "./system-version-records.js"
import { expandTrackedFiles } from "./tracked-files.js"
import type {
  EvaluatedSrqNode,
  ReverseImplRow,
  SystemAlignmentReport,
  SystemRattorneyReport,
  SystemReqoncileReport,
  WorkspaceAlignmentReport,
} from "./types.js"

/** Collect every SRQ ID currently tracked by an active rattorney request or unfinished non-audit task (SRQ-REQ-091). */
export function collectTrackedIncompleteSrqs(
  rattorneyOngoing: RattorneyOngoing | undefined,
  wipRequests: readonly RattorneyWipRequest[],
): ReadonlySet<string> {
  const tracked = new Set<string>()
  if (!rattorneyOngoing?.available) return tracked
  for (const req of wipRequests) {
    for (const id of req.srqs) tracked.add(id)
  }
  for (const record of rattorneyOngoing.records) {
    for (const req of record.requests) {
      for (const ref of req.requirements) {
        for (const id of ref.srqs) tracked.add(id)
      }
    }
  }
  for (const task of rattorneyOngoing.tasks ?? []) {
    for (const ref of task.requirements) {
      for (const id of ref.srqs) tracked.add(id)
    }
  }
  return tracked
}

/** Build a lookup from an SRQ's served UC IDs to the accepted hashes of all upstream `VIS`/`PRQ`/`EPI`/`UC` nodes (SRQ-REQ-006). */
export function buildUpstreamChainHashResolver(input: {
  readonly rootDir: string
  readonly visions: ReadonlyMap<string, ParsedVision>
  readonly prqs: ReadonlyMap<string, ParsedArtefact>
  readonly epics: ReadonlyMap<string, ParsedArtefact>
  readonly ucs: ReadonlyMap<string, ParsedArtefact>
}): (serves: readonly string[]) => ReadonlyMap<string, readonly string[]> {
  const { rootDir, visions, prqs, epics, ucs } = input
  const artefactHashes = new Map<string, readonly string[]>()
  for (const [id, vis] of visions) artefactHashes.set(id, acceptedArtefactHashes(rootDir, vis))
  for (const [id, prq] of prqs) artefactHashes.set(id, acceptedArtefactHashes(rootDir, prq))
  for (const [id, epi] of epics) artefactHashes.set(id, acceptedArtefactHashes(rootDir, epi))
  for (const [id, uc] of ucs) artefactHashes.set(id, acceptedArtefactHashes(rootDir, uc))

  return (serves: readonly string[]): ReadonlyMap<string, readonly string[]> => {
    const map = new Map<string, readonly string[]>()
    const add = (id: string) => {
      const hashes = artefactHashes.get(id)
      if (hashes) map.set(id, hashes)
    }
    for (const ucId of serves) {
      add(ucId)
      const uc = ucs.get(ucId)
      if (!uc) continue
      for (const epiId of uc.epics) {
        add(epiId)
        const epi = epics.get(epiId)
        for (const prqId of epi?.serves ?? []) {
          add(prqId)
          for (const visId of prqs.get(prqId)?.visions ?? []) add(visId)
        }
      }
      for (const prqId of uc.serves) {
        add(prqId)
        for (const visId of prqs.get(prqId)?.visions ?? []) add(visId)
      }
    }
    return map
  }
}

/** Derive overall system test status from version-bound unit/deployment reports or local test results (SRQ-REQ-057). */
export function resolveSystemTestStatus(
  manifest: SystemManifest,
  testResultsByKind: SystemVersionTestResults,
  testResults: TestResultFile | undefined,
  explicitVersionSelected: boolean,
): SystemAlignmentReport["testStatus"] {
  const hasVersionTestOutcome =
    testResultsByKind.unit.status !== "unknown" || testResultsByKind.deployment.status !== "unknown"
  if (hasVersionTestOutcome) {
    if (testResultsByKind.unit.status === "error" || testResultsByKind.deployment.status === "error") {
      return "error"
    }
    if (testResultsByKind.unit.status === "failed" || testResultsByKind.deployment.status === "failed") {
      return "failed"
    }
    return "passed"
  }
  if (explicitVersionSelected) {
    return manifest.tests ? "not-run" : "not-configured"
  }
  return manifest.tests ? (testResults?.status ?? "not-run") : "not-configured"
}

/**
 * What the report says about the ongoing work of `rattorney`.
 *
 * The summary is there whenever the workspace is connected to `rattorney` — even when no
 * request is in flight, because the count is what tells `reqoncile` that the work is done.
 * When the service cannot be read, the work is unavailable and the report says why.
 */
export function rattorneyReportFor(data: SystemRattorneyData | undefined): SystemRattorneyReport | undefined {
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
export function reqoncileReportFor(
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

/** Build reverse IMPL coverage rows and record `orphan-impl` warnings for unclaimed tracked files. */
export function evaluateReverseImplCoverage(
  manifest: SystemManifest,
  claimedImplToSrqs: ReadonlyMap<string, ReadonlySet<string>>,
  findings: AlignmentFinding[],
): ReverseImplRow[] {
  const trackedFiles =
    manifest.mode === "external"
      ? []
      : expandTrackedFiles(manifest.rootDir, manifest.trackedImpl, manifest.ignoreImpl)
  const allImplPaths = new Set<string>([...trackedFiles, ...claimedImplToSrqs.keys()])
  return [...allImplPaths].sort().map((p) => {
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
}

/** Assemble deduplicated workspace dependency edges from manifest-only deps, map connections, and libraries (SRQ-REQ-007). */
export function buildWorkspaceEdges(
  systems: readonly SystemAlignmentReport[],
): WorkspaceAlignmentReport["edges"] {
  const edges: WorkspaceAlignmentReport["edges"][number][] = []
  const seen = new Set<string>()
  const pushEdge = (edge: WorkspaceAlignmentReport["edges"][number]): void => {
    const key = `${edge.from}\0${edge.to}\0${edge.kind}\0${edge.srq ?? ""}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push(edge)
  }

  for (const sys of systems) {
    for (const dep of sys.dependencies) {
      if (dep.kind === MAPPED_DEPENDENCY_KIND) continue
      pushEdge({
        from: sys.id,
        to: dep.target,
        kind: dep.kind,
        ...(dep.srq ? { srq: dep.srq } : {}),
        ...(dep.note ? { note: dep.note } : {}),
      })
    }
    const mapConn = sys.mapConnections
    if (!mapConn) continue
    for (const conn of mapConn.connections) {
      if (conn.direction !== "outgoing") continue
      const srqs = conn.srqs && conn.srqs.length > 0 ? conn.srqs : [undefined]
      for (const srq of srqs) {
        pushEdge({
          from: sys.id,
          to: conn.partner,
          kind: conn.type,
          place: conn.place,
          ...(srq ? { srq } : {}),
          ...(conn.what ? { note: conn.what } : {}),
        })
      }
    }
    for (const lib of mapConn.libraries) {
      if (lib.role !== "uses") continue
      const srqs = lib.srqs && lib.srqs.length > 0 ? lib.srqs : [undefined]
      for (const srq of srqs) {
        pushEdge({
          from: sys.id,
          to: lib.id,
          kind: "library",
          place: lib.place,
          ...(srq ? { srq } : {}),
          ...(lib.what ? { note: lib.what } : {}),
        })
      }
    }
  }

  return edges
}

/** Attach ontology term checks, project rizzstructions handbook, and evaluated elements to a workspace system. */
export function attachWorkspaceProjectExtras(
  workspaceRoot: string,
  manifest: SystemManifest,
  system: SystemAlignmentReport,
  ontology: WorkspaceOntologyView,
): SystemAlignmentReport {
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
  return evaluateElements(manifest, {
    ...system,
    instructionSet,
    findings: [...system.findings, ...shadowedTerms, ...missing],
  })
}
