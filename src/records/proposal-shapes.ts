import type { RecordsIssue } from "./errors.js"
import {
  RECORDS_PROPOSAL_TARGET_KINDS,
  type RecordsProposalDecisionRecord,
  type RecordsProposalRecord,
  type RecordsProposalTargetKind,
} from "./proposal-model.js"
import { isFilledString, isTimestamp } from "./shape-helpers.js"

/**
 * The shape of the proposals and of the decisions.
 *
 * Both kinds are checked here, because both are about one thing: the text of a
 * requirement and what the developer decided about it. Every wrong field is named, so
 * that the sender can correct its own proposal.
 */

/** Check the shape of a proposal. */
export function checkProposalShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsProposalRecord | undefined {
  const system = isFilledString(input.system) ? input.system : undefined
  if (!system) issues.push({ field: "system", expected: "a non-empty string" })
  const target = isFilledString(input.target) ? input.target : undefined
  if (!target) issues.push({ field: "target", expected: "a non-empty string" })
  const targetKind = isFilledString(input.targetKind)
    ? (input.targetKind as RecordsProposalTargetKind)
    : undefined
  if (!targetKind || !RECORDS_PROPOSAL_TARGET_KINDS.includes(targetKind)) {
    issues.push({ field: "targetKind", expected: `one of ${RECORDS_PROPOSAL_TARGET_KINDS.join(", ")}` })
  }
  const newText = typeof input.newText === "string" ? input.newText : undefined
  if (!newText) issues.push({ field: "newText", expected: "the new text of the requirement" })
  const facts = isFilledString(input.facts) ? input.facts : undefined
  if (!facts) issues.push({ field: "facts", expected: "the hash of the text the proposal was made on" })
  const newHash = isFilledString(input.newHash) ? input.newHash : undefined
  if (!newHash) issues.push({ field: "newHash", expected: "the hash the new text will have" })
  const proposer = isFilledString(input.proposer) ? input.proposer : undefined
  if (!proposer) issues.push({ field: "proposer", expected: "a non-empty string" })
  const reason = isFilledString(input.reason) ? input.reason : undefined
  if (!reason) issues.push({ field: "reason", expected: "a non-empty string" })
  if (!isTimestamp(input.proposedAt)) {
    issues.push({ field: "proposedAt", expected: "an ISO 8601 timestamp" })
  }
  if (
    !system ||
    !target ||
    !targetKind ||
    !RECORDS_PROPOSAL_TARGET_KINDS.includes(targetKind) ||
    !newText ||
    !facts ||
    !newHash ||
    !proposer ||
    !reason ||
    !isTimestamp(input.proposedAt)
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "proposal",
    id: String(input.id),
    system,
    target,
    targetKind,
    newText,
    facts,
    newHash,
    proposer,
    reason,
    proposedAt: input.proposedAt,
  }
}

/** Check the shape of a decision about a proposal. */
export function checkProposalDecisionShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsProposalDecisionRecord | undefined {
  const system = isFilledString(input.system) ? input.system : undefined
  if (!system) issues.push({ field: "system", expected: "a non-empty string" })
  const proposalId = isFilledString(input.proposalId) ? input.proposalId : undefined
  if (!proposalId) issues.push({ field: "proposalId", expected: "a non-empty string" })
  const target = isFilledString(input.target) ? input.target : undefined
  if (!target) issues.push({ field: "target", expected: "a non-empty string" })
  if (input.status !== "accepted" && input.status !== "rejected") {
    issues.push({ field: "status", expected: "accepted or rejected" })
  }
  // A rejection without a reason leaves the author of the proposal without a way to
  // improve it — the reason is what the rejection carries (SRQ-REQ-073).
  if (input.status === "rejected" && !isFilledString(input.reason)) {
    issues.push({ field: "reason", expected: "a non-empty string for a rejected proposal" })
  }
  if (input.reason !== undefined && typeof input.reason !== "string") {
    issues.push({ field: "reason", expected: "a string" })
  }
  const facts = isFilledString(input.facts) ? input.facts : undefined
  if (!facts) issues.push({ field: "facts", expected: "the hash of the text the decision was made against" })
  if (!isTimestamp(input.decidedAt)) {
    issues.push({ field: "decidedAt", expected: "an ISO 8601 timestamp" })
  }
  const decider = isFilledString(input.decider) ? input.decider : undefined
  if (!decider) issues.push({ field: "decider", expected: "a non-empty string" })
  if (
    !system ||
    !proposalId ||
    !target ||
    (input.status !== "accepted" && input.status !== "rejected") ||
    !facts ||
    !isTimestamp(input.decidedAt) ||
    !decider
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "proposal-decision",
    id: String(input.id),
    system,
    proposalId,
    target,
    status: input.status,
    reason: typeof input.reason === "string" ? input.reason : undefined,
    facts,
    decidedAt: input.decidedAt,
    decider,
  }
}
