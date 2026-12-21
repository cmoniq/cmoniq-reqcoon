import { RecordsService } from "../src/records/service.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { expectedRecordId } from "../src/records/model.js"
import type { RecordsRecord, RecordsRecordContent } from "../src/records/model.js"
import type { RecordsAccess } from "../src/records/access.js"
import { sampleSystemVersion } from "./records-samples.js"

/**
 * The service of the tests of the benchmark records.
 *
 * The service holds the records in the memory and the version of the system is there
 * before the benchmark records: a benchmark record names a version, and a version that
 * nobody stored is a record that points at nothing.
 */

/** The access of the evaluator of a benchmark. */
export const BENCHHOUND_ACCESS: RecordsAccess = { clientId: "benchhound", token: "a-token" }

/** The access of the client that writes the versions of the systems. */
export const RECORDER_ACCESS: RecordsAccess = { clientId: "recorder", token: "a-token" }

/** The service of a test, with the version of the system in it. */
export async function startService(): Promise<RecordsService> {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  await service.putRecord(RECORDER_ACCESS, sampleSystemVersion())
  return service
}

/** The records of a kind the service holds. */
export async function recordsOfKind(
  service: RecordsService,
  kind: string,
): Promise<readonly RecordsRecord[]> {
  const page = await service.listRecords(BENCHHOUND_ACCESS, { kind: kind as never, limit: 200 })
  return page.records
}

/**
 * The same record with another moment.
 *
 * The id of a record is the hash of its body, so a record that says something else has
 * another id. A delivery that contradicts one that is stored is a new record that claims
 * the same key of the run.
 */
export function withMoment(record: RecordsRecord, at: string): RecordsRecord {
  return withBody(record, { at })
}

/** The same record with other fields — and the id that belongs to them. */
export function withBody(record: RecordsRecord, fields: Record<string, unknown>): RecordsRecord {
  const { id: _id, ...body } = record
  const content = { ...body, ...fields }
  return { ...content, id: expectedRecordId(content as RecordsRecordContent) } as RecordsRecord
}
