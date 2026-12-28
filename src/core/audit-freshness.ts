import type {
  RecordsSemanticAuditRecord,
  RecordsSnapshotNode,
  RecordsSystemVersionRecord,
} from "../records/model.js"
import { allSemanticAudits, type WorkspaceRecords } from "../records/workspace-records.js"
import { normalizeWording, wordingOfSnapshotText } from "./requirement-text.js"

/**
 * Shared requirement-node freshness rule for semantic audits (SRQ-REQ-006).
 *
 * Both the Cockpit (`src/core/records-state.ts`) and the read-only MCP bridge
 * (`src/bridge/records-audit-matching.ts`) judge whether an audit's requirement node still
 * matches the current requirement through this single module.
 */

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
  const systemByVersionId = new Map(
    records.systemVersions.map((candidate) => [candidate.id, candidate.system]),
  )
  return allSemanticAudits(records).filter((audit) => {
    if (audit.kind === "session-audit") return audit.system === project
    const owner = systemByVersionId.get(audit.systemVersionId)
    if (owner !== undefined) return owner === project
    if (requirementIds === undefined) return true
    return (
      requirementIds.has(audit.startNode) ||
      audit.nodes.some((node) => node.kind === "requirement" && requirementIds.has(node.id))
    )
  })
}
