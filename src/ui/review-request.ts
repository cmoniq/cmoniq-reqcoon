import {
  MAX_REVIEW_NOTE_CHARS,
  REVIEW_DECISIONS,
  type ReviewDecision,
} from "./review-rules.js"

/** The body of a review request. */
interface ReviewRequest {
  readonly systemId: string
  readonly status: ReviewDecision
  readonly srqIds?: readonly string[]
  readonly note?: string
}

/** The answer of the parser: the request, or the reason why it was refused. */
type ParsedReview =
  | { readonly ok: true; readonly value: ReviewRequest }
  | { readonly ok: false; readonly error: string }

/**
 * Validate the body of a review request.
 *
 * The status is the decision of the human: "fulfilled" or "violated". There is no
 * fallback — the deprecated `/api/attest` alias is gone.
 */
export function parseReviewRequest(body: unknown): ParsedReview {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "The review payload must be a JSON object." }
  }
  const record = body as Record<string, unknown>

  const systemId = record.systemId
  if (typeof systemId !== "string" || systemId.trim() === "") {
    return { ok: false, error: 'Field "systemId" must be a non-empty string.' }
  }

  const rawStatus = record.status
  let status: ReviewDecision
  if (typeof rawStatus === "string" && (REVIEW_DECISIONS as readonly string[]).includes(rawStatus)) {
    status = rawStatus as ReviewDecision
  } else {
    return { ok: false, error: `Field "status" must be one of: ${REVIEW_DECISIONS.join(", ")}.` }
  }

  let srqIds: string[] | undefined
  if (record.srqIds !== undefined && record.srqIds !== null) {
    if (!Array.isArray(record.srqIds) || record.srqIds.length === 0) {
      return { ok: false, error: 'Field "srqIds" must be a non-empty array of requirement ids.' }
    }
    const ids = record.srqIds as unknown[]
    if (ids.some((id) => typeof id !== "string" || id.trim() === "")) {
      return { ok: false, error: 'Field "srqIds" must contain requirement ids as strings.' }
    }
    srqIds = ids as string[]
  }

  let note: string | undefined
  if (record.note !== undefined && record.note !== null) {
    if (typeof record.note !== "string") {
      return { ok: false, error: 'Field "note" must be a string.' }
    }
    const trimmed = record.note.trim()
    if (trimmed.length > MAX_REVIEW_NOTE_CHARS) {
      return { ok: false, error: `Field "note" must not exceed ${MAX_REVIEW_NOTE_CHARS} characters.` }
    }
    if (trimmed !== "") note = trimmed
  }

  return {
    ok: true,
    value: {
      systemId: systemId.trim(),
      status,
      ...(srqIds ? { srqIds } : {}),
      ...(note ? { note } : {}),
    },
  }
}
