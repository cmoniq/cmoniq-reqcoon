import type { RecordsRecordBase } from "./model.js"

/**
 * The reviews of Reqcoon.
 *
 * There are four kinds of review: the requirement review (the wording and the content of
 * a requirement) and the alignment review (whether the product fulfils it) — each of them
 * once by the human and once by the agent.
 *
 * The two human reviews are records of their own: the developer writes them, one act after
 * the other, and each of them is a fact that never changes. The two agentic reviews are the
 * two results of an audit report: an audit is one act with one date and one auditor, so
 * its two results belong to the same record instead of to two.
 */

/** What the developer decided about the wording and the content of a requirement. */
export interface RecordsHumanRequirementReviewRecord extends RecordsRecordBase {
  readonly kind: "human-requirement-review"
  /** The system the reviewed requirement belongs to. */
  readonly system: string
  /** The requirement that was reviewed — a product requirement, an epic, a use case or a system requirement, named by its id. */
  readonly srq: string
  /** What the human decided. */
  readonly status: "accepted" | "disputed"
  /** Why the requirement was disputed — a dispute without a reason tells the author nothing. */
  readonly reason?: string
  /** When. */
  readonly reviewedAt: string
  /** Who. */
  readonly reviewer: string
  /** The hash of the text the human looked at — a changed text makes the review outdated. */
  readonly srqHash: string
}

/** What the developer decided about whether the product fulfils a system requirement. */
export interface RecordsHumanAlignmentReviewRecord extends RecordsRecordBase {
  readonly kind: "human-alignment-review"
  /** The system the reviewed requirement belongs to. */
  readonly system: string
  /** The requirement that was reviewed. */
  readonly srq: string
  /** What the human decided. */
  readonly status: "fulfilled" | "violated"
  /** When. */
  readonly reviewedAt: string
  /** Who. */
  readonly reviewer: string
  /** The note of the human. */
  readonly note?: string
  /** The hash of the requirement the human looked at. */
  readonly srqHash: string
  /** The hash of the implementation the human looked at. */
  readonly implHash: string
  /** The hash of the test the human looked at. */
  readonly testHash: string
  /** The hash of the document the human looked at. */
  readonly docHash: string
}

/**
 * What the agent of reqoncile found about the wording and the content of a requirement.
 *
 * It is one of the two results of an audit report. A report that carries no such result
 * has not reviewed the requirement — that is the "unaudited" of the terms, not a third
 * verdict.
 */
export interface RecordsAgenticRequirementReview {
  /** What the agent found: the wording and the content are sound, or they are flawed. */
  readonly verdict: "sound" | "flawed"
  /** What the agent found, one finding after the other. */
  readonly findings: readonly string[]
  /** How sure the agent is, in percent. */
  readonly confidence: number
  /** The evidence for the verdict. */
  readonly evidence: string
}

/** One line-verified coding-convention deviation recorded by a code-quality review (SRQ-RCL-027). */
export interface RecordsCodeQualityFinding {
  /** The file containing the deviation, relative to the project root. */
  readonly file: string
  /** 1-based line number of the deviation. */
  readonly line: number
  /** The verbatim text at that line. */
  readonly text: string
  /** The violated coding convention. */
  readonly convention: string
}

/**
 * Agentic code-quality review for one linked implementation file (SRQ-RCL-027).
 *
 * Carried on an `audit-report` separately from the alignment and requirement reviews so
 * coding-convention findings never alter requirement-alignment verdicts.
 */
export interface RecordsCodeQualityReview {
  /** Linked implementation file path relative to the project root. */
  readonly file: string
  /** Whether the file follows the active coding conventions. */
  readonly verdict: "conforming" | "non-conforming"
  /** Reviewer confidence from 0 to 100. */
  readonly confidence: number
  /** One-sentence summary of the review outcome. */
  readonly evidence: string
  /** Line-verified convention deviations. */
  readonly findings: readonly RecordsCodeQualityFinding[]
  /** Content hash of the reviewed implementation file. */
  readonly fileHash: string
  /** Content hash of the active coding conventions used for the review. */
  readonly conventionsHash: string
}

/** One quoted source line backing a declarative audit-phase finding (SRQ-RCL-042). */
export interface RecordsAuditPhaseQuote {
  /** File path relative to the project root. */
  readonly path: string
  /** 1-based line number in the file. */
  readonly line: number
  /** Verbatim text excerpt from that line. */
  readonly text: string
}

/** One agentic finding recorded by a declarative audit phase (SRQ-RCL-042). */
export interface RecordsAuditPhaseFinding {
  /** Concise finding summary. */
  readonly summary: string
  /** Optional line citations backing the finding. */
  readonly quotes?: readonly RecordsAuditPhaseQuote[]
}

/**
 * Recorded result of one declarative audit phase on an `audit-report` (SRQ-RCL-042).
 *
 * Stands apart from the alignment, requirement, and code-quality reviews.
 */
export interface RecordsAuditPhaseReview {
  /** Audit type identifier that included this phase. */
  readonly auditType: string
  /** Declarative audit-phase identifier. */
  readonly auditPhase: string
  /** Outcome of the phase check and optional agentic review. */
  readonly verdict: "adequate" | "gaps-found" | "not-applicable"
  /** Confidence score from 0 to 100. */
  readonly confidence: number
  /** One-sentence summary of the phase verdict. */
  readonly evidence: string
  /** Deterministic check findings for this phase. */
  readonly deterministicFindings: readonly string[]
  /** Line-verified agentic findings for this phase. */
  readonly findings: readonly RecordsAuditPhaseFinding[]
  /** Model identifier that answered the phase review, when an agentic review ran. */
  readonly model?: string
  /** SHA-256 hash of the phase prompt, when an agentic review ran. */
  readonly promptHash?: string
}
