import assert from "node:assert/strict"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { runCli } from "../src/cli.js"
import { makeRecordsToken, recordsAccessRegistry } from "../src/records/access-config.js"
import type { RecordsAccess } from "../src/records/access.js"
import { RecordsClient } from "../src/records/client.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { localRecordsPath } from "../src/records/local-records.js"
import { cacheRecords, offlineStore, queueRecord, readCachedRecords, replayQueuedRecords } from "../src/records/offline-cache.js"
import { RECORDS_SERVICE_URL_ENV, readRecordsAs, readRecordsWithFallback } from "../src/records/records-connection.js"
import { RecordsService } from "../src/records/service.js"
import type { RecordsHumanAlignmentReviewRecord } from "../src/records/review-model.js"
import { RECORDS_COLLECTION, REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { auditReportFor, alignmentReviewRecord, requirementReviewRecord } from "./records-helper.js"

/**
 * The clients of the records while the service of the records is not there.
 *
 * The service is the only place of the records — but the work does not stop while it is
 * away: the clients read the local snapshot with the queued writes on top of it, and
 * every write waits in the durable outbox until the service answers.
 *
 * The tests here run the real service in the process (no Docker, no CouchDB): the
 * transport is the one of the production, only the store is in the memory.
 * Proves TST-REQ-064 — the system requirements whose proof this suite carries.
 */

/** A directory of its own, so that no test touches the cache of the machine. */
function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

/** A review of the developer, as the service holds it. */
function sampleReview(srq: string): RecordsHumanAlignmentReviewRecord {
  return alignmentReviewRecord({
    system: "reqcoon",
    srq,
    status: "fulfilled",
    reviewedAt: "2026-12-04T10:00:00.000Z",
    reviewer: "operator",
    srqHash: "srq-hash",
    implHash: "impl-hash",
    testHash: "test-hash",
    docHash: "doc-hash",
  })
}

describe("the records of the clients while the service of the records is away (SRQ-REQ-064) (WF-REQ-12)", () => {
  it("reads the local cache when the service of the records is not configured", async () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    try {
      // An empty cache is no cache: the records stay unavailable, never empty.
      const empty = await readRecordsWithFallback({ workspaceRoot: workspace, env })
      assert.equal(empty.available, false)
      assert.ok(empty.reason)

      const store = offlineStore({ workspaceRoot: workspace, env })
      const review = sampleReview("SRQ-REQ-010")
      queueRecord(store, review)

      const records = await readRecordsWithFallback({ workspaceRoot: workspace, env })
      assert.equal(records.available, true)
      assert.equal(records.alignmentReviews.length, 1)
      assert.equal(records.alignmentReviews[0]?.srq, "SRQ-REQ-010")
      assert.equal(records.alignmentReviews[0]?.id, review.id)
      assert.match(records.reason ?? "", /local cache/)
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("waits in the durable outbox while the service is away and replays the record when it answers", async () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    const access: RecordsAccess = { clientId: "developer", token: makeRecordsToken() }
    const memory = new MemoryRecordsStore()
    const service = new RecordsService({ store: memory })
    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([access]),
    })
    try {
      const store = offlineStore({ workspaceRoot: workspace, env })
      const review = sampleReview("SRQ-REQ-020")

      // The service does not answer: the write waits in the outbox of this checkout.
      const away = new RecordsClient({
        endpoint: "http://127.0.0.1:1",
        access: access.token,
        cache: store,
        timeoutMs: 500,
      })
      const queued = await away.putRecord(review)
      assert.equal(queued.outcome, "queued")
      assert.equal(queued.record.id, review.id)

      const entry = store.outbox.get(RECORDS_COLLECTION, review.id)
      assert.equal(entry?.state, "pending")
      assert.equal(
        entry?.latest && (entry.latest as RecordsHumanAlignmentReviewRecord).srq,
        "SRQ-REQ-020",
      )
      assert.equal(store.status().pending, 1)
      assert.equal(store.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 1)

      // The service answers: the queued record is delivered and the outbox is empty.
      const records = await readRecordsWithFallback({
        endpoint: http.url,
        access: access.token,
        workspaceRoot: workspace,
        env,
      })
      assert.equal(records.available, true)
      assert.equal(records.alignmentReviews.length, 1)
      assert.equal(records.alignmentReviews[0]?.id, review.id)
      assert.equal(store.status().pending, 0)

      const page = await service.listRecords(access, { kind: "human-alignment-review" })
      assert.equal(page.records.length, 1)
      assert.equal(page.records[0]?.id, review.id)
    } finally {
      await http.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("names the record that waits in the status of the cache", async () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const previous = process.env[REQCOON_CACHE_DIR_ENV]
    process.env[REQCOON_CACHE_DIR_ENV] = cacheRoot
    try {
      const store = offlineStore({ workspaceRoot: workspace })
      queueRecord(store, sampleReview("SRQ-REQ-030"))

      const code = await runCli(["cache-status", "--root", workspace, "--json"])
      assert.equal(code, 0)

      const status = store.status()
      assert.equal(status.collections[RECORDS_COLLECTION]?.pendingOutbox, 1)
    } finally {
      if (previous === undefined) delete process.env[REQCOON_CACHE_DIR_ENV]
      else process.env[REQCOON_CACHE_DIR_ENV] = previous
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("queues a record of the service with `record-audit` and reads it while the service is away", async () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    const previous = process.env[REQCOON_CACHE_DIR_ENV]
    const previousUrl = process.env[RECORDS_SERVICE_URL_ENV]
    process.env[REQCOON_CACHE_DIR_ENV] = cacheRoot
    process.env[RECORDS_SERVICE_URL_ENV] = "http://127.0.0.1:1"
    try {
      const report = auditReportFor(
        { id: "SRQ-REQ-040", srqHash: "srq-hash", impl: [], tests: [], docs: [] },
        { system: "reqcoon", result: "drifted" },
      )
      // The record comes without an id: the id is the hash of the content, and the queue
      // holds the record the service would have stored.
      const { id: _id, ...content } = report
      const file = join(workspace, "records.json")
      writeFileSync(file, JSON.stringify({ records: [content] }), "utf8")

      const code = await runCli([
        "record-audit",
        "--root",
        workspace,
        "--system",
        "reqcoon",
        "--records-file",
        file,
        "--json",
      ])
      assert.equal(code, 0)

      const store = offlineStore({ workspaceRoot: workspace })
      assert.equal(store.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 1)
      const entry = store.outbox.get(RECORDS_COLLECTION, report.id)
      assert.equal(entry?.state, "pending")
      assert.equal(existsSync(localRecordsPath(workspace)), false)

      // The record is readable while the service is away: the report of the workspace
      // shows the audit that was queued.
      const records = await readRecordsWithFallback({ workspaceRoot: workspace, env })
      assert.equal(records.available, true)
      assert.equal(records.auditReports.length, 1)
      assert.equal(records.auditReports[0]?.id, report.id)
      assert.equal(records.auditReports[0]?.result, "drifted")
    } finally {
      if (previous === undefined) delete process.env[REQCOON_CACHE_DIR_ENV]
      else process.env[REQCOON_CACHE_DIR_ENV] = previous
      if (previousUrl === undefined) delete process.env[RECORDS_SERVICE_URL_ENV]
      else process.env[RECORDS_SERVICE_URL_ENV] = previousUrl
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("stores a record directly in .reqcoon/records.db with `record-audit` when no service is configured (SRQ-REQ-080)", async () => {
    const workspace = makeTempDir("reqcoon-local-record-audit-")
    const cacheRoot = makeTempDir("reqcoon-local-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    const previous = process.env[REQCOON_CACHE_DIR_ENV]
    const previousUrl = process.env[RECORDS_SERVICE_URL_ENV]
    process.env[REQCOON_CACHE_DIR_ENV] = cacheRoot
    delete process.env[RECORDS_SERVICE_URL_ENV]
    try {
      const report = auditReportFor(
        { id: "SRQ-REQ-080", srqHash: "srq-hash", impl: [], tests: [], docs: [] },
        { system: "reqcoon", result: "drifted" },
      )
      const { id: _id, ...content } = report
      const file = join(workspace, "records.json")
      writeFileSync(file, JSON.stringify({ records: [content] }), "utf8")

      const code = await runCli([
        "record-audit",
        "--root",
        workspace,
        "--system",
        "reqcoon",
        "--records-file",
        file,
        "--json",
      ])
      assert.equal(code, 0)
      assert.equal(existsSync(localRecordsPath(workspace)), true)

      const store = offlineStore({ workspaceRoot: workspace })
      assert.equal(store.status().pending, 0)

      // Immediately visible through the standard local read path without a remote service.
      const records = await readRecordsAs("developer", { workspaceRoot: workspace, env })
      assert.equal(records.available, true)
      assert.equal(records.auditReports.length, 1)
      assert.equal(records.auditReports[0]?.id, report.id)
      assert.equal(records.auditReports[0]?.result, "drifted")

      // Identical redelivery stays idempotent.
      const repeatCode = await runCli([
        "record-audit",
        "--root",
        workspace,
        "--system",
        "reqcoon",
        "--records-file",
        file,
        "--json",
      ])
      assert.equal(repeatCode, 0)
      const afterRepeat = await readRecordsAs("developer", { workspaceRoot: workspace, env })
      assert.equal(afterRepeat.auditReports.length, 1)

      // An invalid record (drifted audit-report with no differences) is refused and leaves the store unchanged.
      const invalidFile = join(workspace, "invalid-records.json")
      writeFileSync(
        invalidFile,
        JSON.stringify({ records: [{ ...content, result: "drifted", differences: [] }] }),
        "utf8",
      )
      const refusedCode = await runCli([
        "record-audit",
        "--root",
        workspace,
        "--system",
        "reqcoon",
        "--records-file",
        invalidFile,
        "--json",
      ])
      assert.equal(refusedCode, 1)
      const afterRefused = await readRecordsAs("developer", { workspaceRoot: workspace, env })
      assert.equal(afterRefused.auditReports.length, 1)
    } finally {
      if (previous === undefined) delete process.env[REQCOON_CACHE_DIR_ENV]
      else process.env[REQCOON_CACHE_DIR_ENV] = previous
      if (previousUrl === undefined) delete process.env[RECORDS_SERVICE_URL_ENV]
      else process.env[RECORDS_SERVICE_URL_ENV] = previousUrl
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("replays records queued in a deleted worktree outbox when syncing from primary", async () => {
    const primary = makeTempDir("reqcoon-records-primary-")
    const worktree = makeTempDir("reqcoon-records-wt-")
    const cacheRoot = makeTempDir("reqcoon-records-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    try {
      const review = sampleReview("SRQ-REQ-064")
      const wtStore = offlineStore({ workspaceRoot: worktree, env })
      queueRecord(wtStore, review)
      rmSync(worktree, { recursive: true, force: true })

      const primaryStore = offlineStore({ workspaceRoot: primary, env })
      assert.equal(primaryStore.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 1)
      const delivered: string[] = []
      const res = await replayQueuedRecords(primaryStore, async (record) => {
        delivered.push(record.id)
        return "stored"
      })
      assert.deepEqual(delivered, [review.id])
      assert.equal(res.written, 1)
      assert.equal(res.pending, 0)
      assert.equal(primaryStore.status().pending, 0)
    } finally {
      rmSync(primary, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("carries the two human reviews in the outbox while the service is away", async () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    try {
      const store = offlineStore({ workspaceRoot: workspace, env })
      const requirementReview = requirementReviewRecord({
        system: "reqcoon",
        srq: "SRQ-REQ-070",
        status: "accepted",
        reviewedAt: "2026-12-04T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
      })
      queueRecord(store, requirementReview)
      queueRecord(store, sampleReview("SRQ-REQ-071"))

      const records = await readRecordsWithFallback({ workspaceRoot: workspace, env })
      assert.equal(records.available, true)
      assert.equal(records.requirementReviews.length, 1)
      assert.equal(records.requirementReviews[0]?.srq, "SRQ-REQ-070")
      assert.equal(records.requirementReviews[0]?.id, requirementReview.id)
      assert.equal(records.alignmentReviews.length, 1)
      assert.equal(records.alignmentReviews[0]?.srq, "SRQ-REQ-071")
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("maps a queued record of the old name once, to the alignment review of today", async () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    try {
      const store = offlineStore({ workspaceRoot: workspace, env })
      // A review that was queued before the two human reviews were separated: it waits
      // under the old name.
      const legacy = {
        schemaVersion: 1,
        kind: "human-review" as const,
        id: "human-review:of-the-old-name",
        system: "reqcoon",
        srq: "SRQ-REQ-072",
        status: "fulfilled" as const,
        reviewedAt: "2026-12-03T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
        implHash: "impl-hash",
        testHash: "test-hash",
        docHash: "doc-hash",
      }
      store.outbox.put({
        collection: RECORDS_COLLECTION,
        recordId: legacy.id,
        op: "put-immutable",
        base: "new",
        latest: legacy,
        state: "pending",
        seq: store.outbox.nextSeq(),
        createdAt: "2026-12-03T10:00:00.000Z",
        updatedAt: "2026-12-03T10:00:00.000Z",
      })

      // The client reads the queued review as an alignment review: the old name is gone.
      const records = await readRecordsWithFallback({ workspaceRoot: workspace, env })
      assert.equal(records.available, true)
      assert.equal(records.alignmentReviews.length, 1)
      assert.equal(records.alignmentReviews[0]?.srq, "SRQ-REQ-072")
      assert.equal(records.alignmentReviews[0]?.id.startsWith("human-alignment-review:"), true)

      // The replay delivers it once, under the new name; the old entry leaves the outbox.
      const delivered: string[] = []
      const res = await replayQueuedRecords(store, async (record) => {
        delivered.push(record.id)
        return "stored"
      })
      assert.equal(res.written, 1)
      assert.equal(delivered.length, 1)
      assert.equal(delivered[0]?.startsWith("human-alignment-review:"), true)
      assert.equal(store.outbox.get(RECORDS_COLLECTION, legacy.id), undefined)
      assert.equal(store.status().pending, 0)
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("writes a batch of records into the snapshot cache in one atomic replace instead of per-record rewrites", () => {
    const workspace = makeTempDir("reqcoon-offline-ws-")
    const cacheRoot = makeTempDir("reqcoon-offline-cache-")
    const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
    try {
      const store = offlineStore({ workspaceRoot: workspace, env })
      const batch = Array.from({ length: 25 }, (_, i) =>
        sampleReview(`SRQ-REQ-${String(i + 100).padStart(3, "0")}`),
      )
      let replaceCalls = 0
      const originalReplace = store.snapshot.replaceDocs.bind(store.snapshot)
      store.snapshot.replaceDocs = ((...args: Parameters<typeof originalReplace>) => {
        replaceCalls++
        return originalReplace(...args)
      }) as typeof store.snapshot.replaceDocs

      cacheRecords(store, batch)

      assert.equal(replaceCalls, 1)
      assert.equal(readCachedRecords(store).length, 25)
      assert.ok(store.snapshot.pulledAt(RECORDS_COLLECTION))
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })
})
