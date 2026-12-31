import type { WorkspaceAlignmentReport } from "../core/types.js"
import { parseRequirementReviewRequest } from "./requirement-review-request.js"
import { resolveOperatorIdentity } from "./operator-identity.js"
import {
  buildRequirementReviewRecord,
  findRequirementReviewTarget,
  writeRequirementReview,
} from "./requirement-review-writer.js"

/**
 * The endpoint of the requirement review.
 *
 * The requirement review is the second thing a human does in the Cockpit: it says
 * whether the requirement itself is good, while the alignment review says whether the
 * product fulfils it. Neither one refuses the other (SRQ-REQ-070), and the endpoint
 * answers with the report that carries both.
 */
interface RequirementReviewEndpointOptions {
  readonly workspaceRoot: string
  /**
   * The way to the records of the developer.
   *
   * The service of the records takes the review when it is configured; without it the
   * local store of the workspace is the place of the review.
   */
  readonly records?: { readonly endpoint?: string; readonly access?: string }
  /** The report of the workspace, with or without the records. */
  readonly buildReport: (withRecords: boolean) => Promise<WorkspaceAlignmentReport>
}

/** The answer of the endpoint: the status and the payload. */
interface RequirementReviewAnswer {
  readonly status: number
  readonly payload: unknown
}

/**
 * Handle the body of a requirement review.
 *
 * The body is parsed, the artefact is found, and the record goes into the service of
 * the records — or into the local outbox when the service is away. The answer names
 * what went wrong, so that the page can show it.
 */
export async function handleRequirementReview(
  body: unknown,
  options: RequirementReviewEndpointOptions,
): Promise<RequirementReviewAnswer> {
  const parsed = parseRequirementReviewRequest(body)
  if (!parsed.ok) {
    return { status: 400, payload: { ok: false, error: parsed.error } }
  }
  const request = parsed.value

  const current = await options.buildReport(true)
  const sys = current.systems.find((s) => s.id === request.systemId)
  if (!sys) {
    return { status: 404, payload: { ok: false, error: `Unknown system "${request.systemId}"` } }
  }
  const target = findRequirementReviewTarget(sys, request.targetId)
  if (!target) {
    return { status: 404, payload: { ok: false, error: `Unknown requirement "${request.targetId}"` } }
  }
  const record = buildRequirementReviewRecord({
    system: sys.id,
    target,
    status: request.status,
    ...(request.reason ? { reason: request.reason } : {}),
    reviewedAt: new Date().toISOString(),
    reviewer: resolveOperatorIdentity(),
  })
  const written = await writeRequirementReview({
    record,
    ...(options.records?.endpoint ? { endpoint: options.records.endpoint } : {}),
    ...(options.records?.access ? { access: options.records.access } : {}),
    workspaceRoot: options.workspaceRoot,
  })
  return {
    status: 200,
    payload: {
      ok: true,
      count: 1,
      queued: written.queued,
      report: await options.buildReport(true),
    },
  }
}
