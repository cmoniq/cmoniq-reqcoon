import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { useTestCache } from "./cache-env.js"
import { RecordsClient } from "../src/records/client.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { openLocalRecords } from "../src/records/local-records.js"
import { writeRecordsRecord } from "../src/records/records-connection.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { makeRecordsToken } from "../src/records/access-config.js"
import type { RecordsAccess } from "../src/records/access.js"
import { RecordsService } from "../src/records/service.js"
import type { RecordsRecord } from "../src/records/model.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { sampleSystemVersion } from "./records-samples.js"
import {
  sampleBenchmarkEvents,
  sampleBenchmarkFixture,
} from "./records-benchmark-samples.js"

/**
 * The two ways a benchmark record reaches the store.
 *
 * The local store is the file of the workspace; the service is the door the clients of a
 * board use. Both hold the same rules, so both answer a delivery of the same record the
 * same way: the record is stored once and the second delivery changes nothing
 * (SRQ-REQ-083).
 */

/** A workspace of its own, so that no test touches the store of the machine. */
function makeWorkspace(): string {
  return mkdtempSync(join(tmpdir(), "reqcoon-benchmark-store-"))
}

/** The records of the fixture, in the order they are delivered. */
function fixtureRecords(): readonly RecordsRecord[] {
  const fixture = sampleBenchmarkFixture()
  return [fixture.setup, fixture.run, ...sampleBenchmarkEvents(fixture)]
}

test("the local store keeps one record when the same delivery comes again", async () => {
  const workspace = makeWorkspace()
  try {
    await writeRecordsRecord("recorder", sampleSystemVersion(), { workspaceRoot: workspace })

    for (const record of fixtureRecords()) {
      const written = await writeRecordsRecord("benchhound", record, {
        workspaceRoot: workspace,
      })
      assert.equal(written.outcome, "stored", "the local store took the record")
    }
    for (const record of fixtureRecords()) {
      const again = await writeRecordsRecord("benchhound", record, { workspaceRoot: workspace })
      assert.equal(again.outcome, "unchanged", "the second delivery changed the record")
    }

    const local = await openLocalRecords({ workspaceRoot: workspace, clientId: "benchhound" })
    try {
      const setups = await local.service.listRecords(local.access, {
        kind: "benchmark-setup",
        limit: 200,
      })
      const runs = await local.service.listRecords(local.access, {
        kind: "benchmark-run",
        limit: 200,
      })
      const events = await local.service.listRecords(local.access, {
        kind: "benchmark-event",
        limit: 200,
      })
      assert.equal(setups.records.length, 1, "the local store holds the setup once")
      assert.equal(runs.records.length, 1, "the local store holds the run once")
      assert.equal(events.records.length, 6, "the local store holds every event once")
    } finally {
      local.close()
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the service keeps one record when the same delivery comes again", async () => {
  useTestCache()
  const benchhound: RecordsAccess = { clientId: "benchhound", token: makeRecordsToken() }
  const recorder: RecordsAccess = { clientId: "recorder", token: makeRecordsToken() }
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const server = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry([benchhound, recorder]),
  })
  try {
    const client = new RecordsClient({ endpoint: server.url, access: benchhound.token })
    const versionClient = new RecordsClient({ endpoint: server.url, access: recorder.token })
    await versionClient.putRecord(sampleSystemVersion())

    for (const record of fixtureRecords()) {
      const written = await client.putRecord(record)
      assert.equal(written.outcome, "stored", "the service took the record")
    }
    for (const record of fixtureRecords()) {
      const again = await client.putRecord(record)
      assert.equal(again.outcome, "unchanged", "the second delivery changed the record")
    }

    const events = await client.listRecords({ kind: "benchmark-event", limit: 200 })
    assert.equal(events.records.length, 6, "the service holds every event once")
    const setups = await client.listRecords({ kind: "benchmark-setup", limit: 200 })
    assert.equal(setups.records.length, 1, "the service holds the setup once")
  } finally {
    await server.close()
  }
})
