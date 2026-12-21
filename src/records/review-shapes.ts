import type {
  RecordsAgenticRequirementReview,
  RecordsHumanAlignmentReviewRecord,
  RecordsHumanRequirementReviewRecord,
} from "./review-model.js"
import type { RecordsIssue } from "./errors.js"
import { isFilledString, isNumberInRange, isRecordObject, isTimestamp } from "./shape-helpers.js"

/**
 * The shape of the reviews.
 *
 * The four kinds of review are checked here: the two of the humans, which are records of
 * their own, and the requirement review of the agent, which is one of the two results of
 * an audit report. Every wrong field is named, so that the sender can correct its own
 * review.
 */

/** Check the shape of a human requirement review. */
export function checkHumanRequirementReviewShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsHumanRequirementReviewRecord | undefined {
  const system = isFilledString(input.system) ? input.system : undefined
  if (!system) issues.push({ field: "system", expected: "a non-empty string" })
  const srq = isFilledString(input.srq) ? input.srq : undefined
  if (!srq) issues.push({ field: "srq", expected: "a non-empty string" })
  if (input.status !== "accepted" && input.status !== "disputed") {
    issues.push({ field: "status", expected: "accepted or disputed" })
  }
  // A dispute without a reason leaves the author of the requirement without a way to
  // improve it — the reason is what the dispute carries (SRQ-REQ-068).
  if (input.status === "disputed" && !isFilledString(input.reason)) {
    issues.push({ field: "reason", expected: "a non-empty string for a disputed requirement" })
  }
  if (input.reason !== undefined && typeof input.reason !== "string") {
    issues.push({ field: "reason", expected: "a string" })
  }
  if (!isTimestamp(input.reviewedAt)) {
    issues.push({ field: "reviewedAt", expected: "an ISO 8601 timestamp" })
  }
  const reviewer = isFilledString(input.reviewer) ? input.reviewer : undefined
  if (!reviewer) issues.push({ field: "reviewer", expected: "a non-empty string" })
  if (!isFilledString(input.srqHash)) {
    issues.push({ field: "srqHash", expected: "a non-empty string" })
  }
  if (
    !system ||
    !srq ||
    !reviewer ||
    (input.status !== "accepted" && input.status !== "disputed") ||
    !isTimestamp(input.reviewedAt) ||
    !isFilledString(input.srqHash)
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "human-requirement-review",
    id: String(input.id),
    system,
    srq,
    status: input.status,
    reason: typeof input.reason === "string" ? input.reason : undefined,
    reviewedAt: input.reviewedAt,
    reviewer,
    srqHash: String(input.srqHash),
  }
}

/** Check the shape of a human alignment review. */
export function checkHumanAlignmentReviewShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsHumanAlignmentReviewRecord | undefined {
  const system = isFilledString(input.system) ? input.system : undefined
  if (!system) issues.push({ field: "system", expected: "a non-empty string" })
  const srq = isFilledString(input.srq) ? input.srq : undefined
  if (!srq) issues.push({ field: "srq", expected: "a non-empty string" })
  if (input.status !== "fulfilled" && input.status !== "violated") {
    issues.push({ field: "status", expected: "fulfilled or violated" })
  }
  if (!isTimestamp(input.reviewedAt)) {
    issues.push({ field: "reviewedAt", expected: "an ISO 8601 timestamp" })
  }
  const reviewer = isFilledString(input.reviewer) ? input.reviewer : undefined
  if (!reviewer) issues.push({ field: "reviewer", expected: "a non-empty string" })
  if (input.note !== undefined && typeof input.note !== "string") {
    issues.push({ field: "note", expected: "a string" })
  }
  const hashes = ["srqHash", "implHash", "testHash", "docHash"] as const
  for (const field of hashes) {
    if (!isFilledString(input[field])) {
      issues.push({ field, expected: "a non-empty string" })
    }
  }
  if (
    !system ||
    !srq ||
    !reviewer ||
    (input.status !== "fulfilled" && input.status !== "violated") ||
    !isTimestamp(input.reviewedAt) ||
    !hashes.every((field) => isFilledString(input[field]))
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "human-alignment-review",
    id: String(input.id),
    system,
    srq,
    status: input.status,
    reviewedAt: input.reviewedAt,
    reviewer,
    note: typeof input.note === "string" ? input.note : undefined,
    srqHash: String(input.srqHash),
    implHash: String(input.implHash),
    testHash: String(input.testHash),
    docHash: String(input.docHash),
  }
}

/**
 * Check the shape of the requirement review of an agent.
 *
 * The result is part of an audit report, so it is checked like a field of that report: a
 * verdict that is neither sound nor flawed, a confidence outside its borders or an
 * evidence without words is refused.
 */
export function checkAgenticRequirementReviewShape(
  value: unknown,
  issues: RecordsIssue[],
): RecordsAgenticRequirementReview | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field: "requirementReview", expected: "{ verdict, findings, confidence, evidence }" })
    return undefined
  }
  if (value.verdict !== "sound" && value.verdict !== "flawed") {
    issues.push({ field: "requirementReview.verdict", expected: "sound or flawed" })
  }
  if (!Array.isArray(value.findings) || value.findings.some((finding) => typeof finding !== "string")) {
    issues.push({ field: "requirementReview.findings", expected: "a list of strings" })
  }
  if (!isNumberInRange(value.confidence, 0, 100)) {
    issues.push({ field: "requirementReview.confidence", expected: "a number from 0 to 100" })
  }
  if (typeof value.evidence !== "string") {
    issues.push({ field: "requirementReview.evidence", expected: "a string" })
  }
  if (
    (value.verdict !== "sound" && value.verdict !== "flawed") ||
    !Array.isArray(value.findings) ||
    value.findings.some((finding) => typeof finding !== "string") ||
    !isNumberInRange(value.confidence, 0, 100) ||
    typeof value.evidence !== "string"
  ) {
    return undefined
  }
  return {
    verdict: value.verdict,
    findings: value.findings.map((finding) => String(finding)),
    confidence: value.confidence,
    evidence: value.evidence,
  }
}
