import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RecordsClient } from "../src/records/client.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { RecordsService } from "../src/records/service.js"
import {
  importHumanReviews,
  planReviewImport,
  readOldHumanReviews,
  type OldHumanReview,
} from "../src/records/review-import.js"
import { makeRecordsToken, recordsAccessRegistry } from "../src/records/access-config.js"
import type { RecordsHumanAlignmentReviewRecord } from "../src/records/review-model.js"
import type { RecordsRecord } from "../src/records/model.js"
import { emptyRecords, recordsWithAlignmentReviews, unavailableRecords } from "./records-helper.js"
import { MemoryRecordsStore } from "./records-memory-store.js"

/**
 * The import of the old human reviews.
 *
 * The old reviews lived in files; the service of the records holds them now. The import
 * compares them first, writes only what the service does not hold, keeps the date, the
 * hashes and the reviewer of every review, and stops at a conflict.
 * Proves TST-REQ-043, TST-REQ-064 — the system requirements whose proof this suite carries.
 */

/** One old review, as it was written into a file. */
function oldReview(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    srq: "SRQ-ALP-001",
    status: "fulfilled",
    reviewedAt: "2026-11-20T09:00:00.000Z",
    reviewer: "operator",
    note: "Read the code and the test — the requirement is there.",
    srqHash: "srq-hash",
    implHash: "impl-hash",
    testHash: "test-hash",
    docHash: "doc-hash",
    ...overrides,
  }
}

/** The old review file of a system. */
function oldReviewFile(reviews: Record<string, unknown>): string {
  return JSON.stringify({ schemaVersion: 1, system: "alpha", reviews }, null, 2)
}

/** A directory with the old reviews of a system. */
function oldReviewDirectory(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-import-"))
  writeFileSync(join(dir, "alpha.json"), oldReviewFile({ "SRQ-ALP-001": oldReview() }))
  return dir
}

/** The service of the records, in the process, with its store in the memory. */
async function startService(): Promise<{
  url: string
  access: string
  reviews: () => Promise<RecordsHumanAlignmentReviewRecord[]>
  all: () => Promise<RecordsRecord[]>
  close: () => Promise<void>
}> {
  const token = makeRecordsToken()
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const http = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry([{ clientId: "developer", token }]),
  })
  const client = new RecordsClient({ endpoint: http.url, access: token })
  return {
    url: http.url,
    access: token,
    reviews: async () => {
      const page = await client.listRecords({ kind: "human-alignment-review" })
      return page.records as RecordsHumanAlignmentReviewRecord[]
    },
    all: async () => {
      const page = await client.listRecords()
      return [...page.records]
    },
    close: async () => {
      await http.close()
    },
  }
}

/** The requirement of a review, as a string. */
function srqOf(review: OldHumanReview): string {
  return review.srq
}

test("the import reads the old reviews and leaves the old attestations and audits alone (WF-REQ-09)", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-import-mixed-"))
  try {
    writeFileSync(join(dir, "alpha.json"), oldReviewFile({ "SRQ-ALP-001": oldReview() }))
    // The old attestation of the same requirement: it is not a review.
    writeFileSync(
      join(dir, "attestations.json"),
      JSON.stringify({
        schemaVersion: 1,
        system: "alpha",
        attestations: {
          "SRQ-ALP-001": {
            srq: "SRQ-ALP-001",
            verdict: "aligned",
            attestedAt: "2026-11-20T09:00:00.000Z",
            auditor: "operator",
          },
        },
      }),
    )
    // The old audit of `reqoncile`: it belongs to the service of the audits.
    writeFileSync(
      join(dir, "audit.json"),
      JSON.stringify({
        audits: [{ srq: "SRQ-ALP-002", verdict: "aligned", auditedAt: "2026-11-20T09:00:00.000Z" }],
      }),
    )

    const reviews = readOldHumanReviews([dir])
    assert.equal(reviews.length, 1)
    assert.equal(srqOf(reviews[0]), "SRQ-ALP-001")
    assert.equal(reviews[0].status, "fulfilled")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a review keeps its date, its hashes and its reviewer", async () => {
  const dir = oldReviewDirectory()
  const service = await startService()
  try {
    const reviews = readOldHumanReviews([dir])
    const plan = planReviewImport(reviews, emptyRecords())
    assert.equal(plan.newCount, 1)
    assert.equal(plan.conflictCount, 0)

    const result = await importHumanReviews(plan, { endpoint: service.url, access: service.access })
    assert.equal(result.imported.length, 1)
    assert.equal(result.stoppedAt, undefined)

    const stored = await service.reviews()
    assert.equal(stored.length, 1)
    assert.equal(stored[0].reviewedAt, "2026-11-20T09:00:00.000Z")
    assert.equal(stored[0].reviewer, "operator")
    assert.equal(stored[0].note, "Read the code and the test — the requirement is there.")
    assert.equal(stored[0].srqHash, "srq-hash")
    assert.equal(stored[0].implHash, "impl-hash")
    assert.equal(stored[0].testHash, "test-hash")
    assert.equal(stored[0].docHash, "doc-hash")
  } finally {
    await service.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("every old review is imported as an alignment review", async () => {
  const dir = oldReviewDirectory()
  const service = await startService()
  try {
    const reviews = readOldHumanReviews([dir])
    const plan = planReviewImport(reviews, emptyRecords())
    const result = await importHumanReviews(plan, { endpoint: service.url, access: service.access })
    assert.equal(result.imported.length, 1)

    // The service holds one review, and it is an alignment review: the old name is gone.
    const all = await service.all()
    assert.equal(all.length, 1)
    assert.equal(all[0].kind, "human-alignment-review")
    const stored = await service.reviews()
    assert.equal(stored.length, 1)
    assert.equal(stored[0].srq, "SRQ-ALP-001")
  } finally {
    await service.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the import may be repeated: the second run stores nothing", async () => {
  const dir = oldReviewDirectory()
  const service = await startService()
  try {
    const reviews = readOldHumanReviews([dir])
    const first = planReviewImport(reviews, emptyRecords())
    await importHumanReviews(first, { endpoint: service.url, access: service.access })

    // The service holds the review now: the second run finds it and writes nothing.
    const stored = await service.reviews()
    const second = planReviewImport(reviews, {
      ...emptyRecords(),
      alignmentReviews: stored,
    })
    assert.equal(second.newCount, 0)
    assert.equal(second.unchangedCount, 1)
    assert.equal(second.conflictCount, 0)

    const result = await importHumanReviews(second, { endpoint: service.url, access: service.access })
    assert.equal(result.imported.length, 0)
    assert.equal(result.unchanged, 1)
    assert.equal((await service.reviews()).length, 1)
  } finally {
    await service.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the import stops at a conflict: a review of the service is never overwritten", async () => {
  const dir = oldReviewDirectory()
  const service = await startService()
  try {
    const reviews = readOldHumanReviews([dir])
    // The service holds another review of the same requirement — the Cockpit wrote it
    // after the old file was written.
    const records = recordsWithAlignmentReviews([
      {
        system: "alpha",
        srq: "SRQ-ALP-001",
        status: "violated",
        reviewedAt: "2026-11-25T09:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
        implHash: "impl-hash",
        testHash: "test-hash",
        docHash: "doc-hash",
      },
    ])
    const plan = planReviewImport(reviews, records)
    assert.equal(plan.conflictCount, 1)
    assert.equal(plan.newCount, 0)

    const result = await importHumanReviews(plan, { endpoint: service.url, access: service.access })
    assert.equal(result.imported.length, 0)
    assert.ok(result.stoppedAt, "the import must name the conflict it stopped at")
    assert.equal(result.stoppedAt.review.srq, "SRQ-ALP-001")
    // Nothing was written: the review of the service is untouched.
    assert.equal((await service.reviews()).length, 0)
  } finally {
    await service.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("two old files that disagree about a requirement are a conflict as well", () => {
  const first = mkdtempSync(join(tmpdir(), "reqcoon-import-a-"))
  const second = mkdtempSync(join(tmpdir(), "reqcoon-import-b-"))
  try {
    writeFileSync(join(first, "alpha.json"), oldReviewFile({ "SRQ-ALP-001": oldReview() }))
    writeFileSync(
      join(second, "alpha.json"),
      oldReviewFile({ "SRQ-ALP-001": oldReview({ status: "violated" }) }),
    )

    const plan = planReviewImport(readOldHumanReviews([first, second]), emptyRecords())
    assert.equal(plan.conflictCount, 2)
    assert.equal(plan.newCount, 0)
    assert.match(plan.entries[0].reason ?? "", /the old files hold different reviews/)
  } finally {
    rmSync(first, { recursive: true, force: true })
    rmSync(second, { recursive: true, force: true })
  }
})

test("without the service the import writes nothing and says why", async () => {
  const dir = oldReviewDirectory()
  const service = await startService()
  try {
    const reviews = readOldHumanReviews([dir])
    const plan = planReviewImport(reviews, unavailableRecords("the service is not there"))
    assert.equal(plan.conflictCount, 1)
    assert.match(plan.entries[0].reason ?? "", /the records of the service cannot be read/)

    const result = await importHumanReviews(plan, { endpoint: service.url, access: service.access })
    assert.equal(result.imported.length, 0)
    assert.ok(result.stoppedAt)
    assert.equal((await service.reviews()).length, 0)
  } finally {
    await service.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a file that is not a review file holds no review", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-import-broken-"))
  try {
    writeFileSync(join(dir, "broken.json"), "{ this is not json")
    writeFileSync(join(dir, "other.json"), JSON.stringify({ somethingElse: true }))
    assert.deepEqual(readOldHumanReviews([dir]), [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
