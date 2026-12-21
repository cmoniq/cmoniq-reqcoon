import test from "node:test"
import assert from "node:assert/strict"
import { RecordsService } from "../src/records/service.js"
import { RecordsForbiddenError, RecordsInvalidRequestError } from "../src/records/errors.js"
import { RECORDS_RECORD_KINDS } from "../src/records/model.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import {
  SAMPLE_ACCESS,
  sampleAuditReport,
  sampleHumanAlignmentReview,
  sampleHumanRequirementReview,
} from "./records-samples.js"

/**
 * The four kinds of review in the service of the records.
 *
 * Two of them are records of their own: the requirement review and the alignment review of
 * the human — only the developer writes them. The other two are the two results of an
 * audit report: the requirement review and the alignment review of the agent — only
 * reqoncile writes them, because the agent is the auditor.
 *
 * The data is invented: the samples of the other tests hold no secret.
 */

/** The clients that may write no review at all. */
const WITHOUT_REVIEW = ["agents", "cli", "recorder", "marvin"] as const

/** A service with a store of its own, so that one case does not see the records of another. */
function newService(): RecordsService {
  return new RecordsService({ store: new MemoryRecordsStore() })
}

test("the service knows the two human reviews and knows the old name no more", () => {
  assert.ok(RECORDS_RECORD_KINDS.includes("human-requirement-review"))
  assert.ok(RECORDS_RECORD_KINDS.includes("human-alignment-review"))
  assert.equal(
    RECORDS_RECORD_KINDS.join(", ").includes("human-review"),
    false,
    "the old name of the review is gone: the database of the service is still empty",
  )
})

test("only the developer writes the requirement review and the alignment review", async () => {
  for (const record of [sampleHumanRequirementReview(), sampleHumanAlignmentReview()]) {
    const service = newService()
    const written = await service.putRecord(SAMPLE_ACCESS.developer, record)
    assert.equal(written.outcome, "stored", `the developer may write a ${record.kind}`)

    for (const client of WITHOUT_REVIEW) {
      await assert.rejects(
        () => service.putRecord(SAMPLE_ACCESS[client], record),
        (error: unknown) => error instanceof RecordsForbiddenError,
        `${client} may not write a ${record.kind}`,
      )
    }
  }
})

test("only reqoncile writes the two reviews of the agent", async () => {
  const report = sampleAuditReport("aligned", { withRequirementReview: true })
  const service = newService()
  const written = await service.putRecord(SAMPLE_ACCESS.reqoncile, report)
  assert.equal(written.outcome, "stored")

  for (const client of ["developer", "agents", "cli", "recorder", "marvin"] as const) {
    await assert.rejects(
      () => service.putRecord(SAMPLE_ACCESS[client], report),
      (error: unknown) => error instanceof RecordsForbiddenError,
      `${client} may not write the reviews of the agent`,
    )
  }
})

test("the audit report holds the two reviews of the agent as separate results", async () => {
  const service = newService()
  const report = sampleAuditReport("aligned", { withRequirementReview: true })
  const written = await service.putRecord(SAMPLE_ACCESS.reqoncile, report)
  const stored = written.record

  assert.equal(stored.kind, "audit-report")
  if (stored.kind !== "audit-report") return
  // The alignment review of the agent: the result of the audit, with its own confidence
  // and its own evidence.
  assert.equal(stored.result, "aligned")
  assert.equal(stored.confidence, 90)
  assert.equal(stored.evidence, "The requirement names the database and the service does exactly that.")
  // The requirement review of the agent: the second result, with its own verdict, its own
  // confidence and its own evidence.
  assert.ok(stored.requirementReview, "the report holds the requirement review of the agent")
  assert.equal(stored.requirementReview?.verdict, "sound")
  assert.equal(stored.requirementReview?.confidence, 85)
  assert.equal(
    stored.requirementReview?.evidence,
    "The wording of the requirement and the code of the service agree.",
  )
  assert.equal(stored.requirementReview?.findings.length, 1)
})

test("an audit report without a requirement review is stored: the requirement is not audited yet", async () => {
  const service = newService()
  const report = sampleAuditReport("aligned")
  const written = await service.putRecord(SAMPLE_ACCESS.reqoncile, report)
  const stored = written.record
  assert.equal(stored.kind, "audit-report")
  if (stored.kind !== "audit-report") return
  assert.equal(stored.requirementReview, undefined)
})

test("the service refuses a requirement review without a reason for the dispute", async () => {
  const service = newService()
  const disputed = sampleHumanRequirementReview("disputed")
  const { reason: _reason, ...withoutReason } = disputed
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, withoutReason),
    (error: unknown) =>
      error instanceof RecordsInvalidRequestError &&
      error.issues.some((issue) => issue.field === "reason"),
    "a dispute without a reason is refused and the reason is named",
  )
})
