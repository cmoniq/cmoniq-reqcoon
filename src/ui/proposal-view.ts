import { proposalViews } from "../core/proposal-states.js"
import type { ProposalDecisionView, ProposalView } from "../core/proposal-states.js"
import type { WorkspaceAlignmentReport } from "../core/types.js"
import { offlineStore } from "../records/offline-cache.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { RecordsProposalDecisionRecord } from "../records/proposal-model.js"
import { collectUniqueAcross, RECORDS_COLLECTION } from "../store/offline/outbox.js"
import { findRequirementReviewTarget } from "./requirement-review-writer.js"

/**
 * The proposals of the workspace, as the Cockpit shows them.
 *
 * A proposal stands next to the requirement it changes, so the view needs two things:
 * the records of the service (the proposals and their decisions) and the text of the
 * workspace today (the hash that decides whether the facts of a proposal still hold).
 * The decisions that wait in the local outbox belong to the proposals too: a decision
 * that the service has not seen yet and a decision that was parked as a conflict are
 * both shown (SRQ-REQ-078, SRQ-REQ-079).
 */

/** The proposals of every system of the workspace, keyed by the system. */
export type ProposalViewsBySystem = Readonly<Record<string, readonly ProposalView[]>>

/**
 * The proposals of every system of the workspace.
 *
 * The hash of a target is asked of the report: only the report knows the text of the
 * workspace today, and the staleness of a proposal is the comparison of its facts with
 * that hash (SRQ-REQ-074).
 */
export function proposalViewsOfWorkspace(
  report: WorkspaceAlignmentReport,
  records: WorkspaceRecords | undefined,
  workspaceRoot: string,
): ProposalViewsBySystem {
  const queued = queuedDecisions(workspaceRoot)
  const views: Record<string, readonly ProposalView[]> = {}
  for (const sys of report.systems) {
    const currentHashOf = (target: string) => findRequirementReviewTarget(sys, target)?.hash
    views[sys.id] = withQueuedDecisions(proposalViews(records, sys.id, currentHashOf), queued)
  }
  return views
}

/**
 * The decisions that wait in the local outbox, keyed by the proposal they belong to.
 *
 * A pending decision waits for the service; a parked decision waits for the developer,
 * who has to say what happens to it (SRQ-REQ-079).
 */
function queuedDecisions(workspaceRoot: string): Map<string, ProposalDecisionView> {
  const store = offlineStore({ workspaceRoot })
  const decisions = new Map<string, ProposalDecisionView>()
  for (const { entry } of collectUniqueAcross(store.listOutboxes(), RECORDS_COLLECTION)) {
    if (entry.state !== "pending" && entry.state !== "parked") continue
    const record = entry.latest as RecordsProposalDecisionRecord | undefined
    if (!record || record.kind !== "proposal-decision") continue
    decisions.set(record.proposalId, {
      status: record.status,
      ...(record.reason ? { reason: record.reason } : {}),
      decidedAt: record.decidedAt,
      decider: record.decider,
      place: entry.state === "parked" ? "parked" : "outbox",
      ...(entry.state === "parked"
        ? { parkedReason: entry.reason ?? "the service refused the decision" }
        : {}),
    })
  }
  return decisions
}

/** Put the decisions that wait in the outbox onto the proposals they belong to. */
function withQueuedDecisions(
  views: readonly ProposalView[],
  queued: Map<string, ProposalDecisionView>,
): readonly ProposalView[] {
  if (queued.size === 0) return views
  return views.map((view) => {
    const decision = queued.get(view.id)
    if (!decision) return view
    return { ...view, state: decision.status, decision }
  })
}
