import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import assert from "node:assert/strict"
import { RecordsService } from "../src/records/service.js"
import { RecordsUnavailableError } from "../src/records/errors.js"
import type { RecordsAccess } from "../src/records/access.js"
import type { RecordsRecord } from "../src/records/model.js"
import type {
  RecordsBenchmarkEvent,
  RecordsBenchmarkRunRecord,
  RecordsBenchmarkSetupRecord,
} from "../src/records/benchmark-model.js"
import type { RecordsHealth, RecordsPage, RecordsStore, RecordsStoredRecord } from "../src/records/store.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { sampleSystemVersion } from "./records-samples.js"
import {
  sampleBenchmarkAssessment,
  sampleBenchmarkEvidence,
  sampleBenchmarkResult,
  sampleBenchmarkRun,
  sampleBenchmarkSetup,
  sampleBenchmarkStart,
  sampleBenchmarkUsage,
} from "./records-benchmark-samples.js"
import { withBody } from "./records-benchmark-fixture.js"

/**
 * The fixtures of the read side of the benchmark records.
 *
 * Every store of a test lives in a directory of its own under /tmp, so that no test
 * touches the store of the machine and no production data is read or written.
 */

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

/** The access of the evaluator of a benchmark. */
export const BENCHHOUND: RecordsAccess = { clientId: "benchhound", token: "a-token" }
/** The access of the client that writes the versions of the systems. */
export const RECORDER: RecordsAccess = { clientId: "recorder", token: "a-token" }
/** The access of the client that may read only the project of reqcoon. */
export const SCOPED_READER: RecordsAccess = {
  clientId: "reader",
  token: "a-token",
  projects: ["reqcoon"],
}

/** A directory of its own, so that no test touches the store of the machine. */
export function makeWorkspace(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

/**
 * The keys of the executions of the runs.
 *
 * The contract names the key of an execution as a uuid, and two runs of one setup may not
 * share it.
 */
export const EXECUTION_KEYS = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
] as const

/** A setup with its own label, so that it has its own id. */
export function setupOf(label: string, systemVersionId?: string): RecordsBenchmarkSetupRecord {
  const setup = systemVersionId === undefined ? sampleBenchmarkSetup() : sampleBenchmarkSetup(systemVersionId)
  return withBody(setup, { label }) as RecordsBenchmarkSetupRecord
}

/** A run of a setup, with its own execution key. */
export function runOf(
  setupId: string,
  executionKey: string,
  systemVersionId?: string,
): RecordsBenchmarkRunRecord {
  const run = systemVersionId === undefined ? sampleBenchmarkRun(setupId) : sampleBenchmarkRun(setupId, systemVersionId)
  return withBody(run, { executionKey }) as RecordsBenchmarkRunRecord
}

/** The events of a run, in the order of the run. */
export function eventsOf(runId: string): readonly RecordsBenchmarkEvent[] {
  const start = sampleBenchmarkStart(runId)
  const usage = sampleBenchmarkUsage(runId)
  const evidence = sampleBenchmarkEvidence(runId)
  const result = sampleBenchmarkResult(runId)
  const assessment = sampleBenchmarkAssessment(runId, evidence.id)
  return [start, usage, evidence, result, assessment]
}

/** A service that holds the records — and the version they hang on. */
export async function serviceWith(records: readonly RecordsRecord[]): Promise<RecordsService> {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  await service.putRecord(RECORDER, sampleSystemVersion())
  for (const record of records) {
    await service.putRecord(BENCHHOUND, record)
  }
  return service
}

/** Walk the pages of a list and collect the ids of the records. */
export async function walkPages(
  list: (request: { limit: number; cursor?: string }) => Promise<{
    records: readonly { readonly id: string }[]
    hasMore: boolean
    nextCursor?: string
  }>,
): Promise<readonly string[]> {
  const ids: string[] = []
  let cursor: string | undefined
  for (let page = 0; page < 50; page += 1) {
    const answer = await list({ limit: 2, ...(cursor === undefined ? {} : { cursor }) })
    for (const record of answer.records) ids.push(record.id)
    if (!answer.hasMore) return ids
    assert.ok(answer.nextCursor, "the page says that there is more and names no cursor")
    cursor = answer.nextCursor
  }
  throw new Error("the walk of the pages did not end")
}

/** A store that cannot be reached. */
export class UnavailableRecordsStore implements RecordsStore {
  async init(): Promise<void> {}

  async health(): Promise<RecordsHealth> {
    return { ok: false, backend: "unavailable" }
  }

  async get(): Promise<RecordsStoredRecord | undefined> {
    throw new RecordsUnavailableError("the store of the records is not there")
  }

  async put(): Promise<RecordsStoredRecord> {
    throw new RecordsUnavailableError("the store of the records is not there")
  }

  async list(): Promise<RecordsPage> {
    throw new RecordsUnavailableError("the store of the records is not there")
  }
}
