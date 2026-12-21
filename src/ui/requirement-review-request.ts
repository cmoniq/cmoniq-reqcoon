/**
 * The body of a requirement review: the decision of the human about the requirement itself.
 *
 * The requirement review is a decision of its own: the human accepts a requirement or
 * disputes it with a reason (SRQ-REQ-067, SRQ-REQ-068). It says nothing about the
 * fulfilment of the requirement — that is the alignment review.
 */

/** The decision of the human about a requirement. */
export type RequirementReviewDecision = "accepted" | "disputed"

/** The decisions the human may take about a requirement. */
const REQUIREMENT_REVIEW_DECISIONS: readonly RequirementReviewDecision[] = [
  "accepted",
  "disputed",
]

/** The longest reason the Cockpit takes: a dispute says why in one line. */
const MAX_REQUIREMENT_REASON_CHARS = 500

/** The body of a requirement review request. */
interface RequirementReviewRequest {
  readonly systemId: string
  readonly status: RequirementReviewDecision
  /** The id of the reviewed artefact: a product requirement, an epic, a use case or a requirement. */
  readonly targetId: string
  /** Why the requirement was disputed — a dispute without a reason tells the author nothing. */
  readonly reason?: string
}

/** The answer of the parser: the request, or the reason why it was refused. */
type ParsedRequirementReview =
  | { readonly ok: true; readonly value: RequirementReviewRequest }
  | { readonly ok: false; readonly error: string }

/**
 * Validate the body of a requirement review request.
 *
 * A dispute carries its reason (SRQ-REQ-068): a dispute without a reason says nothing
 * to the author of the requirement.
 */
export function parseRequirementReviewRequest(body: unknown): ParsedRequirementReview {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "The requirement review payload must be a JSON object." }
  }
  const record = body as Record<string, unknown>

  const systemId = record.systemId
  if (typeof systemId !== "string" || systemId.trim() === "") {
    return { ok: false, error: 'Field "systemId" must be a non-empty string.' }
  }

  const rawStatus = record.status
  let status: RequirementReviewDecision
  if (
    typeof rawStatus === "string" &&
    (REQUIREMENT_REVIEW_DECISIONS as readonly string[]).includes(rawStatus)
  ) {
    status = rawStatus as RequirementReviewDecision
  } else {
    return {
      ok: false,
      error: `Field "status" must be one of: ${REQUIREMENT_REVIEW_DECISIONS.join(", ")}.`,
    }
  }

  const targetId = record.targetId
  if (typeof targetId !== "string" || targetId.trim() === "") {
    return { ok: false, error: 'Field "targetId" must be a non-empty string.' }
  }

  let reason: string | undefined
  if (record.reason !== undefined && record.reason !== null) {
    if (typeof record.reason !== "string") {
      return { ok: false, error: 'Field "reason" must be a string.' }
    }
    const trimmed = record.reason.trim()
    if (trimmed.length > MAX_REQUIREMENT_REASON_CHARS) {
      return {
        ok: false,
        error: `Field "reason" must not exceed ${MAX_REQUIREMENT_REASON_CHARS} characters.`,
      }
    }
    if (trimmed !== "") reason = trimmed
  }

  if (status === "disputed" && reason === undefined) {
    return { ok: false, error: 'A disputed requirement needs a reason in field "reason".' }
  }

  return {
    ok: true,
    value: {
      systemId: systemId.trim(),
      status,
      targetId: targetId.trim(),
      ...(reason ? { reason } : {}),
    },
  }
}
