import type {
  RecordsProposalDecisionRecord,
  RecordsProposalRecord,
  RecordsProposalTargetKind,
} from "../records/proposal-model.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"

/**
 * The state of the proposals of a system, as the Cockpit shows them.
 *
 * A proposal is open while nobody decided about it, stale when the facts it was made on
 * do not hold any more, and decided when the developer decided. The staleness is never a
 * stored state: it is the comparison of the facts of the proposal with the hash of the
 * text of the target today (SRQ-REQ-074).
 */

/** What the Cockpit shows about a proposal. */
export type ProposalState = "open" | "stale" | "accepted" | "rejected"

/** Where a decision waits: at the service, in the outbox, or parked as a conflict. */
export type ProposalDecisionPlace = "service" | "outbox" | "parked"

/** The decision of the developer about a proposal, as the Cockpit shows it. */
export interface ProposalDecisionView {
  /** What the developer decided. */
  readonly status: "accepted" | "rejected"
  /** Why the proposal was rejected. */
  readonly reason?: string
  /** When. */
  readonly decidedAt: string
  /** Who decided. */
  readonly decider: string
  /** Where the decision waits. */
  readonly place: ProposalDecisionPlace
  /** Why the decision waits as a conflict. */
  readonly parkedReason?: string
}

/** A proposal of new requirement text, as the Cockpit shows it. */
export interface ProposalView {
  /** The id of the proposal. */
  readonly id: string
  /** The system the artefact belongs to. */
  readonly system: string
  /** The artefact the proposal changes. */
  readonly target: string
  /** The kind of the artefact the proposal changes. */
  readonly targetKind: RecordsProposalTargetKind
  /** The exact new text. */
  readonly newText: string
  /** The hash of the text the proposal was made on. */
  readonly facts: string
  /** The hash the new text will have when the change lands. */
  readonly newHash: string
  /** Who proposed it. */
  readonly proposer: string
  /** Why it was proposed. */
  readonly reason: string
  /** When it was proposed. */
  readonly proposedAt: string
  /** The state of the proposal. */
  readonly state: ProposalState
  /** True when the facts of the proposal do not hold any more. */
  readonly stale: boolean
  /** The decision of the developer, when there is one. */
  readonly decision?: ProposalDecisionView
}

/**
 * The proposals of a system, with their state.
 *
 * The hash of the target is asked for, because only the caller knows the text of the
 * workspace today: the staleness of a proposal is the comparison of its facts with that
 * hash, and it is never stored.
 */
export function proposalViews(
  records: WorkspaceRecords | undefined,
  system: string,
  currentHashOf: (target: string) => string | undefined,
): ProposalView[] {
  if (!records?.available) return []
  const decisions = new Map<string, RecordsProposalDecisionRecord>()
  for (const decision of records.proposalDecisions) {
    if (decision.system !== system) continue
    decisions.set(decision.proposalId, decision)
  }
  const views: ProposalView[] = []
  for (const proposal of records.proposals) {
    if (proposal.system !== system) continue
    const decision = decisions.get(proposal.id)
    const current = currentHashOf(proposal.target)
    // A target that is not there any more has other facts than the proposal was made
    // on: the proposal cannot be accepted any more either.
    const stale = current === undefined || current !== proposal.facts
    views.push({
      ...proposalFields(proposal),
      state: decision ? decision.status : stale ? "stale" : "open",
      stale,
      ...(decision ? { decision: decisionFields(decision) } : {}),
    })
  }
  return views
}

/** The fields of a proposal that the Cockpit shows. */
function proposalFields(proposal: RecordsProposalRecord): Omit<ProposalView, "state" | "stale" | "decision"> {
  return {
    id: proposal.id,
    system: proposal.system,
    target: proposal.target,
    targetKind: proposal.targetKind,
    newText: proposal.newText,
    facts: proposal.facts,
    newHash: proposal.newHash,
    proposer: proposal.proposer,
    reason: proposal.reason,
    proposedAt: proposal.proposedAt,
  }
}

/** The fields of a decision that the Cockpit shows. */
function decisionFields(decision: RecordsProposalDecisionRecord): ProposalDecisionView {
  return {
    status: decision.status,
    ...(decision.reason ? { reason: decision.reason } : {}),
    decidedAt: decision.decidedAt,
    decider: decision.decider,
    place: "service",
  }
}
