import type {
  RecordsSemanticAuditRecord,
  RecordsSnapshotNode,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
  RecordsTestResult,
} from "../records/model.js"
import { type WorkspaceRecords } from "../records/workspace-records.js"
import { getRecordsLookupIndex } from "./records-index.js"
import type { SrqTestStatus } from "./functional-test-types.js"
import type { AgenticAuditSummary, ReqoncileSrqAudit } from "./reqoncile-types.js"
import { normalizeWording, wordingOfSnapshotText } from "./requirement-text.js"

/**
 * Shared requirement-node and test-result freshness rules for semantic audits (SRQ-REQ-006, SRQ-REQ-008).
 *
 * Both the Cockpit (`src/core/records-state.ts`) and the read-only MCP bridge
 * (`src/bridge/records-audit-matching.ts`) judge whether an audit still matches the
 * current requirement, chain, and test results through this single module.
 */

const WHOLE_SYSTEM_TEST_RESULT_NAME = "the tests of the system"

/** Inputs for judging whether the requirement node of an audit report matches today. */
export interface RequirementFreshnessInput {
  /** The requirement hash recorded inside the audit report node. */
  readonly auditedHash: string
  /** The current definition hash of the requirement (`hashSrqDefinition` or snapshot hash). */
  readonly currentHash: string
  /** The current requirement wording (Requirement cell alone, without verification). */
  readonly currentWording?: string
  /** The current `## Terms` hash (`hashSrqTerms`), when known. */
  readonly currentTermsHash?: string
  /** The snapshot requirement node from the audit's `systemVersionId`, when present. */
  readonly auditedSnapshotNode?: RecordsSnapshotNode
}

/** Inputs for judging whether test results covering an SRQ changed since an audit (SRQ-REQ-006). */
export interface AuditTestFreshnessInput {
  readonly report: Pick<RecordsSemanticAuditRecord, "auditedAt" | "result" | "nodes"> & {
    readonly systemVersionId?: string
  }
  readonly srqId: string
  readonly testReports?: readonly RecordsTestReportRecord[]
  readonly systemVersionIds?: ReadonlySet<string>
  readonly hasLinkedTests?: boolean
  readonly localTestResult?: {
    readonly status: SrqTestStatus
    readonly generatedAt?: string
  }
}

/** Lookup source for stored system versions, either as an array or pre-indexed map. */
export type SystemVersionLookup =
  | readonly RecordsSystemVersionRecord[]
  | ReadonlyMap<string, RecordsSystemVersionRecord>

/**
 * Find the requirement snapshot node inside the system version named by an audit report.
 */
export function findSnapshotRequirementNode(
  systemVersions: SystemVersionLookup | undefined,
  systemVersionId: string,
  srqId: string,
): RecordsSnapshotNode | undefined {
  if (!systemVersions) return undefined
  const version =
    "get" in systemVersions && typeof systemVersions.get === "function"
      ? systemVersions.get(systemVersionId)
      : (systemVersions as readonly RecordsSystemVersionRecord[]).find(
          (candidate) => candidate.id === systemVersionId,
        )
  return version?.snapshot?.nodes.find(
    (node) => node.kind === "requirement" && node.id === srqId,
  )
}

/**
 * Whether the requirement node of an audit report counts as unchanged (SRQ-REQ-006).
 *
 * Counts as unchanged when either:
 * 1. the stored requirement hash equals the current hash, or
 * 2. the wording in the snapshot of the report's system version equals the current wording,
 *    AND the `## Terms` hashes are equal (skipping the Terms comparison when the old
 *    snapshot node carries no `termsHash`).
 *
 * When the system version or its requirement snapshot node is missing, only rule 1 applies.
 */
export function requirementNodeMatchesCurrent(input: RequirementFreshnessInput): boolean {
  if (input.auditedHash === input.currentHash) return true
  const snapshotText = input.auditedSnapshotNode?.text
  if (snapshotText === undefined || input.currentWording === undefined) return false
  if (
    normalizeWording(wordingOfSnapshotText(snapshotText)) !==
    normalizeWording(input.currentWording)
  ) {
    return false
  }
  const auditedTermsHash = input.auditedSnapshotNode?.termsHash
  if (auditedTermsHash !== undefined && input.currentTermsHash !== undefined) {
    return auditedTermsHash === input.currentTermsHash
  }
  return true
}

/**
 * Select the authoritative semantic audit from candidates covering one target (SRQ-REQ-008, SRQ-REQ-095).
 *
 * When `isCurrent` is provided, the newest current automated `audit-report` takes precedence
 * over any `session-audit` stand-in covering unchanged artefacts so a stand-in never masks
 * an independent automated verdict. Otherwise (or when no current `audit-report` exists),
 * the newest candidate wins, breaking exact timestamp ties in favor of `audit-report`.
 */
export function selectSemanticAudit(
  candidates: readonly RecordsSemanticAuditRecord[],
  matches: (report: RecordsSemanticAuditRecord) => boolean,
  isCurrent?: (report: RecordsSemanticAuditRecord) => boolean,
): RecordsSemanticAuditRecord | undefined {
  let newestCurrentReport: RecordsSemanticAuditRecord | undefined
  let newestAny: RecordsSemanticAuditRecord | undefined
  for (const report of candidates) {
    if (!matches(report)) continue
    if (
      !newestAny ||
      report.auditedAt > newestAny.auditedAt ||
      (report.auditedAt === newestAny.auditedAt &&
        report.kind === "audit-report" &&
        newestAny.kind !== "audit-report")
    ) {
      newestAny = report
    }
    if (isCurrent && report.kind === "audit-report" && isCurrent(report)) {
      if (!newestCurrentReport || report.auditedAt > newestCurrentReport.auditedAt) {
        newestCurrentReport = report
      }
    }
  }
  return newestCurrentReport ?? newestAny
}

/**
 * Semantic audits (`audit-report` and `session-audit`) belonging to one project across all of
 * its recorded system versions (SRQ-REQ-008).
 *
 * A `session-audit` carries `system` directly and matches only when `audit.system === project`.
 * An `audit-report` whose `systemVersionId` is registered in `records.systemVersions` matches
 * only when that version belongs to `project`. An orphan `audit-report` whose
 * `systemVersionId` was never delivered falls back to matching `requirementIds` when provided.
 */
export function projectAudits(
  records: WorkspaceRecords,
  project: string,
  requirementIds?: ReadonlySet<string>,
): readonly RecordsSemanticAuditRecord[] {
  const index = getRecordsLookupIndex(records)
  const own = index.auditsByProject.get(project)
  if (index.orphanAudits.length === 0) {
    return own ?? []
  }
  const matchingOrphans =
    requirementIds === undefined
      ? index.orphanAudits
      : index.orphanAudits.filter(
          (audit) =>
            requirementIds.has(audit.startNode) ||
            audit.nodes.some((node) => node.kind === "requirement" && requirementIds.has(node.id)),
        )
  if (!own || own.length === 0) return matchingOrphans
  if (matchingOrphans.length === 0) return own
  return [...own, ...matchingOrphans]
}

function srqResultInReport(
  report: RecordsTestReportRecord,
  srqId: string,
  hasLinkedTests: boolean,
): RecordsTestResult["status"] | undefined {
  const direct = report.results.find((entry) => entry.name === srqId)
  if (direct) return direct.status
  if (!hasLinkedTests) return undefined
  const whole = report.results.find((entry) => entry.name === WHOLE_SYSTEM_TEST_RESULT_NAME)
  return whole?.status
}

/**
 * Whether recorded test results covering `srqId` have changed since `report.auditedAt` (SRQ-REQ-006).
 *
 * Marks the audit outdated when:
 * 1. the audit recorded an explicit `test-result` node whose status no longer matches today;
 * 2. a post-audit `test-report` (for either `unit` or `deployment`) disagrees with the last
 *    pre-audit `test-report` of the same kind;
 * 3. a post-audit `test-report` or local test run introduces a failing/error result against an
 *    `aligned` audit, or a post-audit passing `test-report` follows a `drifted` audit.
 */
export function testResultChangedSinceAudit(input: AuditTestFreshnessInput): boolean {
  const { report, srqId, testReports = [], systemVersionIds, hasLinkedTests = true, localTestResult } = input

  const relevantReports = testReports.filter((candidate) => {
    if (systemVersionIds && systemVersionIds.size > 0 && !systemVersionIds.has(candidate.systemVersionId)) {
      return false
    }
    return srqResultInReport(candidate, srqId, hasLinkedTests) !== undefined
  })

  // 1. Explicit test-result node recorded inside audit.nodes.
  const explicitNode = report.nodes.find(
    (node) =>
      node.kind === "test-result" &&
      (node.id === srqId || node.id === `test-result:${srqId}`),
  )
  if (explicitNode) {
    let latestStatus: string | undefined
    let latestRanAt = ""
    for (const candidate of relevantReports) {
      const status = srqResultInReport(candidate, srqId, hasLinkedTests)
      if (!status) continue
      if (!latestRanAt || candidate.ranAt >= latestRanAt) {
        latestRanAt = candidate.ranAt
        latestStatus = status
      }
    }
    if (!latestStatus && localTestResult && localTestResult.status !== "unknown") {
      latestStatus = localTestResult.status
    }
    if (latestStatus !== undefined && explicitNode.hash !== latestStatus) {
      return true
    }
  }

  // 2. Version-bound / records test-report transitions after `report.auditedAt`.
  for (const kind of ["unit", "deployment"] as const) {
    let before: { readonly status: RecordsTestResult["status"]; readonly ranAt: string } | undefined
    let after: { readonly status: RecordsTestResult["status"]; readonly ranAt: string } | undefined
    for (const candidate of relevantReports) {
      if (candidate.kindOfTest !== kind) continue
      const status = srqResultInReport(candidate, srqId, hasLinkedTests)
      if (!status) continue
      if (candidate.ranAt <= report.auditedAt) {
        if (!before || candidate.ranAt >= before.ranAt) before = { status, ranAt: candidate.ranAt }
      } else {
        if (!after || candidate.ranAt >= after.ranAt) after = { status, ranAt: candidate.ranAt }
      }
    }
    if (!after) continue
    if (before) {
      if (after.status !== before.status) return true
    } else {
      if (after.status !== "passed" && report.result === "aligned") return true
      if (after.status === "passed" && report.result === "drifted") return true
    }
  }

  // 3. Local test result file failing after an aligned audit.
  if (
    localTestResult?.generatedAt &&
    localTestResult.generatedAt > report.auditedAt &&
    localTestResult.status === "failed" &&
    report.result === "aligned"
  ) {
    return true
  }

  return false
}

/**
 * Derive the user-facing agentic audit summary (SRQ-REQ-008) from an optional audit record.
 */
export function agenticAuditSummaryFrom(
  audit: ReqoncileSrqAudit | undefined,
): AgenticAuditSummary {
  if (!audit) return { status: "not-audited", outdated: false }
  return {
    status: audit.matchesCurrentHashes ? audit.verdict : "outdated",
    ...(audit.kind ? { kind: audit.kind } : {}),
    verdict: audit.verdict,
    confidence: audit.confidence,
    auditedAt: audit.auditedAt,
    agent: audit.agent,
    reasoning: audit.reasoning,
    outdated: !audit.matchesCurrentHashes,
  }
}
