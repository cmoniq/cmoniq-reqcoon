import test, { after, before } from "node:test"
import assert from "node:assert/strict"
import { CouchdbRecordsStore } from "../src/records/couchdb-store.js"
import { RecordsService } from "../src/records/service.js"
import { RecordsForbiddenError, RecordsNotFoundError } from "../src/records/errors.js"
import { RECORDS_SCHEMA_VERSION, expectedRecordId } from "../src/records/model.js"
import type { RecordsRecord, RecordsRecordContent } from "../src/records/model.js"
import { startRecordsCouchdbFixture } from "./records-fixture.js"
import type { RecordsCouchdbFixture } from "./records-fixture.js"
import {
  sampleAccess,
  sampleAuditReport,
  sampleHumanAlignmentReview,
  sampleReleaseNotes,
  sampleSystemVersion,
  sampleTestReport,
  SAMPLE_ACCESS,
} from "./records-samples.js"

/**
 * A scoped reader reads only the projects it is allowed to read.
 *
 * The records of another project are not counted, not searched, not linked and not named
 * in an error: the answer of the service must show nothing of a project it may not read.
 */

let fixture: RecordsCouchdbFixture | undefined
let databases = 0

before(async () => {
  fixture = await startRecordsCouchdbFixture()
})

after(() => {
  fixture?.stop()
})

/** The system version of the other project. */
const OTHER_VERSION_CONTENT = {
  schemaVersion: RECORDS_SCHEMA_VERSION,
  kind: "system-version" as const,
  system: "another-project",
  commits: [{ repository: "another-project", commit: "3333333333333333333333333333333333333333" }],
  snapshot: {
    nodes: [
      {
        id: "SRQ-OTH-001",
        kind: "requirement",
        hash: "f".repeat(64),
        text: "Another project has a requirement of its own.",
      },
    ],
  },
}

/** The id of the system version of the other project. */
const OTHER_VERSION_ID = expectedRecordId(OTHER_VERSION_CONTENT)

/** A record of the other project, with its own id. */
function otherRecord(content: RecordsRecordContent): RecordsRecord {
  return { ...content, id: expectedRecordId(content) } as RecordsRecord
}

/** The records of the other project. */
function otherProjectRecords(): RecordsRecord[] {
  return [
    otherRecord(OTHER_VERSION_CONTENT),
    otherRecord({
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "release-notes",
      systemVersionId: OTHER_VERSION_ID,
      text: "The first release of the other project.",
      author: "operator",
      writtenAt: "2026-11-30T09:30:00Z",
    }),
    otherRecord({
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "audit-report",
      systemVersionId: OTHER_VERSION_ID,
      startNode: "SRQ-OTH-001",
      nodes: [{ id: "SRQ-OTH-001", kind: "requirement", hash: "f".repeat(64) }],
      result: "aligned",
      confidence: 80,
      evidence: "The other project names its own requirement.",
      differences: [],
      auditor: "reqoncile",
      auditedAt: "2026-11-30T10:30:00Z",
    }),
    otherRecord({
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "test-report",
      systemVersionId: OTHER_VERSION_ID,
      kindOfTest: "unit",
      results: [{ name: "the other project works", status: "passed" }],
      ranAt: "2026-11-30T11:30:00Z",
      command: "npm test",
    }),
    otherRecord({
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "human-alignment-review",
      system: "another-project",
      srq: "SRQ-OTH-001",
      status: "fulfilled",
      reviewedAt: "2026-11-30T12:30:00Z",
      reviewer: "operator",
      srqHash: "1".repeat(64),
      implHash: "2".repeat(64),
      testHash: "3".repeat(64),
      docHash: "4".repeat(64),
    }),
  ]
}

/** A service with its own database inside the container. */
async function newService(): Promise<RecordsService> {
  assert.ok(fixture, "the container did not start")
  const database = `${fixture.database}-${databases++}`
  const store = new CouchdbRecordsStore({
    endpoint: fixture.endpoint,
    database,
    username: fixture.username,
    couchdbPassword: fixture.password,
    fetchImpl: fixture.fetch,
  })
  await store.init()
  return new RecordsService({ store })
}

/** Write a record with the client that may write it. */
async function put(service: RecordsService, record: RecordsRecord): Promise<void> {
  switch (record.kind) {
    case "system-version":
      await service.putRecord(SAMPLE_ACCESS.recorder, record)
      return
    case "release-notes":
    case "human-requirement-review":
    case "human-alignment-review":
      await service.putRecord(SAMPLE_ACCESS.developer, record)
      return
    default:
      await service.putRecord(SAMPLE_ACCESS.reqoncile, record)
  }
}

/** The records of Reqcoon, the project the scoped reader may read. */
function ownRecords(): RecordsRecord[] {
  return [
    sampleSystemVersion(),
    sampleReleaseNotes(),
    sampleAuditReport(),
    sampleTestReport(),
    sampleHumanAlignmentReview(),
  ]
}

test("scoped reader sees only the records of its own projects", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const service = await newService()
  for (const record of [...ownRecords(), ...otherProjectRecords()]) {
    await put(service, record)
  }

  const reader = sampleAccess("reader", ["reqcoon"])
  const page = await service.listRecords(reader, { limit: 100 })
  assert.equal(page.records.length, 5)
  assert.equal(page.hasMore, false)

  // Nothing of the other project is in the page: not the system, not the requirement,
  // not the text of a note.
  const pageText = JSON.stringify(page.records)
  assert.equal(pageText.includes("another-project"), false)
  assert.equal(pageText.includes("SRQ-OTH-001"), false)
  assert.equal(pageText.includes("The first release of the other project."), false)
})

test("a record of another project is answered as if it did not exist", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const service = await newService()
  for (const record of [...ownRecords(), ...otherProjectRecords()]) {
    await put(service, record)
  }
  const reader = sampleAccess("reader", ["reqcoon"])

  const other = otherProjectRecords()
  for (const record of other) {
    await assert.rejects(
      () => service.getRecord(reader, record.id),
      (error: unknown) => {
        assert.ok(error instanceof RecordsNotFoundError)
        assert.equal(error.message.includes("another-project"), false)
        return true
      },
    )
  }
})

test("a list for another project is refused, and the error names no project", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const service = await newService()
  for (const record of [...ownRecords(), ...otherProjectRecords()]) {
    await put(service, record)
  }
  const reader = sampleAccess("reader", ["reqcoon"])

  await assert.rejects(
    () => service.listRecords(reader, { system: "another-project", limit: 10 }),
    (error: unknown) => {
      assert.ok(error instanceof RecordsForbiddenError)
      assert.equal(error.message.includes("another-project"), false)
      return true
    },
  )
})

test("a search of another project finds nothing of it", async (t) => {
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  const service = await newService()
  for (const record of [...ownRecords(), ...otherProjectRecords()]) {
    await put(service, record)
  }
  const reader = sampleAccess("reader", ["reqcoon"])

  const page = await service.listRecords(reader, { kind: "system-version", limit: 100 })
  assert.equal(page.records.length, 1)
  const first = page.records[0]!
  assert.equal(first.kind === "system-version" ? first.system : undefined, "reqcoon")
})
