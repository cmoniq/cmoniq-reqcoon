/**
 * The body of a proposal decision: the answer of the developer about a proposal.
 *
 * A decision belongs to one proposal (SRQ-REQ-075) and says whether the proposed text
 * is accepted or rejected. A rejection carries its reason (SRQ-REQ-073): a rejection
 * without a reason tells the proposer nothing.
 */

/** The decision of the developer about a proposal. */
type ProposalDecisionStatus = "accepted" | "rejected"

/** The decisions the developer may take about a proposal. */
const PROPOSAL_DECISION_STATUSES: readonly ProposalDecisionStatus[] = ["accepted", "rejected"]

/** The longest reason the Cockpit takes: a rejection says why in one line. */
const MAX_PROPOSAL_REASON_CHARS = 500

/** The body of a proposal decision request. */
interface ProposalDecisionRequest {
  /** The system the proposal belongs to. */
  readonly systemId: string
  /** The id of the proposal that is decided. */
  readonly proposalId: string
  /** What the developer decided. */
  readonly status: ProposalDecisionStatus
  /** Why the proposal was rejected. */
  readonly reason?: string
}

/** The answer of the parser: the request, or the reason why it was refused. */
type ParsedProposalDecision =
  | { readonly ok: true; readonly value: ProposalDecisionRequest }
  | { readonly ok: false; readonly error: string }

/**
 * Validate the body of a proposal decision request.
 *
 * A rejection carries its reason (SRQ-REQ-073): a rejection without a reason says
 * nothing to the proposer of the change.
 */
export function parseProposalDecisionRequest(body: unknown): ParsedProposalDecision {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "The proposal decision payload must be a JSON object." }
  }
  const record = body as Record<string, unknown>

  const systemId = record.systemId
  if (typeof systemId !== "string" || systemId.trim() === "") {
    return { ok: false, error: 'Field "systemId" must be a non-empty string.' }
  }

  const proposalId = record.proposalId
  if (typeof proposalId !== "string" || proposalId.trim() === "") {
    return { ok: false, error: 'Field "proposalId" must be a non-empty string.' }
  }

  const rawStatus = record.status
  let status: ProposalDecisionStatus
  if (
    typeof rawStatus === "string" &&
    (PROPOSAL_DECISION_STATUSES as readonly string[]).includes(rawStatus)
  ) {
    status = rawStatus as ProposalDecisionStatus
  } else {
    return {
      ok: false,
      error: `Field "status" must be one of: ${PROPOSAL_DECISION_STATUSES.join(", ")}.`,
    }
  }

  let reason: string | undefined
  if (record.reason !== undefined && record.reason !== null) {
    if (typeof record.reason !== "string") {
      return { ok: false, error: 'Field "reason" must be a string.' }
    }
    const trimmed = record.reason.trim()
    if (trimmed.length > MAX_PROPOSAL_REASON_CHARS) {
      return {
        ok: false,
        error: `Field "reason" must not exceed ${MAX_PROPOSAL_REASON_CHARS} characters.`,
      }
    }
    if (trimmed !== "") reason = trimmed
  }

  if (status === "rejected" && reason === undefined) {
    return { ok: false, error: 'A rejected proposal needs a reason in field "reason".' }
  }

  return {
    ok: true,
    value: {
      systemId: systemId.trim(),
      proposalId: proposalId.trim(),
      status,
      ...(reason ? { reason } : {}),
    },
  }
}
