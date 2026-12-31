import assert from "node:assert/strict"
import { test } from "node:test"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { RecordsClient } from "../src/records/client.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { RecordsService } from "../src/records/service.js"
import { makeRecordsToken, recordsAccessRegistry } from "../src/records/access-config.js"
import { offlineStore, queueRecord } from "../src/records/offline-cache.js"
import { oldReviewRecord } from "../src/records/review-import.js"
import type { OldHumanReview } from "../src/records/review-import.js"
import { runSwitchAgainstService } from "../src/records/switch-run.js"
import {
  assertSwitchWindowClosed,
  closeSwitchWindow,
  openSwitchWindow,
  switchWindowIsOpen,
  SwitchWindowOpenError,
} from "../src/records/switch-window.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../src/records/model.js"
import type { RecordsHumanRequirementReviewRecord } from "../src/records/review-model.js"
import { writeRequirementReview } from "../src/ui/requirement-review-writer.js"
import { MemoryRecordsStore } from "./records-memory-store.js"

/**
 * The run of the switch against the real service.
 *
 * The run is the cutover: it imports the old reviews, takes the outboxes of the
 * checkouts in, and ends at the cutover. The tests run against invented data and a
 * service in the process: no real review is read, no real service is written, and the
 * cache of the test is its own directory.
 */

/** The old review of a requirement, as the old files held it. */
function oldReview(overrides: Partial<OldHumanReview> = {}): OldHumanReview {
  return {
    system: "alpha",
    srq: "SRQ-ALP-001",
    status: "fulfilled",
    reviewedAt: "2026-11-20T09:00:00.000Z",
    reviewer: "operator",
    note: "Read the code and the test.",
    srqHash: "srq-hash",
    implHash: "impl-hash",
    testHash: "test-hash",
    docHash: "doc-hash",
    source: "alpha.json",
    ...overrides,
  }
}

/** The old review file of a system. */
function oldReviewFile(reviews: Record<string, unknown>): string {
  return JSON.stringify({ schemaVersion: 1, system: "alpha", reviews }, null, 2)
}

/** The service of the records, in the process, with its store in the memory. */
async function startService(): Promise<{
  url: string
  access: string
  reviews: () => Promise<{ id: string; reviewedAt: string; reviewer: string }[]>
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
      return page.records as unknown as {
        id: string
        reviewedAt: string
        reviewer: string
      }[]
    },
    close: async () => {
      await http.close()
    },
  }
}

/** The scratch world of a run: the old reviews, the cache of a checkout, the marker. */
interface Scratch {
  readonly reviews: string
  readonly workspace: string
  readonly window: string
  readonly cleanup: () => void
}

/** A scratch world with invented data and its own cache directory. */
function scratchWorld(files: Record<string, Record<string, unknown>> = {}): Scratch {
  const reviews = mkdtempSync(join(tmpdir(), "reqcoon-switch-run-reviews-"))
  const written = Object.keys(files).length > 0 ? files : { "alpha.json": { "SRQ-ALP-001": oldReview() } }
  for (const [name, content] of Object.entries(written)) {
    writeFileSync(join(reviews, name), oldReviewFile(content))
  }
  const workspace = mkdtempSync(join(tmpdir(), "reqcoon-switch-run-workspace-"))
  const cache = mkdtempSync(join(tmpdir(), "reqcoon-switch-run-cache-"))
  const window = join(mkdtempSync(join(tmpdir(), "reqcoon-switch-run-window-")), "switch-window.json")
  const previous = process.env.REQCOON_CACHE_DIR
  const previousWindow = process.env.REQCOON_RECORDS_SWITCH_WINDOW
  process.env.REQCOON_CACHE_DIR = cache
  // The writers learn the marker through the environment: the operator names the same
  // path there that the runner is given.
  process.env.REQCOON_RECORDS_SWITCH_WINDOW = window
  return {
    reviews,
    workspace,
    window,
    cleanup: () => {
      if (previous === undefined) delete process.env.REQCOON_CACHE_DIR
      else process.env.REQCOON_CACHE_DIR = previous
      if (previousWindow === undefined) delete process.env.REQCOON_RECORDS_SWITCH_WINDOW
      else process.env.REQCOON_RECORDS_SWITCH_WINDOW = previousWindow
      rmSync(reviews, { recursive: true, force: true })
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cache, { recursive: true, force: true })
      rmSync(dirname(window), { recursive: true, force: true })
    },
  }
}

/** The record of a requirement review, as the writer builds it. */
function requirementReview(): RecordsHumanRequirementReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-requirement-review" as const,
    system: "alpha",
    srq: "SRQ-ALP-001",
    status: "accepted" as const,
    reviewedAt: "2026-12-05T08:00:00.000Z",
    reviewer: "operator",
    srqHash: "srq-hash",
  }
  return { id: expectedRecordId(content), ...content }
}

test("the run imports the old reviews, reaches the cutover and closes the window (WF-REQ-09)", async () => {
  const world = scratchWorld()
  const service = await startService()
  try {
    const report = await runSwitchAgainstService({
      reviewDirectories: [world.reviews],
      endpoint: service.url,
      access: service.access,
      workspaceRoot: world.workspace,
      windowPath: world.window,
    })
    assert.equal(report.cutOver, true, "the switch did not reach the cutover")
    assert.equal(report.writer, "new", "the service does not write after the switch")
    assert.equal(report.imported.length, 1, "the old review was not imported")
    assert.equal(report.missing.length, 0, "the service does not hold what was written")
    assert.equal(report.window.open, false, "the window of the switch stayed open")
    assert.equal(existsSync(world.window), false, "the marker of the window is still there")
    const reviews = await service.reviews()
    assert.equal(reviews.length, 1, "the service does not hold the imported review")
    assert.equal(reviews[0]?.reviewedAt, "2026-11-20T09:00:00.000Z", "the date of the review was lost")
    assert.equal(reviews[0]?.reviewer, "operator", "the reviewer of the review was lost")
  } finally {
    await service.close()
    world.cleanup()
  }
})

test("the run hands the queued records of the checkout over and empties the outbox", async () => {
  const world = scratchWorld()
  const service = await startService()
  try {
    const cache = offlineStore({ workspaceRoot: world.workspace })
    queueRecord(cache, oldReviewRecord(oldReview({ srq: "SRQ-ALP-002" })))
    const report = await runSwitchAgainstService({
      reviewDirectories: [world.reviews],
      endpoint: service.url,
      access: service.access,
      workspaceRoot: world.workspace,
      windowPath: world.window,
    })
    assert.equal(report.cutOver, true, "the switch did not reach the cutover")
    assert.equal(report.delivered.length, 1, "the queued record was not handed over")
    assert.equal(report.pending, 0, "the outbox still holds a record")
    assert.equal(report.parked, 0, "the outbox holds a parked record")
    const reviews = await service.reviews()
    assert.equal(reviews.length, 2, "the service does not hold both records")
  } finally {
    await service.close()
    world.cleanup()
  }
})

test("a conflict between the old files stops the switch before anything is written", async () => {
  const world = scratchWorld({
    "alpha.json": { "SRQ-ALP-001": oldReview() },
    "alpha-copy.json": { "SRQ-ALP-001": oldReview({ note: "another note" }) },
  })
  const service = await startService()
  try {
    const report = await runSwitchAgainstService({
      reviewDirectories: [world.reviews],
      endpoint: service.url,
      access: service.access,
      workspaceRoot: world.workspace,
      windowPath: world.window,
    })
    assert.equal(report.cutOver, false, "the switch went on despite the conflict")
    assert.equal(report.conflicts.length, 2, "the conflict was not shown")
    assert.equal(report.imported.length, 0, "a review was imported despite the conflict")
    const reviews = await service.reviews()
    assert.equal(reviews.length, 0, "the service holds a record despite the conflict")
    assert.equal(report.window.open, false, "the window of the switch stayed open")
  } finally {
    await service.close()
    world.cleanup()
  }
})

test("the window of the switch stops the writers", async () => {
  const world = scratchWorld()
  try {
    assert.doesNotThrow(() => assertSwitchWindowClosed(world.window))
    openSwitchWindow(world.window, {
      openedAt: "2026-12-05T08:00:00.000Z",
      endpoint: "http://127.0.0.1:4180",
      reviews: 1,
      queued: 0,
    })
    assert.equal(switchWindowIsOpen(world.window), true, "the window did not open")
    assert.throws(() => assertSwitchWindowClosed(world.window), SwitchWindowOpenError)
    await assert.rejects(
      () => writeRequirementReview({ record: requirementReview(), workspaceRoot: world.workspace }),
      SwitchWindowOpenError,
      "the writer of a review wrote while the window was open",
    )
    closeSwitchWindow(world.window)
    assert.equal(switchWindowIsOpen(world.window), false, "the window did not close")
    assert.doesNotThrow(() => assertSwitchWindowClosed(world.window))
  } finally {
    world.cleanup()
  }
})
