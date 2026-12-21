import { RECORDS_SCHEMA_VERSION, expectedRecordId } from "./model.js"
import { RecordsConflictError } from "./errors.js"
import type { RecordsHumanRequirementReviewRecord } from "./review-model.js"
import type {
  RecordsProposalDecisionRecord,
  RecordsProposalRecord,
} from "./proposal-model.js"

/**
 * The rules of the service about the decisions of the developer.
 *
 * A decision belongs to one proposal, and the proposal must be there: the service does
 * not take the word of a client about a proposal it never saw. The facts of the decision
 * must be the facts of the proposal — when they differ, the text the developer decided
 * about is not the text the proposal was made on, and the proposed change no longer
 * fits, so the decision is refused (SRQ-REQ-079).
 *
 * The second rule — one decision per proposal — is not here: it is the id of the record.
 * The id of a decision is the proposal, so a second decision carries the same id with
 * other content, and the rule of the kind refuses it (SRQ-REQ-075).
 */

/** The proposal a decision is about, as the service holds it. */
type ProposalLookup = (proposalId: string) => Promise<RecordsProposalRecord | undefined>

/**
 * Check a decision against the proposal it is about.
 *
 * The proposal is returned, because the decision of an accepted proposal needs the hash
 * of the new text, and that hash lives in the proposal.
 */
export async function checkProposalDecision(
  decision: RecordsProposalDecisionRecord,
  findProposal: ProposalLookup,
): Promise<RecordsProposalRecord> {
  const proposal = await findProposal(decision.proposalId)
  if (!proposal) {
    throw new RecordsConflictError(`the proposal ${decision.proposalId} does not exist`)
  }
  if (proposal.target !== decision.target) {
    throw new RecordsConflictError(
      `the decision is about ${decision.target}, the proposal is about ${proposal.target}`,
    )
  }
  if (proposal.facts !== decision.facts) {
    throw new RecordsConflictError(
      `the facts of the proposal ${decision.proposalId} have changed since it was made`,
    )
  }
  return proposal
}

/**
 * The review of the new text that an accepted proposal leaves behind.
 *
 * The review carries the hash of the new text, so it becomes the current review of the
 * requirement when the change lands (SRQ-REQ-077). The review of the *old* text stays
 * where it is: it was a fact about the text of that day.
 */
export function buildReviewOfAcceptedProposal(
  decision: RecordsProposalDecisionRecord,
  proposal: RecordsProposalRecord,
): RecordsHumanRequirementReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-requirement-review" as const,
    system: proposal.system,
    srq: proposal.target,
    status: "accepted" as const,
    reviewedAt: decision.decidedAt,
    reviewer: decision.decider,
    srqHash: proposal.newHash,
  }
  return { id: expectedRecordId(content), ...content }
}
