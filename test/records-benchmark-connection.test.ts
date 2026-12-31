import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { createServer } from "node:http"
import { openBenchmarkRecords } from "../src/records/benchmark-connection.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { writeRecordsRecord } from "../src/records/records-connection.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { RecordsCapabilityError } from "../src/records/errors.js"
import { BENCHMARK_RECORDS_CAPABILITY } from "../src/records/protocol.js"
import { sampleSystemVersion } from "./records-samples.js"
import {
  BENCHHOUND,
  EXECUTION_KEYS,
  RECORDER,
  eventsOf,
  makeWorkspace,
  runOf,
  serviceWith,
  setupOf,
} from "./records-benchmark-read-fixture.js"

/**
 * The boundary of the benchmark records.
 *
 * A client of the records reaches the benchmark records through one boundary: the local store
 * of the workspace when no service is configured, and the service over http when one is. The
 * two answer the same, and a peer that cannot serve the benchmark records fails closed
 * instead of answering a page of records that nobody can decode (SRQ-REQ-084).
 */

test("the boundary reads the benchmark records of the local store of a workspace (WF-REQ-11)", async () => {
  const setup = setupOf("boundary-local")
  const run = runOf(setup.id, EXECUTION_KEYS[0])
  const events = eventsOf(run.id)
  const workspace = makeWorkspace("reqcoon-benchmark-boundary-")
  try {
    await writeRecordsRecord("recorder", sampleSystemVersion(), { workspaceRoot: workspace })
    for (const record of [setup, run, ...events]) {
      await writeRecordsRecord("benchhound", record, { workspaceRoot: workspace })
    }
    const boundary = await openBenchmarkRecords("benchhound", { workspaceRoot: workspace })
    try {
      const version = await boundary.version()
      assert.equal(
        version.capabilities.includes(BENCHMARK_RECORDS_CAPABILITY),
        true,
        "the local store does not name the capability of the benchmark records",
      )
      const found = await boundary.read({ id: setup.id })
      assert.deepEqual(
        found.map((delivered) => delivered.record.id),
        [setup.id],
      )
      assert.equal(found[0]?.delivery, "stored")
      const ofRun = await boundary.read({ runId: run.id })
      assert.deepEqual(
        ofRun.map((delivered) => delivered.record.id).sort(),
        events.map((event) => event.id).sort(),
      )
    } finally {
      boundary.close()
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the boundary answers the same in the local store and in the service", async () => {
  const setup = setupOf("boundary-parity")
  const run = runOf(setup.id, EXECUTION_KEYS[1])
  const events = eventsOf(run.id)
  const workspace = makeWorkspace("reqcoon-benchmark-boundary-parity-")
  try {
    await writeRecordsRecord("recorder", sampleSystemVersion(), { workspaceRoot: workspace })
    for (const record of [setup, run, ...events]) {
      await writeRecordsRecord("benchhound", record, { workspaceRoot: workspace })
    }
    const local = await openBenchmarkRecords("benchhound", { workspaceRoot: workspace })
    const service = await serviceWith([setup, run, ...events])
    const server = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([BENCHHOUND, RECORDER]),
    })
    try {
      const remote = await openBenchmarkRecords("benchhound", {
        endpoint: server.url,
        access: BENCHHOUND.token,
      })
      const fromLocal = await local.read({ runId: run.id })
      const fromService = await remote.read({ runId: run.id })
      assert.deepEqual(
        fromLocal.map((delivered) => delivered.record.id).sort(),
        fromService.map((delivered) => delivered.record.id).sort(),
        "the local store and the service answer the boundary differently",
      )
    } finally {
      await server.close()
      local.close()
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a peer that does not name the capability fails the boundary closed", async () => {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" })
    response.end(
      JSON.stringify({
        ok: true,
        value: {
          protocolVersion: 1,
          schemaVersion: 1,
          operations: ["version", "listRecords"],
          capabilities: [],
        },
      }),
    )
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
  try {
    const address = server.address()
    const port = typeof address === "object" && address !== null ? address.port : 0
    const boundary = await openBenchmarkRecords("benchhound", {
      endpoint: `http://127.0.0.1:${port}`,
      access: BENCHHOUND.token,
    })
    await assert.rejects(
      () => boundary.read({ kind: "benchmark-run" }),
      RecordsCapabilityError,
      "the boundary read the records of a peer that cannot serve them",
    )
    await assert.rejects(
      () => boundary.read({ id: "benchmark-run:" + "a".repeat(64) }),
      (error: unknown) => (error as { kind?: string }).kind === "schema_version",
      "the boundary called an older peer an outage",
    )
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
