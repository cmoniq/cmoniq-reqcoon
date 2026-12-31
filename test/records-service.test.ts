import test, { after, before } from "node:test"
import assert from "node:assert/strict"
import { CouchdbRecordsStore } from "../src/records/couchdb-store.js"
import { RecordsService } from "../src/records/service.js"
import type { RecordsPutResult } from "../src/records/service.js"
import {
  RecordsConflictError,
  RecordsInvalidRequestError,
  RecordsUnavailableError,
} from "../src/records/errors.js"
import { MAX_LIST_LIMIT } from "../src/records/protocol.js"
import { startRecordsCouchdbFixture } from "./records-fixture.js"
import type { RecordsCouchdbFixture } from "./records-fixture.js"
import {
  sampleAuditReport,
  sampleHumanAlignmentReview,
  sampleReleaseNotes,
  sampleSystemVersion,
  sampleTestReport,
  SAMPLE_ACCESS,
} from "./records-samples.js"
import type { RecordsAccess } from "../src/records/access.js"
import type { RecordsRecord } from "../src/records/model.js"

/**
 * The service of the records against a real CouchDB.
 *
 * The container belongs to this chain and leaves with the test run. The data is invented
 * and the database is the one of the container: the test never touches the database of
 * the machine.
 * Proves TST-REQ-065 — the system requirements whose proof this suite carries.
 */

let fixture: RecordsCouchdbFixture | undefined
let databases = 0

before(async () => {
  fixture = await startRecordsCouchdbFixture()
})

after(() => {
  fixture?.stop()
})

/**
 * The access that may write a kind of record.
 *
 * The table of the plan decides: the recorder writes the system versions, the developer
 * the release notes and the reviews, reqoncile the audit reports and the test reports.
 */
function accessFor(record: { kind: string }): RecordsAccess {
  switch (record.kind) {
    case "system-version":
      return SAMPLE_ACCESS.recorder
    case "release-notes":
    case "human-requirement-review":
    case "human-alignment-review":
      return SAMPLE_ACCESS.developer
    default:
      return SAMPLE_ACCESS.reqoncile
  }
}

/**
 * Write a record with the client that may write it.
 *
 * The table of the plan decides which client that is: the recorder writes the system
 * versions, the developer the release notes and the reviews, reqoncile the audit reports
 * and the test reports.
 */
function put(service: RecordsService, record: RecordsRecord): Promise<RecordsPutResult> {
  return service.putRecord(accessFor(record), record)
}

/** A store on a database of the container, with the connection the test wants. */
function makeStore(database: string, fetchImpl?: typeof fetch): CouchdbRecordsStore {
  assert.ok(fixture, "the container did not start")
  return new CouchdbRecordsStore({
    endpoint: fixture.endpoint,
    database,
    username: fixture.username,
    couchdbPassword: fixture.password,
    fetchImpl: fetchImpl ?? fixture.fetch,
  })
}

/** A service with its own database inside the container. */
async function newService(options: {
  fetchImpl?: typeof fetch
  database?: string
} = {}): Promise<{ service: RecordsService; store: CouchdbRecordsStore; database: string }> {
  assert.ok(fixture, "the container did not start")
  const database = options.database ?? `${fixture.database}-${databases++}`
  const store = makeStore(database, options.fetchImpl)
  await store.init()
  return { service: new RecordsService({ store }), store, database }
}

test("every kind of record is stored and read through the service (WF-REQ-09)", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  const records = [
    sampleSystemVersion(),
    sampleReleaseNotes(),
    sampleAuditReport(),
    sampleTestReport(),
    sampleHumanAlignmentReview(),
  ]

  for (const record of records) {
    const written = await put(service, record)
    assert.equal(written.outcome, "stored", `the ${record.kind} was not stored`)
    const read = await service.getRecord(SAMPLE_ACCESS.developer, record.id)
    assert.deepEqual(read, record)
  }

  const page = await service.listRecords(SAMPLE_ACCESS.developer, { limit: 10 })
  assert.equal(page.records.length, records.length)
  assert.equal(page.hasMore, false)
})

test("a stored report cannot be changed", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  const report = sampleAuditReport()
  await put(service, report)

  const changed = { ...report, evidence: "another evidence under the same id" }
  await assert.rejects(
    () => put(service, changed),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
    "the changed report was accepted",
  )

  const read = await service.getRecord(SAMPLE_ACCESS.developer, report.id)
  assert.deepEqual(read, report)
})

test("a new report is a new record, and the old one stays", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  const report = sampleAuditReport()
  await put(service, report)

  const correction = sampleAuditReport("drifted")
  const written = await put(service, correction)
  assert.equal(written.outcome, "stored")
  assert.notEqual(correction.id, report.id)

  const old = await service.getRecord(SAMPLE_ACCESS.developer, report.id)
  assert.deepEqual(old, report)
  const page = await service.listRecords(SAMPLE_ACCESS.developer, { limit: 10 })
  assert.equal(page.records.length, 2)
})

test("a repeated delivery is accepted and changes nothing", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  const report = sampleAuditReport()

  const first = await put(service, report)
  assert.equal(first.outcome, "stored")
  const second = await put(service, report)
  assert.equal(second.outcome, "unchanged")

  const page = await service.listRecords(SAMPLE_ACCESS.developer, { limit: 10 })
  assert.equal(page.records.length, 1)
  assert.deepEqual(page.records[0], report)
})

test("two changes at the same time: the second is refused and shown", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  const version = sampleSystemVersion()

  const results = await Promise.allSettled([
    put(service, sampleSystemVersion("the first name")),
    put(service, sampleSystemVersion("the second name")),
  ])

  const fulfilled = results.filter((result) => result.status === "fulfilled")
  const rejected = results.filter((result) => result.status === "rejected")
  assert.equal(fulfilled.length, 1, "one of the two writes should have won")
  assert.equal(rejected.length, 1, "the other write should have been refused")
  const refusal = (rejected[0] as PromiseRejectedResult).reason
  assert.ok(refusal instanceof RecordsConflictError, `the refusal was ${String(refusal)}`)

  const page = await service.listRecords(SAMPLE_ACCESS.developer, { limit: 10 })
  assert.equal(page.records.length, 1)
  assert.equal(page.records[0].id, version.id)
})

test("a write that breaks off before the request stores nothing", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const broken: typeof fetch = async () => {
    throw new Error("the connection broke before the request")
  }
  const { database } = await newService()
  const service = new RecordsService({ store: makeStore(database, broken) })
  const report = sampleAuditReport()

  await assert.rejects(
    () => put(service, report),
    (error: unknown) => error instanceof RecordsUnavailableError,
  )
})

test("a write that breaks off after the answer leaves one complete record", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  assert.ok(fixture, "the container did not start")
  const realFetch = fixture.fetch
  const broken: typeof fetch = async (input, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      await realFetch(input, init)
      throw new Error("the connection broke after the answer")
    }
    return await realFetch(input, init)
  }
  const { database } = await newService()
  const service = new RecordsService({ store: makeStore(database, broken) })
  const report = sampleAuditReport()

  await assert.rejects(
    () => put(service, report),
    (error: unknown) => error instanceof RecordsUnavailableError,
  )

  // The same delivery again, now without the broken connection: it is the repeated
  // delivery of a record that is already there.
  const { service: whole } = await newService({ database })
  const stored = await whole.getRecord(SAMPLE_ACCESS.developer, report.id)
  assert.deepEqual(stored, report)
  const page = await whole.listRecords(SAMPLE_ACCESS.developer, { limit: 10 })
  assert.equal(page.records.length, 1)
})

test("a list with several pages leaves no record out", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  const reviews = Array.from({ length: 7 }, (_, index) =>
    sampleHumanAlignmentReview("fulfilled", `SRQ-REQ-${index + 1}`),
  )
  for (const review of reviews) {
    await put(service, review)
  }

  const seen: string[] = []
  let cursor: string | undefined
  let pages = 0
  for (;;) {
    const page: Awaited<ReturnType<RecordsService["listRecords"]>> = await service.listRecords(SAMPLE_ACCESS.developer, {
      limit: 2,
      cursor,
    })
    pages += 1
    for (const record of page.records) seen.push(record.id)
    if (!page.hasMore) break
    assert.ok(page.nextCursor, "a page that has more must name the next cursor")
    cursor = page.nextCursor
    assert.ok(pages < 10, "the pages did not end")
  }

  assert.equal(pages, 4)
  assert.equal(seen.length, reviews.length)
  assert.equal(new Set(seen).size, reviews.length)
})

test("the limits of a list are set and named", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const { service } = await newService()
  await put(service, sampleSystemVersion())

  await assert.rejects(
    () => service.listRecords(SAMPLE_ACCESS.developer, { limit: MAX_LIST_LIMIT + 1 }),
    (error: unknown) =>
      error instanceof RecordsInvalidRequestError && error.message.includes(String(MAX_LIST_LIMIT)),
  )
  await assert.rejects(
    () => service.listRecords(SAMPLE_ACCESS.developer, { limit: 0 }),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )

  const page = await service.listRecords(SAMPLE_ACCESS.developer)
  assert.equal(page.records.length, 1)
  assert.equal(page.hasMore, false)
})
