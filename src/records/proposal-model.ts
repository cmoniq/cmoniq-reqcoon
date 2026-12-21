import { canonicalJson } from "../core/elements.js"
import type { RecordsMerge, RecordsRecordBase } from "./model.js"

/**
 * The proposals of Reqcoon and the decisions of the developer about them.
 *
 * A proposal names the artefact it wants to change, the exact new text and the facts it
 * was made on — the hash of the text that was there when it was made. The facts are never
 * a state of the proposal: they are the hash of the old text, so a proposal whose target
 * has changed since it was made is stale, and a stale proposal cannot be accepted
 * (SRQ-REQ-074).
 *
 * A decision says what the developer decided about one proposal. Its id is taken over the
 * proposal alone, so a second decision about the same proposal carries the same id with
 * other content — and the service refuses it, because a decision is used once
 * (SRQ-REQ-075). Neither of the two kinds ever changes (SRQ-REQ-076).
 */

/** The kinds of artefact a proposal may change. */
export const RECORDS_PROPOSAL_TARGET_KINDS = ["PRQ", "EPI", "UC", "SRQ"] as const

/** One kind of artefact a proposal may change. */
export type RecordsProposalTargetKind = (typeof RECORDS_PROPOSAL_TARGET_KINDS)[number]

/** A proposal of new requirement text. It never changes. */
export interface RecordsProposalRecord extends RecordsRecordBase {
  readonly kind: "proposal"
  /** The system the artefact belongs to. */
  readonly system: string
  /** The artefact the proposal changes, named by its id. */
  readonly target: string
  /** The kind of the artefact the proposal changes. */
  readonly targetKind: RecordsProposalTargetKind
  /** The exact new text — the whole text, not a description of it. */
  readonly newText: string
  /** The hash of the text the proposal was made on — the facts it rests on. */
  readonly facts: string
  /** The hash the new text will have when the change lands. */
  readonly newHash: string
  /** Who proposed it. */
  readonly proposer: string
  /** Why it was proposed. */
  readonly reason: string
  /** When it was proposed. */
  readonly proposedAt: string
}

/** The decision of the developer about one proposal. It never changes. */
export interface RecordsProposalDecisionRecord extends RecordsRecordBase {
  readonly kind: "proposal-decision"
  /** The system the artefact belongs to. */
  readonly system: string
  /** The proposal the decision is about. */
  readonly proposalId: string
  /** The artefact the decision is about — the target of the proposal. */
  readonly target: string
  /** What the developer decided. */
  readonly status: "accepted" | "rejected"
  /** Why the proposal was rejected — a rejection without a reason tells the author nothing (SRQ-REQ-073). */
  readonly reason?: string
  /** The hash of the text the decision was made against — the facts the decider saw. */
  readonly facts: string
  /** When. */
  readonly decidedAt: string
  /** Who decided. */
  readonly decider: string
}

/** A proposal without its id — the content the id is taken over. */
type RecordsProposalContent = Omit<RecordsProposalRecord, "id">

/** A decision without its id — the content the id is taken over. */
type RecordsProposalDecisionContent = Omit<RecordsProposalDecisionRecord, "id">

/**
 * The content the id of a proposal is taken over.
 *
 * The moment of the proposal is not part of it: the same proposal made twice is one
 * proposal, so that a repeated delivery changes nothing instead of making a second one.
 */
export function proposalIdentityContent(record: RecordsProposalContent): unknown {
  return {
    system: record.system,
    target: record.target,
    targetKind: record.targetKind,
    newText: record.newText,
    facts: record.facts,
    newHash: record.newHash,
    proposer: record.proposer,
    reason: record.reason,
  }
}

/**
 * The content the id of a decision is taken over: the proposal alone.
 *
 * The id of a decision is therefore the same for every decision about one proposal, and
 * a second decision cannot be a second record — it is the same record with other content.
 */
export function decisionIdentityContent(record: RecordsProposalDecisionContent): unknown {
  return { system: record.system, proposalId: record.proposalId }
}

/**
 * The whole content of a decision, without its id.
 *
 * The rule of the kind compares this and not only the identity: two decisions about one
 * proposal have the same id, so the identity alone cannot tell them apart.
 */
function decisionContent(record: RecordsProposalDecisionRecord): unknown {
  const { id: _id, ...rest } = record
  return rest
}

/**
 * What a second decision about one proposal means.
 *
 * The same content is the same decision delivered twice and changes nothing. Other
 * content under the same id is a second decision about one proposal, and that is
 * refused (SRQ-REQ-075).
 */
export function mergeProposalDecision(
  stored: RecordsProposalDecisionRecord,
  incoming: RecordsProposalDecisionRecord,
): RecordsMerge {
  if (canonicalJson(decisionContent(stored)) === canonicalJson(decisionContent(incoming))) {
    return { outcome: "unchanged", record: stored }
  }
  return {
    outcome: "conflict",
    reason: `the proposal ${incoming.proposalId} was already decided`,
  }
}
