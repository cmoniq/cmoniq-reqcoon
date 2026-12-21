import type { AlignmentFinding, EvaluatedSrqNode } from "../core/types.js"

/** The longest review note the cockpit accepts — the note is a remark, not a report. */
export const MAX_REVIEW_NOTE_CHARS = 500

/**
 * The decisions a human may record.
 *
 * `unreviewed` is the absence of a decision and `unavailable` is the absence of an
 * answer — neither is something a human records.
 */
export type ReviewDecision = "fulfilled" | "violated"

export const REVIEW_DECISIONS: readonly ReviewDecision[] = ["fulfilled", "violated"]

/** True when a linked file of the requirement does not exist on disk. */
function hasBrokenLink(findings: readonly AlignmentFinding[], srqId: string): boolean {
  return findings.some((f) => f.kind === "broken-link" && f.nodeId === srqId)
}

/**
 * The reasons why the evidence speaks against a fulfilment.
 *
 * A red functional test, a broken link, a documented state of `violated` and a semantic
 * audit that reported drift are statements about the code. They are shown next to the
 * review — they never refuse it: the review is the decision of the developer, and the
 * evidence stays visible beside it.
 */
function contradictsFulfilment(
  srq: EvaluatedSrqNode,
  findings: readonly AlignmentFinding[],
): string[] {
  const reasons: string[] = []
  if (srq.testStatus === "failed") reasons.push("The functional test of this requirement fails.")
  if (srq.docState === "violated") reasons.push("The documented state of this requirement is violated.")
  // A semantic audit that looked at the files of today and found drift is evidence about
  // the code. An outdated audit says nothing about them.
  if (srq.semanticAudit?.verdict === "drifted" && srq.semanticAudit.matchesCurrentHashes) {
    reasons.push("The semantic audit found drift in the files of today.")
  }
  if (hasBrokenLink(findings, srq.id)) reasons.push("A linked file of this requirement is missing on disk.")
  return reasons
}

/**
 * The requirements a bulk fulfilment may cover: those the evidence does not speak
 * against, and that nobody has decided about yet.
 *
 * The bulk decision is a convenience of the Cockpit; the single decision of the
 * developer is recorded either way.
 */
export function findReviewableRequirements(
  srqs: readonly EvaluatedSrqNode[],
  findings: readonly AlignmentFinding[],
): EvaluatedSrqNode[] {
  return srqs.filter(
    (s) => contradictsFulfilment(s, findings).length === 0 && s.alignmentReview.human !== "fulfilled",
  )
}
