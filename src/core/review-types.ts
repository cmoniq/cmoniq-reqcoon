/**
 * The documented state of a requirement and the review of a human.
 *
 * They live in a module of their own, because the types of the cockpit are many and a
 * file of them grows; `types.ts` re-exports them, so that every module that reads the
 * types of the cockpit keeps one import.
 */

export type RequirementDocState = "verified" | "implemented" | "partial" | "open" | "violated" | "planned" | "proposed" | "blocked" | "declined" | "ai-generated"

/**
 * The Automated Alignment Status of a requirement — what the deterministic gates and the
 * semantic audits can prove on their own.
 *
 * It never carries the provenance of a requirement: an AI-drafted requirement is `stale`,
 * `unimplemented` or `drifted` like any other, and its origin lives in `isAiDraft`.
 */
export type AlignmentState = "aligned" | "stale" | "drifted" | "unimplemented" | "orphan"

/**
 * The Human Review Status of a requirement — what a human decided about it.
 *
 * Only a human may set it (the Cockpit writes it into the service of the records); no
 * audit and no agent ever writes it. `unreviewed` means nobody has looked at the
 * requirement yet, and `unavailable` means that nobody could read the answers.
 */
export type HumanReviewStatus = "unreviewed" | "fulfilled" | "violated" | "unavailable"

/**
 * One human review of one requirement.
 *
 * The four hashes are the snapshot the human looked at: they are the baseline the engine
 * compares against, so a review that goes stale is a review of something that has changed
 * since. The record lives in the service of the records.
 */
export interface HumanReviewRecord {
  readonly srq: string
  readonly status: Exclude<HumanReviewStatus, "unreviewed">
  readonly reviewedAt: string
  readonly reviewer: string
  readonly note?: string
  readonly srqHash: string
  readonly implHash: string
  readonly testHash: string
  readonly docHash: string
}
