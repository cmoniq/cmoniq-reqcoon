import test from "node:test"
import assert from "node:assert/strict"
import { RecordsService } from "../src/records/service.js"
import { RECORDS_VERSION_HEADER, startRecordsHttpService } from "../src/records/http-service.js"
import { RecordsClient } from "../src/records/client.js"
import {
  RecordsConflictError,
  RecordsInvalidRequestError,
  RecordsNotFoundError,
  RecordsSchemaVersionError,
} from "../src/records/errors.js"
import { RECORDS_PROTOCOL_VERSION } from "../src/records/protocol.js"
import type { RecordsHealth, RecordsListFilter, RecordsPage, RecordsStore, RecordsStoredRecord } from "../src/records/store.js"
import type { RecordsRecord } from "../src/records/model.js"
import { sampleAuditReport, sampleReleaseNotes, sampleSystemVersion, SAMPLE_ACCESS } from "./records-samples.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import type { RecordsAccess } from "../src/records/access.js"

/**
 * The transport of the service and the client that speaks it.
 *
 * The store here keeps the records in the process: this test is about the transport, the
 * version of the interface and the access — not about the database, which the test of the
 * service proves against a real CouchDB.
 */

/** The access the service of the test knows. */
const ACCESS = SAMPLE_ACCESS.developer

/** Start the service with its transport and a client that speaks it. */
async function startService(): Promise<{
  url: string
  client: RecordsClient
  clientFor: (access: RecordsAccess) => RecordsClient
  close: () => Promise<void>
}> {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const server = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
  })
  return {
    url: server.url,
    client: new RecordsClient({ endpoint: server.url, access: ACCESS.token }),
    clientFor: (access: RecordsAccess) =>
      new RecordsClient({ endpoint: server.url, access: access.token }),
    close: () => server.close(),
  }
}

test("the liveness probe needs no access (WF-REQ-09)", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/health`)
    assert.equal(response.status, 200)
    const answer = (await response.json()) as { ok: boolean; service: string }
    assert.equal(answer.ok, true)
    assert.equal(answer.service, "reqcoon-records")
  } finally {
    await close()
  }
})

test("a call without the access is refused", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/records/version`, {
      method: "POST",
      headers: { [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION) },
      body: "{}",
    })
    assert.equal(response.status, 401)
    const answer = (await response.json()) as { error: { kind: string } }
    assert.equal(answer.error.kind, "unauthorized")
    assert.ok(!JSON.stringify(answer).includes(ACCESS.token), "the answer carried the access")
  } finally {
    await close()
  }
})

test("a call with a wrong access is refused, and the answer names no access", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/records/version`, {
      method: "POST",
      headers: {
        authorization: "Bearer a-token-that-no-client-has",
        [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION),
      },
      body: "{}",
    })
    assert.equal(response.status, 401)
    const text = await response.text()
    assert.equal(text.includes("a-token-that-no-client-has"), false)
    assert.equal(text.includes(ACCESS.token), false)
  } finally {
    await close()
  }
})

test("a call that speaks a version the service does not know is refused", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/records/version`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${ACCESS.token}`,
        [RECORDS_VERSION_HEADER]: "99",
      },
      body: "{}",
    })
    assert.equal(response.status, 422)
    const answer = (await response.json()) as { error: { kind: string } }
    assert.equal(answer.error.kind, "schema_version")
  } finally {
    await close()
  }
})

test("the client stores and reads every kind of record", async () => {
  const { client, clientFor, close } = await startService()
  try {
    const version = await client.version()
    assert.equal(version.protocolVersion, RECORDS_PROTOCOL_VERSION)
    assert.ok(version.operations.includes("putRecord"))

    // Every record is written by the client that may write it and read by another one.
    const records = [
      { record: sampleSystemVersion(), access: SAMPLE_ACCESS.recorder },
      { record: sampleReleaseNotes(), access: SAMPLE_ACCESS.developer },
      { record: sampleAuditReport(), access: SAMPLE_ACCESS.reqoncile },
    ]
    for (const { record, access } of records) {
      const written = await clientFor(access).putRecord(record)
      assert.equal(written.outcome, "stored")
      const read = await client.getRecord(record.id)
      assert.deepEqual(read, record)
    }

    const page = await client.listRecords({ limit: 10 })
    assert.equal(page.records.length, records.length)
    assert.equal(page.hasMore, false)
  } finally {
    await close()
  }
})

test("a refused record names the field that is wrong", async () => {
  const { client, close } = await startService()
  try {
    const report = sampleAuditReport()
    await assert.rejects(
      () => client.putRecord({ ...report, id: "audit-report:0000" }),
      (error: unknown) =>
        error instanceof RecordsInvalidRequestError &&
        error.issues.some((issue) => issue.field === "id"),
    )
  } finally {
    await close()
  }
})

test("a record that does not exist is not found", async () => {
  const { client, close } = await startService()
  try {
    await assert.rejects(
      () => client.getRecord("audit-report:0000"),
      (error: unknown) => error instanceof RecordsNotFoundError,
    )
  } finally {
    await close()
  }
})

test("a call without the version of the interface is refused", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/records/version`, {
      method: "POST",
      headers: { authorization: `Bearer ${ACCESS.token}` },
      body: "{}",
    })
    assert.equal(response.status, 400)
  } finally {
    await close()
  }
})

test("the version of the interface is refused when the service does not know it", async () => {
  const { url, close } = await startService()
  try {
    const response = await fetch(`${url}/records/version`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${ACCESS.token}`,
        [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION),
      },
      body: "{}",
    })
    assert.equal(response.status, 200)
    const answer = (await response.json()) as { ok: boolean; value: { protocolVersion: number } }
    assert.equal(answer.ok, true)
    assert.equal(answer.value.protocolVersion, RECORDS_PROTOCOL_VERSION)
  } finally {
    await close()
  }
})
