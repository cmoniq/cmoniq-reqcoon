import { evaluateWorkspace } from "../src/index.js"
import type { EvaluatedSrqNode } from "../src/core/types.js"
import {
  alignmentReviewRecord,
  auditReportFor,
  emptyRecords,
  requirementReviewRecord,
} from "./records-helper.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"

/**
 * The records of the two kinds of review, built by hand for the demo workspace.
 *
 * The reviews carry the hashes of the moment they were made: a review that speaks about
 * other files is a different thing, and a test of the kinds would prove nothing with it.
 */

/** When the reviews of the fixture were made. */
const REVIEWED_AT = "2026-12-01T10:00:00.000Z"

/** The node of a requirement of the workspace, as the engine reads it. */
export function demoNode(dir: string, srqId: string): EvaluatedSrqNode {
  const report = evaluateWorkspace(dir, undefined, undefined, emptyRecords())
  const node = report.systems[0]!.srqs.find((s) => s.id === srqId)
  if (!node) throw new Error(`the workspace holds no requirement ${srqId}`)
  return node
}

/** The reviews a test wants the service of the records to hold. */
export interface DemoReviews {
  /** The review of the human about the requirement itself. */
  readonly requirement?: {
    readonly srq: string
    readonly status: "accepted" | "disputed"
    readonly reason?: string
  }
  /** The review of the human about the fulfilment of the requirement. */
  readonly alignment?: {
    readonly srq: string
    readonly status: "fulfilled" | "violated"
  }
  /** The review of the agent about the requirement, carried by an audit. */
  readonly agentic?: {
    readonly srq: string
    readonly verdict: "sound" | "flawed"
  }
}

/** The records of a service that holds the wanted reviews. */
export function reviewsOf(dir: string, reviews: DemoReviews): WorkspaceRecords {
  const requirement = reviews.requirement
  const alignment = reviews.alignment
  const agentic = reviews.agentic
  return {
    ...emptyRecords(),
    requirementReviews: requirement
      ? [
          requirementReviewRecord({
            system: "demo",
            srq: requirement.srq,
            status: requirement.status,
            ...(requirement.reason ? { reason: requirement.reason } : {}),
            reviewedAt: REVIEWED_AT,
            srqHash: demoNode(dir, requirement.srq).srqHash,
          }),
        ]
      : [],
    alignmentReviews: alignment
      ? [
          alignmentReviewRecord({
            system: "demo",
            srq: alignment.srq,
            status: alignment.status,
            reviewedAt: REVIEWED_AT,
            srqHash: demoNode(dir, alignment.srq).srqHash,
            implHash: demoNode(dir, alignment.srq).implHash,
            testHash: demoNode(dir, alignment.srq).testHash,
            docHash: demoNode(dir, alignment.srq).docHash,
          }),
        ]
      : [],
    auditReports: agentic
      ? [
          auditReportFor(demoNode(dir, agentic.srq), {
            system: "demo",
            result: "aligned",
            requirementReview: {
              verdict: agentic.verdict,
              findings: [],
              confidence: 90,
              evidence: "The wording of the requirement is clear.",
            },
          }),
        ]
      : [],
  }
}
