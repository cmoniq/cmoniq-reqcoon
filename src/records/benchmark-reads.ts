import { BENCHMARK_RECORDS_CAPABILITY } from "./protocol.js"
import type { RecordsAccess } from "./access.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"
import type { RecordsListRequest } from "./list-request.js"
import type { RecordsService, RecordsServiceVersion } from "./service.js"
import type { RecordsPage } from "./store.js"

/**
 * The read side of the benchmark records (SRQ-REQ-084).
 *
 * A reader of a benchmark asks for the runs of a setup, for the events of a run or for
 * the records of a system version, and it walks the pages while there are more. Every
 * record of a page carries the way it reached the store: a record the store holds is
 * confirmed, and a record that still waits in the durable outbox is provisional — a
 * result that nobody confirmed yet is never shown as a final one.
 *
 * The same rules hold in the local store of the workspace and in the service over http:
 * the filters are the same, the pages are the same and the delivery of a record is the
 * same.
 */

/** How a benchmark record reached the store. */
export type BenchmarkDelivery = "stored" | "unchanged" | "queued"

/** One benchmark record with the way it reached the store. */
export interface BenchmarkDeliveredRecord {
  /** The record itself — the body the contract of benchhound names. */
  readonly record: RecordsRecord
  /** How the record reached the store. */
  readonly delivery: BenchmarkDelivery
  /**
   * Whether the record still waits for the service to confirm it.
   *
   * A record that waits is provisional: it is there, and it is not final.
   */
  readonly provisional: boolean
}

/** One page of the benchmark records. */
export interface BenchmarkRecordsPage {
  /**
   * The records of the page, in the order of their ids.
   *
   * The records the store confirmed come first in the order of their ids, and the
   * records that wait in the outbox are among them — a reader takes them out of the
   * page by their id, because a record that waits may be named on more than one page.
   */
  readonly records: readonly BenchmarkDeliveredRecord[]
  /** Whether more records may follow in the store — never false while records remain. */
  readonly hasMore: boolean
  /**
   * Where the next page starts.
   *
   * The cursor walks the store: it is the last id of the page the store gave. A record
   * that waits in the outbox does not move the cursor, so the walk never leaves a
   * confirmed record behind.
   */
  readonly nextCursor?: string
}

/** What a reader of the benchmark records asks for. */
export interface BenchmarkReadRequest {
  /** Only the runs of this setup. */
  readonly setupId?: string
  /** Only the events of this run. */
  readonly runId?: string
  /** Only the records of this system version. */
  readonly systemVersionId?: string
  /** Only the records of this kind. */
  readonly kind?: RecordsRecordKind
  /** Only the records of this system. */
  readonly system?: string
  /** Only the system versions with this canonical release name. */
  readonly name?: string
  /** Only the prompt versions with this prompt identifier. */
  readonly promptId?: string
  /** Only the prompt versions with this SemVer version. */
  readonly version?: string
  /** Only the prompt versions with this profile. */
  readonly profile?: string
  /** Only the prompt versions targeting this IDE. */
  readonly ide?: string
  /** How many records the page may hold. */
  readonly limit?: number
  /** Where the page starts. */
  readonly cursor?: string
}

/**
 * Whether a peer names the capability of the benchmark records.
 *
 * A peer that does not name it is an older peer: the reader fails closed and says that
 * the peer cannot serve the benchmark records. A peer that cannot be reached is an
 * outage, and the two are never the same answer.
 */
export function supportsBenchmarkRecords(version: RecordsServiceVersion): boolean {
  return (version.capabilities ?? []).includes(BENCHMARK_RECORDS_CAPABILITY)
}

/** The list request the reader sends to the service. */
export function benchmarkListRequest(request: BenchmarkReadRequest): RecordsListRequest {
  return {
    ...(request.kind !== undefined ? { kind: request.kind } : {}),
    ...(request.system ? { system: request.system } : {}),
    ...(request.name ? { name: request.name } : {}),
    ...(request.promptId ? { promptId: request.promptId } : {}),
    ...(request.version ? { version: request.version } : {}),
    ...(request.profile ? { profile: request.profile } : {}),
    ...(request.ide ? { ide: request.ide } : {}),
    ...(request.systemVersionId ? { systemVersionId: request.systemVersionId } : {}),
    ...(request.setupId ? { setupId: request.setupId } : {}),
    ...(request.runId ? { runId: request.runId } : {}),
    ...(request.limit !== undefined ? { limit: request.limit } : {}),
    ...(request.cursor ? { cursor: request.cursor } : {}),
  }
}

/**
 * Whether a record belongs to what the reader asked for.
 *
 * The filters of the contract are the filters of the store: a setup selects the runs
 * that carry it and a run selects the events that carry it, because only a run carries a
 * setup and only an event carries a run.
 */
export function matchesBenchmarkRequest(
  record: RecordsRecord,
  request: BenchmarkReadRequest,
): boolean {
  if (request.kind !== undefined && record.kind !== request.kind) return false
  if (request.systemVersionId !== undefined) {
    const versionId = "systemVersionId" in record ? record.systemVersionId : undefined
    if (versionId !== request.systemVersionId) return false
  }
  if (request.setupId !== undefined) {
    const setupId = "setupId" in record ? record.setupId : undefined
    if (setupId !== request.setupId) return false
  }
  if (request.runId !== undefined) {
    const runId = "runId" in record ? record.runId : undefined
    if (runId !== request.runId) return false
  }
  if (request.system !== undefined) {
    const system = "system" in record ? record.system : undefined
    if (system !== request.system) return false
  }
  if (request.name !== undefined) {
    const name = "name" in record ? record.name : undefined
    if (name !== request.name) return false
  }
  if (request.promptId !== undefined) {
    const promptId = "promptId" in record ? record.promptId : undefined
    if (promptId !== request.promptId) return false
  }
  if (request.version !== undefined) {
    const version = "version" in record ? record.version : undefined
    if (version !== request.version) return false
  }
  if (request.profile !== undefined) {
    const profile = "profile" in record ? record.profile : undefined
    if (profile !== request.profile) return false
  }
  if (request.ide !== undefined) {
    const ide = "ide" in record ? record.ide : undefined
    if (ide !== request.ide) return false
  }
  return true
}

/**
 * The projection of a page of the benchmark records.
 *
 * The confirmed records come with the delivery `stored`, and the records that wait in
 * the outbox come with the delivery `queued` and are provisional. The page of the store
 * keeps its cursor: the walk over the pages never leaves a confirmed record behind.
 */
export function projectBenchmarkRecords(
  page: RecordsPage,
  request: BenchmarkReadRequest,
  pending: readonly RecordsRecord[] = [],
): BenchmarkRecordsPage {
  const confirmed = page.records.map(
    (record): BenchmarkDeliveredRecord => ({
      record,
      delivery: "stored",
      provisional: false,
    }),
  )
  const inPage = new Set(page.records.map((record) => record.id))
  const waiting = pending
    .filter((record) => matchesBenchmarkRequest(record, request))
    .filter((record) => !inPage.has(record.id))
    .map(
      (record): BenchmarkDeliveredRecord => ({
        record,
        delivery: "queued",
        provisional: true,
      }),
    )
  const records = [...confirmed, ...waiting].sort((left, right) =>
    left.record.id.localeCompare(right.record.id),
  )
  return {
    records,
    hasMore: page.hasMore,
    ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
  }
}

/**
 * Read one page of the benchmark records out of a service.
 *
 * The service is the one that knows the rights of the caller: a record of a project the
 * caller may not read is not in the page, and a parent that is not there is refused
 * instead of answered with a page of nothing.
 */
export async function readBenchmarkRecords(
  service: RecordsService,
  access: RecordsAccess,
  request: BenchmarkReadRequest = {},
): Promise<BenchmarkRecordsPage> {
  const page = await service.listRecords(access, benchmarkListRequest(request))
  return projectBenchmarkRecords(page, request)
}
