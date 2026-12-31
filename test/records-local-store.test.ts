import assert from "node:assert/strict"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { beforeEach } from "node:test"
import { useTestCache } from "./cache-env.js"
import { findAwayEndpoint } from "./records-service-fixture.js"
import { alignmentReviewRecord, requirementReviewRecord } from "./records-helper.js"
import { RecordsForbiddenError } from "../src/records/errors.js"
import { localRecordsPath } from "../src/records/local-records.js"
import { readRecordsAs, writeRecordsRecord } from "../src/records/records-connection.js"
import { offlineStore } from "../src/records/offline-cache.js"
import { RECORDS_COLLECTION } from "../src/store/offline/outbox.js"

/**
 * The local store of the records, the default when no service of the records is named.
 *
 * A workstation that has no service keeps its records in `.reqcoon/records.db` of the
 * workspace: the same service, the same rules, the same rights — only a file instead of a
 * network (Vision 2). A service that is configured keeps the records where they are, and
 * the outbox takes the writes that wait for it (SRQ-REQ-064).
 *
 * Every test gets a workspace and a cache of its own: the store of the machine is never
 * touched.
 */

beforeEach(() => {
  useTestCache()
})

/** A workspace of its own, so that no test touches the store of the machine. */
function makeWorkspace(): string {
  return mkdtempSync(join(tmpdir(), "reqcoon-local-store-"))
}

/** A review of the developer, as the service holds it. */
function aReview(srq: string) {
  return alignmentReviewRecord({
    system: "reqcoon",
    srq,
    status: "fulfilled",
    reviewedAt: "2026-12-12T08:00:00.000Z",
    reviewer: "operator",
    srqHash: "srq-hash",
    implHash: "impl-hash",
    testHash: "test-hash",
    docHash: "doc-hash",
  })
}

test("the records are read from the local store of the workspace when no service is named (WF-REQ-09)", async () => {
  const workspace = makeWorkspace()
  try {
    const written = await writeRecordsRecord("developer", aReview("SRQ-REQ-080"), {
      workspaceRoot: workspace,
    })
    assert.equal(written.outcome, "stored", "the local store took the review")
    assert.equal(
      existsSync(localRecordsPath(workspace)),
      true,
      "the local store of the workspace was not made",
    )

    const records = await readRecordsAs("developer", { workspaceRoot: workspace })
    assert.equal(records.available, true, "the records came from the local store")
    assert.equal(records.alignmentReviews.length, 1)
    assert.equal(records.alignmentReviews[0]?.srq, "SRQ-REQ-080")
    assert.equal(records.alignmentReviews[0]?.id, written.record.id)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a local store that holds nothing leaves the records unavailable", async () => {
  const workspace = makeWorkspace()
  try {
    const records = await readRecordsAs("developer", { workspaceRoot: workspace })
    assert.equal(records.available, false, "an empty store is not a list of records")
    assert.match(records.reason ?? "", /local store/)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the local store keeps the rights of the client that writes", async () => {
  const workspace = makeWorkspace()
  try {
    // The command line may propose and read; it may not review.
    await assert.rejects(
      () =>
        writeRecordsRecord(
          "cli",
          requirementReviewRecord({
            system: "reqcoon",
            srq: "SRQ-REQ-081",
            status: "accepted",
            reviewedAt: "2026-12-12T08:00:00.000Z",
            reviewer: "operator",
            srqHash: "srq-hash",
          }),
          { workspaceRoot: workspace },
        ),
      RecordsForbiddenError,
      "the command line wrote a review of the developer",
    )
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a service that is named keeps the records where they are", async () => {
  const workspace = makeWorkspace()
  try {
    // The record is in the local store of the workspace.
    await writeRecordsRecord("developer", aReview("SRQ-REQ-082"), { workspaceRoot: workspace })

    // A service is named: the client goes to the service, and the local store of the
    // workspace is not the place of the records.
    const records = await readRecordsAs("developer", {
      workspaceRoot: workspace,
      endpoint: await findAwayEndpoint(),
    })
    assert.equal(records.available, false, "the service cannot answer")
    assert.equal(records.alignmentReviews.length, 0, "the local store was not read")
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a write waits in the outbox while the service of the records cannot be reached", async () => {
  const workspace = makeWorkspace()
  try {
    const written = await writeRecordsRecord("developer", aReview("SRQ-REQ-083"), {
      workspaceRoot: workspace,
      endpoint: await findAwayEndpoint(),
      access: "a-token-that-is-long-enough",
    })
    assert.equal(written.outcome, "queued", "the record waits for the service")

    const store = offlineStore({ workspaceRoot: workspace })
    const entry = store.outbox.get(RECORDS_COLLECTION, written.record.id)
    assert.equal(entry?.state, "pending", "the record waits in the outbox")
    assert.equal(
      existsSync(localRecordsPath(workspace)),
      false,
      "the local store was not made for a service that is named",
    )
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})
