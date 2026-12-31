import test from "node:test"
import assert from "node:assert/strict"
import { RecordsService } from "../src/records/service.js"
import { RECORDS_VERSION_HEADER, startRecordsHttpService } from "../src/records/http-service.js"
import { RECORDS_PROTOCOL_VERSION } from "../src/records/protocol.js"
import { RECORDS_SCHEMA_VERSION, expectedRecordId } from "../src/records/model.js"
import type {
  RecordsAuditReportRecord,
  RecordsSystemVersionRecord,
} from "../src/records/model.js"
import type { RecordsHumanAlignmentReviewRecord } from "../src/records/review-model.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { sampleAccess } from "./records-samples.js"

/**
 * What a client that may read only its own projects sees.
 *
 * The data is invented: two projects, a requirement of each and the links between them.
 * The rule under test: a record of another project is answered exactly as a record that
 * does not exist, and a record that may be read is given to the client whole — it may
 * name a node of another project, and nothing is taken out of it.
 */

/** The node of the project of scoped reader. */
const OWN_NODE = "SRQ-REQ-001"

/** The node of the project scoped reader may not read. */
const FOREIGN_NODE = "SRQ-OTHER-002"

/** A system version with the given nodes. */
function systemVersionOf(
  system: string,
  nodes: readonly { id: string; links?: readonly string[] }[],
): RecordsSystemVersionRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    commits: [{ repository: "alignment-cockpit", commit: "1".repeat(40) }],
    snapshot: {
      nodes: nodes.map((node) => ({
        id: node.id,
        kind: "requirement",
        hash: "a".repeat(64),
        text: `The requirement ${node.id}.`,
        ...(node.links === undefined ? {} : { links: node.links }),
      })),
    },
  }
  return { ...content, id: expectedRecordId(content) }
}

/** An audit report that starts at a node and names the connected nodes. */
function auditReportOf(
  systemVersionId: string,
  startNode: string,
  nodes: readonly string[],
): RecordsAuditReportRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId,
    startNode,
    nodes: nodes.map((id) => ({ id, kind: "requirement", hash: "a".repeat(64) })),
    result: "aligned" as const,
    confidence: 90,
    evidence: `The audit looked at ${nodes.join(", ")}.`,
    differences: [],
    auditor: "reqoncile",
    auditedAt: "2026-11-30T10:00:00Z",
  }
  return { ...content, id: expectedRecordId(content) }
}

/** A human alignment review of a requirement. */
function humanReviewOf(system: string, srq: string): RecordsHumanAlignmentReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-alignment-review" as const,
    system,
    srq,
    status: "fulfilled" as const,
    reviewedAt: "2026-11-30T12:00:00Z",
    reviewer: "operator",
    note: `The requirement ${srq} is met.`,
    srqHash: "b".repeat(64),
    implHash: "c".repeat(64),
    testHash: "d".repeat(64),
    docHash: "e".repeat(64),
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The world of the test: two projects, one requirement each, and the links between them. */
const OWN_VERSION = systemVersionOf("reqcoon", [
  { id: OWN_NODE, links: [FOREIGN_NODE] },
  { id: FOREIGN_NODE },
])
const FOREIGN_VERSION = systemVersionOf("other-project", [{ id: FOREIGN_NODE }])
const OWN_AUDIT = auditReportOf(OWN_VERSION.id, OWN_NODE, [OWN_NODE, FOREIGN_NODE])
const FOREIGN_AUDIT = auditReportOf(OWN_VERSION.id, FOREIGN_NODE, [FOREIGN_NODE])
const FOREIGN_REVIEW = humanReviewOf("reqcoon", FOREIGN_NODE)
const OWN_REVIEW = humanReviewOf("reqcoon", OWN_NODE)

/** The accesses of the test: the writer and the client with a project scope. */
const WRITER = sampleAccess("recorder")
const REQUERCIBLE = sampleAccess("reqoncile")
const DEVELOPER = sampleAccess("developer")
const SCOPED_READER = sampleAccess("reader", ["reqcoon"])

/** Start the service with the records of the test. */
async function startService(): Promise<{ url: string; close: () => Promise<void> }> {
  const store = new MemoryRecordsStore()
  const service = new RecordsService({ store })
  await service.putRecord(WRITER, OWN_VERSION)
  await service.putRecord(WRITER, FOREIGN_VERSION)
  await service.putRecord(REQUERCIBLE, OWN_AUDIT)
  await service.putRecord(REQUERCIBLE, FOREIGN_AUDIT)
  await service.putRecord(DEVELOPER, FOREIGN_REVIEW)
  await service.putRecord(DEVELOPER, OWN_REVIEW)
  const server = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry([WRITER, REQUERCIBLE, DEVELOPER, SCOPED_READER]),
  })
  return { url: server.url, close: () => server.close() }
}

/** Ask the service for a record and answer with the status and the body it gives. */
async function readRecord(
  url: string,
  token: string,
  id: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${url}/records/getRecord`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ id }),
  })
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

test("a record of another project is answered exactly as a record that does not exist", async () => {
  const { url, close } = await startService()
  try {
    const missing = await readRecord(url, SCOPED_READER.token, "there-is-no-such-record")
    const hidden = await readRecord(url, SCOPED_READER.token, FOREIGN_VERSION.id)
    assert.equal(hidden.status, missing.status)
    assert.deepEqual(hidden.body, missing.body)
    assert.equal(missing.status, 404)
  } finally {
    await close()
  }
})

test("an allowed snapshot is whole, with the nodes of another project in it", async () => {
  const { url, close } = await startService()
  try {
    const { status, body } = await readRecord(url, SCOPED_READER.token, OWN_VERSION.id)
    assert.equal(status, 200)
    const record = body.value as RecordsSystemVersionRecord
    const ids = record.snapshot?.nodes.map((node) => node.id) ?? []
    assert.deepEqual(ids, [OWN_NODE, FOREIGN_NODE])
    const links = record.snapshot?.nodes.find((node) => node.id === OWN_NODE)?.links ?? []
    assert.deepEqual(links, [FOREIGN_NODE])
  } finally {
    await close()
  }
})

test("an allowed audit report is whole, with the nodes of another project in it", async () => {
  const { url, close } = await startService()
  try {
    const { status, body } = await readRecord(url, SCOPED_READER.token, OWN_AUDIT.id)
    assert.equal(status, 200)
    const record = body.value as RecordsAuditReportRecord
    assert.deepEqual(
      record.nodes.map((node) => node.id),
      [OWN_NODE, FOREIGN_NODE],
    )
  } finally {
    await close()
  }
})

test("a record about a node of another project is readable, because it belongs to the project", async () => {
  const { url, close } = await startService()
  try {
    const audit = await readRecord(url, SCOPED_READER.token, FOREIGN_AUDIT.id)
    assert.equal(audit.status, 200)
    const report = audit.body.value as RecordsAuditReportRecord
    assert.equal(report.startNode, FOREIGN_NODE)

    const review = await readRecord(url, SCOPED_READER.token, FOREIGN_REVIEW.id)
    assert.equal(review.status, 200)
    const record = review.body.value as RecordsHumanAlignmentReviewRecord
    assert.equal(record.srq, FOREIGN_NODE)
  } finally {
    await close()
  }
})

test("the list of a client with a project scope holds nothing of the other project", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/records/listRecords`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SCOPED_READER.token}`,
        [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ limit: 50 }),
    })
    assert.equal(response.status, 200)
    const body = (await response.json()) as { value: { records: unknown[] } }
    // The record of the other project is not in the page: the project of the record
    // decides what the client may read.
    assert.ok(!JSON.stringify(body).includes(FOREIGN_VERSION.id), "the list held the other version")
    // The records of the allowed project are in the page — whole, even when they name a
    // node of the other project.
    assert.ok(JSON.stringify(body).includes(OWN_VERSION.id), "the list held no own version")
    assert.ok(JSON.stringify(body).includes(FOREIGN_AUDIT.id), "the list held no own report")
  } finally {
    await close()
  }
})

test("the stored record is not changed by the scope of a client", async () => {
  const { url, close } = await startService()
  try {
    const { status, body } = await readRecord(url, DEVELOPER.token, OWN_VERSION.id)
    assert.equal(status, 200)
    const record = body.value as RecordsSystemVersionRecord
    const ids = record.snapshot?.nodes.map((node) => node.id) ?? []
    assert.deepEqual(ids, [OWN_NODE, FOREIGN_NODE])
  } finally {
    await close()
  }
})
