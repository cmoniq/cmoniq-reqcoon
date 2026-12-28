/**
 * Auxiliary report projections for `evaluateSystem` (SRQ-REQ-006, SRQ-REQ-008, SRQ-REQ-024, SRQ-REQ-057, SRQ-REQ-091).
 *
 * Kept separate from `report.ts` so the main report orchestration stays concise and focused.
 */

import type { WorkspaceRecords } from "../records/workspace-records.js"
import { acceptedArtefactHashes } from "./artefact-tree.js"
import type { ParsedArtefact, ParsedVision } from "./artefact-types.js"
import { projectAudits } from "./audit-freshness.js"
import type { TestResultFile } from "./functional-test-types.js"
import type { SystemManifest } from "./manifest-types.js"
import type { RattorneyOngoing, RattorneyWipRequest, SystemRattorneyData } from "./rattorney-types.js"
import type { SystemVersionTestResults } from "./system-version-records.js"
import type {
  EvaluatedSrqNode,
  SystemAlignmentReport,
  SystemRattorneyReport,
  SystemReqoncileReport,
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
