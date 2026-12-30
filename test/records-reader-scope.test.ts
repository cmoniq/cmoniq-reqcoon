import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RecordsService } from "../src/records/service.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { readWorkspaceRecords } from "../src/records/workspace-records.js"
import { reqcoonCheckDrift } from "../src/bridge/readonly-bridge.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS, sampleSystemVersion } from "./records-samples.js"
import { RECORDS_SCHEMA_VERSION, expectedRecordId } from "../src/records/model.js"
import type { RecordsAuditReportRecord, RecordsSystemVersionRecord } from "../src/records/model.js"
import { RecordsClient } from "../src/records/client.js"

/**
 * What a scoped reader may see of the report of an audit.
 *
 * The project limit decides which records a scoped reader may read: the records of the
 * projects it is allowed to read. A record that it may read is read whole — its nodes,
 * its links, its differences and their texts. The nodes that another project holds, and
 * the nodes that no project holds, are part of the record it may read.
 *
 * The record that is stored stays exactly as it was written.
 *
 * The tests speak to the service over HTTP, because that is the face a client uses.
 */

/** The node of the project of the scoped reader. */
const OWN_NODE = "SRQ-REQ-001"
/** The node of another project. */
const FOREIGN_NODE = "SRQ-OTHER-001"
/** The node that no project holds — its project is unknown. */
const UNKNOWN_NODE = "SRQ-GHOST-001"

/** The version of the project of the scoped reader, with its snapshot. */
function ownVersion(): RecordsSystemVersionRecord {
  return sampleSystemVersion()
}

/** The version of another project, with a node of its own in the snapshot. */
function foreignVersion(): RecordsSystemVersionRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system: "otherproject",
    commits: [{ repository: "otherproject", commit: "2".repeat(40) }],
    snapshot: {
      nodes: [
        {
          id: FOREIGN_NODE,
          kind: "requirement",
          hash: "b".repeat(64),
          text: "The other project has rules of its own.",
        },
      ],
    },
  }
  return { ...content, id: expectedRecordId(content) }
}

/**
 * The report of an audit that found three differences.
 *
 * The first names a node of the reader's project. The second names a node of another
 * project and the third a node that no project holds: all three are part of the record
 * that the reader may read, and all three differences reach it with their evidence.
 */
function auditReport(): RecordsAuditReportRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId: ownVersion().id,
    startNode: OWN_NODE,
    nodes: [
      { id: OWN_NODE, kind: "requirement", hash: "a".repeat(64) },
      { id: UNKNOWN_NODE, kind: "requirement", hash: "c".repeat(64) },
    ],
    result: "drifted" as const,
    confidence: 70,
    evidence: `The requirement and the code do not fit together; ${FOREIGN_NODE} belongs to another project.`,
    differences: [
      {
        evidence: "The code does not do what the requirement says.",
        nodes: [OWN_NODE],
      },
      {
        evidence: `The file of ${FOREIGN_NODE} does not belong to this project.`,
        nodes: [FOREIGN_NODE],
      },
      {
        evidence: `The node ${UNKNOWN_NODE} is not known to any project.`,
        nodes: [UNKNOWN_NODE],
      },
    ],
    auditor: "reqoncile",
    auditedAt: "2026-12-01T10:00:00Z",
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The service with its store and the accesses of the clients. */
async function startService(): Promise<{
  url: string
  asReader: RecordsClient
  asDeveloper: RecordsClient
  close: () => Promise<void>
}> {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const server = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
  })
  const client = (token: string): RecordsClient =>
    new RecordsClient({ endpoint: server.url, access: token })
  // The versions are written by the recorder, the report by reqoncile.
  await client(SAMPLE_ACCESS.recorder.token).putRecord(ownVersion())
  await client(SAMPLE_ACCESS.recorder.token).putRecord(foreignVersion())
  await client(SAMPLE_ACCESS.reqoncile.token).putRecord(auditReport())
  return {
    url: server.url,
    asReader: client(SAMPLE_ACCESS.reader.token),
    asDeveloper: client(SAMPLE_ACCESS.developer.token),
    close: () => server.close(),
  }
}

test("the differences of an audit report are whole for a scoped reader", async () => {
  const { asReader, close } = await startService()
  try {
    const record = (await asReader.getRecord(auditReport().id)) as RecordsAuditReportRecord
    assert.equal(record.differences.length, 3, "every difference keeps its place")
    assert.deepEqual(record.differences[0].nodes, [OWN_NODE])
    assert.deepEqual(record.differences[1].nodes, [FOREIGN_NODE], "the node of another project stays")
    assert.deepEqual(record.differences[2].nodes, [UNKNOWN_NODE], "the node without a project stays")
    const text = JSON.stringify(record)
    assert.ok(text.includes(FOREIGN_NODE), "the report names the node of the other project")
    assert.ok(text.includes(UNKNOWN_NODE), "the report names the node without a project")
    assert.ok(!text.includes("[hidden]"), "nothing is hidden in the report")
    assert.equal(record.nodes.length, 2, "the node without a project stays in the list of the nodes")
    assert.equal(record.evidence, auditReport().evidence, "the prose of the report stays")
  } finally {
    await close()
  }
})

test("the stored record of an audit stays exactly as it was written", async () => {
  const { asDeveloper, close } = await startService()
  try {
    const record = (await asDeveloper.getRecord(auditReport().id)) as RecordsAuditReportRecord
    assert.deepEqual(record.differences, auditReport().differences)
    assert.equal(record.evidence, auditReport().evidence)
    assert.equal(record.nodes.length, 2)
  } finally {
    await close()
  }
})

test("a record of a project that the scoped reader may not read is still refused", async () => {
  const { asReader, close } = await startService()
  try {
    await assert.rejects(
      () => asReader.getRecord(foreignVersion().id),
      (error: unknown) =>
        error instanceof Error && error.message.includes("the record does not exist"),
      "scoped reader read a record of another project",
    )
  } finally {
    await close()
  }
})

test("the bridge shows a scoped reader the whole content of the differences", async () => {
  const { url, close } = await startService()
  const workspace = mkdtempSync(join(tmpdir(), "reqcoon-bridge-scope-"))
  try {
    const records = await readWorkspaceRecords({
      endpoint: url,
      access: SAMPLE_ACCESS.reader.token,
    })
    assert.equal(records.available, true)
    const answer = reqcoonCheckDrift({ workspaceRoot: workspace, records, allowProjects: ["reqcoon"] })
    const text = JSON.stringify(answer)
    assert.ok(text.includes(FOREIGN_NODE), "the answer names the node of the other project")
    assert.ok(text.includes(UNKNOWN_NODE), "the answer names the node without a project")
    assert.ok(!text.includes("[hidden]"), "nothing is hidden in the answer")
    assert.ok(answer.totalIncidents > 0, "the differences of the scoped reader are not empty")
  } finally {
    rmSync(workspace, { recursive: true, force: true })
    await close()
  }
})
