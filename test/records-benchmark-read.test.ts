import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, rmSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { RecordsService } from "../src/records/service.js"
import { RecordsClient } from "../src/records/client.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { openLocalRecords, localRecordsPath } from "../src/records/local-records.js"
import { writeRecordsRecord } from "../src/records/records-connection.js"
import { readBenchmarkRecords } from "../src/records/benchmark-reads.js"
import { BENCHMARK_RECORDS_CAPABILITY, RECORDS_PROTOCOL_VERSION } from "../src/records/protocol.js"
import {
  RecordsCapabilityError,
  RecordsNotFoundError,
  RecordsUnavailableError,
} from "../src/records/errors.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import { sampleSystemVersion, sampleSystemVersionOf } from "./records-samples.js"
import {
  BENCHHOUND,
  EXECUTION_KEYS,
  SCOPED_READER,
  RECORDER,
  UnavailableRecordsStore,
  eventsOf,
  makeWorkspace,
  runOf,
  serviceWith,
  setupOf,
  walkPages,
} from "./records-benchmark-read-fixture.js"

/**
 * The read side of the benchmark records.
 *
 * A reader asks for the runs of a setup, for the events of a run or for the records of a
 * system version, and it walks the pages while there are more. Every record of a page
 * carries the way it reached the store: a record the store holds is confirmed, and a
 * record that waits in the durable outbox is provisional (SRQ-REQ-084).
 *
 * The refusals live here as well: a parent that is not there is refused instead of
 * answered with a page of nothing, a peer that does not name the capability is an older
 * peer and not an outage, and a store that cannot be reached is never read as zero
 * trials.
 */

test("the runs of a setup come in pages through the service (WF-REQ-11)", async () => {
  const setup = setupOf("paged")
  const runs = [runOf(setup.id, EXECUTION_KEYS[0]), runOf(setup.id, EXECUTION_KEYS[1]), runOf(setup.id, EXECUTION_KEYS[2])]
  const service = await serviceWith([setup, ...runs])

  const ids = await walkPages((request) =>
    service.listRecords(BENCHHOUND, { setupId: setup.id, ...request }),
  )
  assert.deepEqual([...ids].sort(), runs.map((run) => run.id).sort())
  assert.equal(ids.length, 3, "the walk of the pages lost a run or named one twice")
})

test("the events of a run come in pages through the client over http", async () => {
  const setup = setupOf("paged-events")
  const run = runOf(setup.id, EXECUTION_KEYS[0])
  const events = eventsOf(run.id)
  const service = await serviceWith([setup, run, ...events])
  const server = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry([BENCHHOUND, RECORDER]),
  })
  try {
    const client = new RecordsClient({ endpoint: server.url, access: BENCHHOUND.token })
    const ids = await walkPages((request) => client.listRecords({ runId: run.id, ...request }))
    assert.deepEqual([...ids].sort(), events.map((event) => event.id).sort())
    assert.equal(ids.length, events.length, "the walk of the pages lost an event")
  } finally {
    await server.close()
  }
})

test("the local store and the service answer the same pages of the benchmark records", async () => {
  const setup = setupOf("parity")
  const runs = [runOf(setup.id, EXECUTION_KEYS[0]), runOf(setup.id, EXECUTION_KEYS[1])]
  const events = eventsOf(runs[0]!.id)
  const workspace = makeWorkspace("reqcoon-benchmark-parity-")
  try {
    await writeRecordsRecord("recorder", sampleSystemVersion(), { workspaceRoot: workspace })
    for (const record of [setup, ...runs, ...events]) {
      await writeRecordsRecord("benchhound", record, { workspaceRoot: workspace })
    }
    const local = await openLocalRecords({ workspaceRoot: workspace, clientId: "benchhound" })
    try {
      const localRuns = await readBenchmarkRecords(local.service, local.access, {
        setupId: setup.id,
        limit: 1,
      })
      const service = await serviceWith([setup, ...runs, ...events])
      const serviceRuns = await readBenchmarkRecords(service, BENCHHOUND, {
        setupId: setup.id,
        limit: 1,
      })
      assert.deepEqual(
        localRuns.records.map((entry) => entry.record.id),
        serviceRuns.records.map((entry) => entry.record.id),
      )
      assert.equal(localRuns.hasMore, serviceRuns.hasMore)
      assert.equal(localRuns.nextCursor, serviceRuns.nextCursor)
      assert.equal(
        serviceRuns.records.every((entry) => entry.delivery === "stored"),
        true,
      )
    } finally {
      local.close()
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the local store of an older version keeps its records and gains the filter of the benchmark records", async () => {
  const workspace = makeWorkspace("reqcoon-benchmark-migrate-")
  try {
    const path = localRecordsPath(workspace)
    mkdirSync(dirname(path), { recursive: true })
    const version = sampleSystemVersion()
    const old = new DatabaseSync(path)
    old.exec(`
      CREATE TABLE records (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        system TEXT,
        system_version_id TEXT,
        rev INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
    `)
    old
      .prepare("INSERT INTO records (id, kind, system, system_version_id, rev, payload) VALUES (?, ?, ?, ?, 1, ?)")
      .run(version.id, version.kind, "reqcoon", null, JSON.stringify(version))
    old.close()

    const local = await openLocalRecords({ workspaceRoot: workspace, clientId: "benchhound" })
    try {
      const kept = await local.service.listRecords(local.access, { kind: "system-version" })
      assert.deepEqual(
        kept.records.map((record) => record.id),
        [version.id],
        "the file of an older version lost its records",
      )

      const setup = setupOf("migrated")
      const run = runOf(setup.id, EXECUTION_KEYS[0])
      await local.service.putRecord(local.access, setup)
      await local.service.putRecord(local.access, run)
      const runs = await local.service.listRecords(local.access, { setupId: setup.id })
      assert.deepEqual(
        runs.records.map((record) => record.id),
        [run.id],
        "the filter of the benchmark records does not work in the file of an older version",
      )
    } finally {
      local.close()
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the scope of a client means the same in the local store and in the service", async () => {
  const workspace = makeWorkspace("reqcoon-benchmark-scope-")
  try {
    const sqlite = new SqliteRecordsStore(localRecordsPath(workspace))
    await sqlite.init()
    const memory = new MemoryRecordsStore()
    const own = sampleSystemVersion()
    const other = sampleSystemVersionOf({ system: "other" })
    const setupOwn = setupOf("own", own.id)
    const setupOther = setupOf("other", other.id)
    for (const record of [own, other, setupOwn, setupOther]) {
      await sqlite.put(record)
      await memory.put(record)
    }
    const scope = { systems: ["reqcoon"], systemVersionIds: [own.id] }
    const local = await sqlite.list({ kind: "benchmark-setup", limit: 10, ...scope })
    const service = await memory.list({ kind: "benchmark-setup", limit: 10, ...scope })
    assert.deepEqual(
      local.records.map((record) => record.id),
      service.records.map((record) => record.id),
      "the local store and the service mean the scope differently",
    )
    assert.deepEqual(
      local.records.map((record) => record.id),
      [setupOwn.id],
      "the scope let a record of another project into the page",
    )
    sqlite.close()
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a client that may not read the project of the parent is refused", async () => {
  const own = sampleSystemVersion()
  const other = sampleSystemVersionOf({ system: "other" })
  const setupOwn = setupOf("own", own.id)
  const setupOther = setupOf("other", other.id)
  const runOwn = runOf(setupOwn.id, EXECUTION_KEYS[0], own.id)
  const runOther = runOf(setupOther.id, EXECUTION_KEYS[1], other.id)
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  await service.putRecord(RECORDER, own)
  await service.putRecord(RECORDER, other)
  for (const record of [setupOwn, setupOther, runOwn, runOther]) {
    await service.putRecord(BENCHHOUND, record)
  }

  const mine = await service.listRecords(SCOPED_READER, { setupId: setupOwn.id })
  assert.deepEqual(
    mine.records.map((record) => record.id),
    [runOwn.id],
  )

  await assert.rejects(
    () => service.listRecords(SCOPED_READER, { setupId: setupOther.id }),
    RecordsNotFoundError,
    "the client read the runs of a setup of another project",
  )
  await assert.rejects(
    () => service.listRecords(SCOPED_READER, { runId: runOther.id }),
    RecordsNotFoundError,
    "the client read the events of a run of another project",
  )
})

test("a parent that is not there is refused, and not answered with a page of nothing", async () => {
  const service = await serviceWith([])
  const missing = "benchmark-setup:" + "a".repeat(64)
  await assert.rejects(
    () => service.listRecords(BENCHHOUND, { setupId: missing }),
    RecordsNotFoundError,
    "the service answered a page of nothing for a setup that is not there",
  )
  await assert.rejects(
    () => service.listRecords(BENCHHOUND, { runId: missing }),
    RecordsNotFoundError,
    "the service answered a page of nothing for a run that is not there",
  )
})

test("the service names the capability of the benchmark records", async () => {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const version = await service.version()
  assert.equal(
    version.capabilities.includes(BENCHMARK_RECORDS_CAPABILITY),
    true,
    "the service does not name the capability of the benchmark records",
  )
})

test("a peer that does not name the capability is an incompatibility, not an outage", async () => {
  const client = new RecordsClient({
    endpoint: "http://127.0.0.1:9/records",
    access: BENCHHOUND.token,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          value: {
            protocolVersion: RECORDS_PROTOCOL_VERSION,
            schemaVersion: 1,
            operations: ["version"],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  })
  await assert.rejects(
    () => client.listBenchmarkRecords(),
    RecordsCapabilityError,
    "the reader read the records of a peer that cannot serve them",
  )
  await assert.rejects(
    () => client.listBenchmarkRecords(),
    (error: unknown) => (error as { kind?: string }).kind === "schema_version",
    "the reader called an older peer an outage",
  )
})

test("a peer that cannot be reached is an outage, not an incompatibility", async () => {
  const client = new RecordsClient({
    endpoint: "http://127.0.0.1:9/records",
    access: BENCHHOUND.token,
    fetchImpl: async () => {
      throw new Error("the peer is not there")
    },
  })
  await assert.rejects(
    () => client.listBenchmarkRecords(),
    RecordsUnavailableError,
    "the reader called an outage an incompatibility",
  )
})

test("a store that cannot be reached is never read as zero trials", async () => {
  const service = new RecordsService({ store: new UnavailableRecordsStore() })
  await assert.rejects(
    () => service.listRecords(BENCHHOUND, { setupId: "benchmark-setup:" + "a".repeat(64) }),
    RecordsUnavailableError,
    "the service answered a page of nothing for a store that is not there",
  )
  await assert.rejects(
    () => readBenchmarkRecords(service, BENCHHOUND, { kind: "benchmark-run" }),
    RecordsUnavailableError,
    "the reader answered zero trials for a store that is not there",
  )
})
