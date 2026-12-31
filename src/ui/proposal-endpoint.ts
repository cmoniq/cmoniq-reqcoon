import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../records/model.js"
import type { RecordsProposalDecisionRecord } from "../records/proposal-model.js"
import { writeRecordsRecord } from "../records/records-connection.js"
import type { WorkspaceAlignmentReport } from "../core/types.js"
import type { ProposalViewsBySystem } from "./proposal-view.js"
import { parseProposalDecisionRequest } from "./proposal-request.js"
import { resolveOperatorIdentity } from "./operator-identity.js"

/**
 * The endpoint of the decision about a proposal.
 *
 * The developer decides: the page sends the decision and the service of the records keeps
 * it. Two rules are checked here, because only the Cockpit knows the text of the
 * workspace today: a proposal whose facts do not hold any more is stale and cannot be
 * accepted (SRQ-REQ-074), and a proposal that was decided already cannot be decided
 * again (SRQ-REQ-075).
 *
 * Without the service the decision waits in the local outbox and reaches the service when
 * the service returns (SRQ-REQ-078).
 */

/** What the Cockpit knows about the workspace: the report and the proposals. */
interface CockpitState {
  /** The report of the workspace. */
  readonly report: WorkspaceAlignmentReport
  /** The proposals of every system, with their state. */
  readonly proposals: ProposalViewsBySystem
}

/** The settings of the endpoint. */
interface ProposalDecisionEndpointOptions {
  readonly workspaceRoot: string
  /**
   * The way to the records of the developer.
   *
   * The service of the records takes the decision when it is configured; without it the
   * local store of the workspace is the place of the decision.
   */
  readonly records?: { readonly endpoint?: string; readonly access?: string }
  /** The state of the workspace, with the records of the service. */
  readonly buildState: (withRecords: boolean) => Promise<CockpitState>
}

/** The answer of the endpoint: the status and the payload. */
interface ProposalDecisionAnswer {
  readonly status: number
  readonly payload: unknown
}

/**
 * Handle the body of a decision about a proposal.
 *
 * The proposal is looked up in the proposals of the workspace, the two rules are checked,
 * and the decision goes into the service of the records — or into the local outbox when
 * the service is away. The answer carries the report and the proposals again, so that the
 * page shows what the decision did.
 */
export async function handleProposalDecision(
  body: unknown,
  options: ProposalDecisionEndpointOptions,
): Promise<ProposalDecisionAnswer> {
  const parsed = parseProposalDecisionRequest(body)
  if (!parsed.ok) {
    return { status: 400, payload: { ok: false, error: parsed.error } }
  }
  const request = parsed.value

  const before = await options.buildState(true)
  const proposal = (before.proposals[request.systemId] ?? []).find(
    (view) => view.id === request.proposalId,
  )
  if (!proposal) {
    return {
      status: 404,
      payload: { ok: false, error: `Unknown proposal "${request.proposalId}"` },
    }
  }
  // One decision per proposal: the id of a decision is the proposal, so a second
  // decision would be a change of a record that never changes (SRQ-REQ-075).
  if (proposal.decision) {
    return {
      status: 409,
      payload: { ok: false, error: "The proposal was already decided." },
    }
  }
  // A stale proposal cannot be accepted: the text it was made on is not the text of
  // today (SRQ-REQ-074). It may still be rejected — a rejection changes nothing, and it
  // is the only way to close a proposal that no longer fits (the wording of SRQ-REQ-079,
  // approved on 2026-12-04).
  if (proposal.stale && request.status === "accepted") {
    return {
      status: 409,
      payload: {
        ok: false,
        error: `The facts of ${proposal.target} have changed since the proposal was made — the proposal is stale and cannot be accepted.`,
      },
    }
  }

  const record = buildProposalDecisionRecord({
    system: proposal.system,
    proposalId: proposal.id,
    target: proposal.target,
    status: request.status,
    ...(request.reason ? { reason: request.reason } : {}),
    facts: proposal.facts,
    decidedAt: new Date().toISOString(),
    decider: resolveOperatorIdentity(),
  })
  const queued = await writeProposalDecision({
    record,
    ...(options.records?.endpoint ? { endpoint: options.records.endpoint } : {}),
    ...(options.records?.access ? { access: options.records.access } : {}),
    workspaceRoot: options.workspaceRoot,
  })
  const after = await options.buildState(true)
  return {
    status: 200,
    payload: {
      ok: true,
      count: 1,
      queued,
      report: after.report,
      proposals: after.proposals,
    },
  }
}

/**
 * Build the record of a decision about a proposal.
 *
 * The facts travel with the decision: they are the facts the developer decided about, and
 * the service compares them with the facts of the proposal (SRQ-REQ-079).
 */
function buildProposalDecisionRecord(options: {
  readonly system: string
  readonly proposalId: string
  readonly target: string
  readonly status: "accepted" | "rejected"
  readonly reason?: string
  readonly facts: string
  readonly decidedAt: string
  readonly decider: string
}): RecordsProposalDecisionRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "proposal-decision" as const,
    system: options.system,
    proposalId: options.proposalId,
    target: options.target,
    status: options.status,
    ...(options.reason ? { reason: options.reason } : {}),
    facts: options.facts,
    decidedAt: options.decidedAt,
    decider: options.decider,
  }
  return { id: expectedRecordId(content), ...content }
}

/**
 * Write the decision into the records of the workspace.
 *
 * The service of the records takes the decision when it is configured; without it the
 * local store of the workspace is the place of the decision, and a service that is away
 * takes it into the local outbox until it is back (SRQ-REQ-078).
 */
async function writeProposalDecision(options: {
  readonly record: RecordsProposalDecisionRecord
  readonly endpoint?: string
  readonly access?: string
  readonly workspaceRoot: string
}): Promise<number> {
  const result = await writeRecordsRecord("developer", options.record, {
    ...(options.endpoint ? { endpoint: options.endpoint } : {}),
    ...(options.access ? { access: options.access } : {}),
    workspaceRoot: options.workspaceRoot,
  })
  return result.outcome === "queued" ? 1 : 0
}
