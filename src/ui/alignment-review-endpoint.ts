import type { EvaluatedSrqNode, WorkspaceAlignmentReport } from "../core/types.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../records/model.js"
import type { RecordsHumanAlignmentReviewRecord } from "../records/review-model.js"
import { writeRecordsRecord } from "../records/records-connection.js"
import { assertSwitchWindowClosed, switchWindowPath } from "../records/switch-window.js"
import { findReviewableRequirements } from "./review-rules.js"
import { parseReviewRequest } from "./review-request.js"
import { resolveOperatorIdentity } from "./operator-identity.js"

/**
 * The endpoint of the human alignment review (`POST /api/review`).
 *
 * The alignment review is recorded in the service of the records — or in the local store
 * of the workspace when no service is configured — never into a repository file.
 */
export interface AlignmentReviewEndpointOptions {
  readonly workspaceRoot: string
  readonly accessDirectory: string
  readonly records?: { readonly endpoint?: string; readonly access?: string }
  readonly buildReport: (withRecords: boolean) => Promise<WorkspaceAlignmentReport>
}

export interface AlignmentReviewAnswer {
  readonly status: number
  readonly payload: unknown
}

/**
 * Handle the body of a human alignment review.
 *
 * Parses the payload, resolves the target SRQ(s), writes one record per target through
 * the records boundary, and returns the refreshed workspace report.
 */
export async function handleAlignmentReview(
  body: unknown,
  options: AlignmentReviewEndpointOptions,
): Promise<AlignmentReviewAnswer> {
  const parsed = parseReviewRequest(body)
  if (!parsed.ok) {
    return { status: 400, payload: { ok: false, error: parsed.error } }
  }
  const request = parsed.value

  const current = await options.buildReport(true)
  const sys = current.systems.find((s) => s.id === request.systemId)
  if (!sys) {
    return { status: 404, payload: { ok: false, error: `Unknown system "${request.systemId}"` } }
  }

  const byId = new Map(sys.srqs.map((s) => [s.id, s]))
  let targets: readonly EvaluatedSrqNode[]
  if (request.srqIds) {
    const unknown = request.srqIds.filter((id) => !byId.has(id))
    if (unknown.length > 0) {
      return {
        status: 400,
        payload: {
          ok: false,
          error: `Unknown requirement ids: ${unknown.join(", ")}`,
          unknownSrqIds: unknown,
        },
      }
    }
    // The decision of the developer is recorded as it is: the evidence against it
    // stays visible next to the review, it never refuses the review.
    targets = request.srqIds.map((id) => byId.get(id)!)
  } else {
    // Without an explicit selection a fulfilment covers every requirement the
    // evidence does not speak against; a violation may be recorded for any
    // requirement.
    targets = request.status === "fulfilled" ? findReviewableRequirements(sys.srqs, sys.findings) : sys.srqs
  }

  const now = new Date().toISOString()
  const records: RecordsHumanAlignmentReviewRecord[] = targets.map((s) => {
    const content = {
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "human-alignment-review" as const,
      system: sys.id,
      srq: s.id,
      status: request.status,
      reviewedAt: now,
      reviewer: resolveOperatorIdentity(),
      ...(request.note ? { note: request.note } : {}),
      srqHash: s.srqHash,
      implHash: s.implHash,
      testHash: s.testHash,
      docHash: s.docHash,
    }
    return { id: expectedRecordId(content), ...content }
  })

  let queued = 0
  for (const record of records) {
    assertSwitchWindowClosed(switchWindowPath())
    // The review goes into the service of the records when one is configured, and
    // into the local store of the workspace when none is.
    const result = await writeRecordsRecord("developer", record, {
      ...options.records,
      directory: options.accessDirectory,
      workspaceRoot: options.workspaceRoot,
    })
    if (result.outcome === "queued") queued++
  }

  return {
    status: 200,
    payload: {
      ok: true,
      count: records.length,
      queued,
      report: await options.buildReport(true),
    },
  }
}
