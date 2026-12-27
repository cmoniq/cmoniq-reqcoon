import type {
  RecordsAuditDifference,
  RecordsAuditNode,
  RecordsAuditReportRecord,
  RecordsRecordBase,
} from "./model.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsAuditPhaseReview,
  RecordsCodeQualityReview,
} from "./review-model.js"

/**
 * Interactive session audit record — parallel to `reqoncile`'s `audit-report` (SRQ-REQ-095).
 *
 * Interactive coding agents (and developers via CLI) record post-implementation audits as
 * immutable `session-audit` records. `audit-report` remains exclusive to `reqoncile`, while
 * `reqcoon` and `reqoncile` treat a current `session-audit` as a Layer 2 stand-in with
 * explicit provenance.
 */
export interface RecordsSessionAuditRecord extends RecordsRecordBase {
  readonly kind: "session-audit"
  /** The system the audit belongs to — always known pre-land and post-land. */
  readonly system: string
  /** Optional system version the audit ran against (present post-land when matched; omitted pre-land). */
  readonly systemVersionId?: string
  /** The node the audit started from (requirement ID or project-relative file path). */
  readonly startNode: string
  /** The connected nodes, with their deterministic content hashes. */
  readonly nodes: readonly RecordsAuditNode[]
  /** The alignment verdict — there is no third answer. */
  readonly result: "aligned" | "drifted"
  /** How sure the auditor is, in percent (0 to 100). */
  readonly confidence: number
  /** The evidence for the alignment verdict. */
  readonly evidence: string
  /** The differences the auditor found — at least one when `result === "drifted"`. */
  readonly differences: readonly RecordsAuditDifference[]
  /** Optional agentic requirement review. */
  readonly requirementReview?: RecordsAgenticRequirementReview
  /** Optional code-quality reviews per linked implementation file. */
  readonly codeQuality?: readonly RecordsCodeQualityReview[]
  /** Optional declarative audit-phase reviews. */
  readonly auditPhases?: readonly RecordsAuditPhaseReview[]
  /** Who audited (for example, the interactive agent or developer identifier). */
  readonly auditor: string
  /** ISO 8601 timestamp when the audit ran. */
  readonly auditedAt: string
  /** Optional model identifier that performed the audit. */
  readonly model?: string
  /** Optional interactive session identifier. */
  readonly sessionId?: string
  /** Optional authorizing rattorney request identifier. */
  readonly requestId?: string
}

/** Any semantic audit record: an automated `audit-report` or a parallel `session-audit` stand-in. */
export type RecordsSemanticAuditRecord = RecordsAuditReportRecord | RecordsSessionAuditRecord

/** The canonical identity content hashed into a `session-audit` record ID. */
export function sessionAuditIdentityContent(
  record: Omit<RecordsSessionAuditRecord, "id">,
): unknown {
  return {
    system: record.system,
    ...(record.systemVersionId !== undefined ? { systemVersionId: record.systemVersionId } : {}),
    startNode: record.startNode,
    nodes: record.nodes,
    result: record.result,
    confidence: record.confidence,
    evidence: record.evidence,
    differences: record.differences,
    ...(record.requirementReview !== undefined
      ? { requirementReview: record.requirementReview }
      : {}),
    ...(record.codeQuality !== undefined ? { codeQuality: record.codeQuality } : {}),
    ...(record.auditPhases !== undefined ? { auditPhases: record.auditPhases } : {}),
    auditor: record.auditor,
    auditedAt: record.auditedAt,
    ...(record.model !== undefined ? { model: record.model } : {}),
    ...(record.sessionId !== undefined ? { sessionId: record.sessionId } : {}),
    ...(record.requestId !== undefined ? { requestId: record.requestId } : {}),
  }
}
