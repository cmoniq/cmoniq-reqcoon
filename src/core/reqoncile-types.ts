/**
 * The Layer 2 of Reqcoon: what `reqoncile` reports about the semantic alignment.
 *
 * The types live in their own file: `types.ts` carries the whole model of the report and
 * stands at its budget. The audit reports themselves are records of the service of the
 * records — these types are the view of Reqcoon on them.
 */

/**
 * The verdict of a Layer 2 semantic audit.
 *
 * There is no third answer: an audit that did not run has no report, and a report that
 * was not made is not "uncertain".
 */
export type ReqoncileAuditVerdict = "aligned" | "drifted"

/**
 * The displayed agentic state of any requirement (PRQ, EPI, UC, or SRQ) per SRQ-REQ-008:
 * `aligned` or `drifted` when the last audit is current, `outdated` when something the
 * audit used has changed, and `not-audited` when no audit exists.
 */
export type AgenticAuditStatus = "aligned" | "drifted" | "outdated" | "not-audited"

/** Agentic state summary shown on every requirement tier (SRQ-REQ-008). */
export interface AgenticAuditSummary {
  readonly status: AgenticAuditStatus
  /** Record kind that produced this summary (`audit-report` or `session-audit`), absent when `not-audited`. */
  readonly kind?: "audit-report" | "session-audit"
  /** Result of the last audit (`aligned` or `drifted`), absent when `not-audited`. */
  readonly verdict?: ReqoncileAuditVerdict
  /** Confidence (0–100) of the last audit, absent when `not-audited`. */
  readonly confidence?: number
  readonly auditedAt?: string
  readonly agent?: string
  readonly reasoning?: string
  readonly outdated: boolean
}

/**
 * One difference that the auditor found.
 *
 * A difference that the newest report no longer names is `gone`: it was reported once and
 * is not there any more.
 */
export interface ReqoncileDifference {
  /** The evidence of the difference — what shows that it is there. */
  readonly evidence: string
  /** The nodes that may have to change because of it. */
  readonly nodes: readonly string[]
  /** Whether the difference is still there. */
  readonly status: "open" | "gone"
}

/**
 * One Layer 2 audit, as the service of the records holds it.
 *
 * The four hashes are the files the auditor looked at. Reqcoon compares them with the
 * files of today — an audit of yesterday says nothing about the code of today.
 */
export interface ReqoncileAuditRecord {
  readonly srq: string
  /** Record kind that produced this Layer 2 verdict (`audit-report` or parallel `session-audit` stand-in). */
  readonly kind?: "audit-report" | "session-audit"
  readonly verdict: ReqoncileAuditVerdict
  /** How sure the auditor was, in percent. */
  readonly confidence: number
  readonly auditedAt: string
  readonly agent: string
  /** Optional model identifier recorded on the audit. */
  readonly model?: string
  /** Optional interactive session identifier (present on `session-audit` records). */
  readonly sessionId?: string
  /** Optional authorizing rattorney request identifier (present on `session-audit` records). */
  readonly requestId?: string
  readonly reasoning: string
  /** The differences the auditor found. */
  readonly differences: readonly ReqoncileDifference[]
  readonly srqHash: string
  readonly implHash: string
  readonly testHash: string
  readonly docHash: string
}

/** A Layer 2 audit with the verdict of Reqcoon about its freshness. */
export interface ReqoncileSrqAudit extends ReqoncileAuditRecord {
  /** True when the audited files are still the files on disk. */
  readonly matchesCurrentHashes: boolean
}

/** What the Cockpit shows about `reqoncile` for one system. */
export interface SystemReqoncileReport {
  readonly connected: boolean
  readonly uiUrl?: string
  /** When the newest Layer 2 audit of the system was made. */
  readonly lastAuditAt?: string
  readonly auditedCount: number
  readonly alignedCount: number
  readonly driftedCount: number
  /** Audits whose files have changed since the audit was made. */
  readonly outdatedCount: number
}
