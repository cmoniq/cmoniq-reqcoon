import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { useTestCache } from "./cache-env.js"
import { RecordsClient } from "../src/records/client.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { offlineStore, queueRecord, replayQueuedRecords } from "../src/records/offline-cache.js"
import { recordsAccessRegistry, makeRecordsToken } from "../src/records/access-config.js"
import { REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"
import type { RecordsAccess } from "../src/records/access.js"
import {
  BENCHHOUND,
  EXECUTION_KEYS,
  eventsOf,
  makeWorkspace,
  runOf,
  serviceWith,
  setupOf,
} from "./records-benchmark-read-fixture.js"

/**
 * The outage of the service and the replay of what waited for it.
 *
 * The records that wait in the durable outbox are replayed in the order of their
 * parents: the setup before its run, the run before its events. A record that waits is
 * provisional, and the same record is confirmed after the replay (SRQ-REQ-084).
 */

test("a record that waits in the outbox is provisional, and the same record is confirmed after the replay (WF-REQ-11)", async () => {
  useTestCache()
  const workspace = makeWorkspace("reqcoon-benchmark-provisional-")
  const cacheRoot = makeWorkspace("reqcoon-benchmark-provisional-cache-")
  const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
  try {
    const setup = setupOf("provisional")
    const run = runOf(setup.id, EXECUTION_KEYS[0])
    const events = eventsOf(run.id)
    const store = offlineStore({ workspaceRoot: workspace, env })
    for (const record of [setup, run, ...events]) {
      queueRecord(store, record)
    }

    const service = await serviceWith([])
    const benchhound: RecordsAccess = { clientId: "benchhound", token: makeRecordsToken() }
    const server = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([
        benchhound,
        { clientId: "recorder", token: makeRecordsToken() },
      ]),
    })
    try {
      const client = new RecordsClient({
        endpoint: server.url,
        access: benchhound.token,
        cache: store,
      })
      const before = await client.listBenchmarkRecords({ kind: "benchmark-setup" })
      assert.equal(before.records.length, 1, "the record that waits was not shown")
      assert.equal(before.records[0]?.delivery, "queued")
      assert.equal(before.records[0]?.provisional, true, "the record that waits is not provisional")
      const beforeIds = before.records.map((entry) => entry.record.id)

      const replay = await replayQueuedRecords(store, async (record) => {
        const written = await client.putRecord(record)
        return written.outcome
      })
      assert.equal(replay.written, 1 + 1 + events.length, "the replay did not deliver every record")
      assert.equal(replay.parked, 0, "the replay parked a record of the run")

      const after = await client.listBenchmarkRecords({ kind: "benchmark-setup" })
      assert.deepEqual(
        after.records.map((entry) => entry.record.id),
        beforeIds,
        "the replay changed the identity of the record",
      )
      assert.equal(after.records[0]?.delivery, "stored")
      assert.equal(after.records[0]?.provisional, false, "the confirmed record is still provisional")
    } finally {
      await server.close()
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
    rmSync(cacheRoot, { recursive: true, force: true })
  }
})

test("the replay of an outage delivers the setup before the run and the run before its events", async () => {
  useTestCache()
  const workspace = makeWorkspace("reqcoon-benchmark-replay-")
  const cacheRoot = makeWorkspace("reqcoon-benchmark-replay-cache-")
  const env = { [REQCOON_CACHE_DIR_ENV]: cacheRoot }
  try {
    const setup = setupOf("replayed")
    const run = runOf(setup.id, EXECUTION_KEYS[0])
    const events = eventsOf(run.id)
    const store = offlineStore({ workspaceRoot: workspace, env })
    // The outage: the events were queued before the run and the setup.
    for (const record of [...events, run, setup]) {
      queueRecord(store, record)
    }

    const service = await serviceWith([])
    const delivered: string[] = []
    const replay = await replayQueuedRecords(store, async (record) => {
      delivered.push(record.id)
      await service.putRecord(BENCHHOUND, record)
      return "stored"
    })
    assert.equal(replay.written, 1 + 1 + events.length, "the replay did not deliver every record")
    assert.equal(replay.parked, 0, "the replay parked a record of the run")
    assert.deepEqual(
      delivered,
      [setup.id, run.id, ...events.map((event) => event.id)],
      "the replay did not deliver the parents before their children",
    )
  } finally {
    rmSync(workspace, { recursive: true, force: true })
    rmSync(cacheRoot, { recursive: true, force: true })
  }
})
