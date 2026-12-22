import { readBenchmarkRecords, supportsBenchmarkRecords } from "./benchmark-reads.js"
import type { BenchmarkDeliveredRecord, BenchmarkReadRequest } from "./benchmark-reads.js"
import { RecordsClient } from "./client.js"
import type { RecordsDelivery } from "./client.js"
import { RecordsCapabilityError, RecordsUnavailableError } from "./errors.js"
import { openLocalRecords } from "./local-records.js"
import { BENCHMARK_RECORDS_CAPABILITY, PROMPT_VERSIONS_CAPABILITY } from "./protocol.js"
import { supportsPromptVersions } from "./prompt-model.js"
import {
  RECORDS_SERVICE_URL_ENV,
  recordsConnection,
  writeRecordsRecord,
} from "./records-connection.js"
import type { RecordsConnectionOptions } from "./records-connection.js"
import type { RecordsClientId } from "./access.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"
import type { RecordsServiceVersion } from "./service.js"

export type { BenchmarkDeliveredRecord, BenchmarkDelivery } from "./benchmark-reads.js"

/**
 * The read and the write of the benchmark records, as a client reaches them.
 *
 * A workspace with a service of the records reads and writes the benchmark records over
 * http, and a workspace without one keeps them in the local store of the workspace — and
 * a client that asks for the records of a run must not know which of the two answers it.
 * This module is that boundary: it opens the local store when no service is configured
 * and the client of the service when one is, and it answers the same way in both cases.
 *
 * The capability comes first: a peer that does not name `benchmarkRecordsV1` is an older
 * peer, and the boundary fails closed with a `schema_version` instead of reading records
 * that nobody can decode. A peer that cannot be reached is an outage, and that is
 * another failure again (SRQ-REQ-084).
 */

/** What a client asks for: one record by its id, or the records that match the filters. */
export interface BenchmarkRecordsQuery {
  /** Only the record of this id. */
  readonly id?: string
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
  /** Only the runs of this setup. */
  readonly setupId?: string
  /** Only the events of this run. */
  readonly runId?: string
  /** Only the records of this system version. */
  readonly systemVersionId?: string
}

/** The settings of the boundary of the benchmark records. */
export interface BenchmarkRecordsOptions extends RecordsConnectionOptions {
  /** The workspace the local store belongs to. */
  readonly workspaceRoot?: string
  /** The environment that names the local cache. */
  readonly env?: NodeJS.ProcessEnv
}

/**
 * The boundary of the benchmark records of one client.
 *
 * The boundary is closed when the client is done with it: the local store holds a file
 * that stays open until it is closed.
 */
export interface BenchmarkRecordsBoundary {
  /** The version of the interface of the peer. */
  version(): Promise<RecordsServiceVersion>
  /** Write one record into the records of the workspace. */
  put(record: RecordsRecord): Promise<RecordsDelivery>
  /** Read the benchmark records that match a question. */
  read(query: BenchmarkRecordsQuery): Promise<readonly BenchmarkDeliveredRecord[]>
  /** Close the boundary. */
  close(): void
}

/** The request of the reader, without the cursor — the cursor is the walk of the pages. */
function requestOf(query: BenchmarkRecordsQuery): BenchmarkReadRequest {
  return {
    ...(query.kind !== undefined ? { kind: query.kind } : {}),
    ...(query.system !== undefined ? { system: query.system } : {}),
    ...(query.name !== undefined ? { name: query.name } : {}),
    ...(query.promptId !== undefined ? { promptId: query.promptId } : {}),
    ...(query.version !== undefined ? { version: query.version } : {}),
    ...(query.profile !== undefined ? { profile: query.profile } : {}),
    ...(query.ide !== undefined ? { ide: query.ide } : {}),
    ...(query.setupId !== undefined ? { setupId: query.setupId } : {}),
    ...(query.runId !== undefined ? { runId: query.runId } : {}),
    ...(query.systemVersionId !== undefined ? { systemVersionId: query.systemVersionId } : {}),
  }
}

/**
 * Refuse a peer that cannot serve the benchmark records.
 *
 * The refusal is a `schema_version`: the peer is an older one, and that is an
 * incompatibility, never an outage (SRQ-REQ-084).
 */
function assertBenchmarkRecords(version: RecordsServiceVersion): void {
  if (supportsBenchmarkRecords(version)) return
  throw new RecordsCapabilityError(
    `the peer does not offer ${BENCHMARK_RECORDS_CAPABILITY}, so it cannot serve the benchmark records`,
  )
}

/**
 * Open the boundary of the benchmark records of a client.
 *
 * Without a service of the records the local store of the workspace is the place: the
 * same service, the same rules, only a file instead of a network.
 */
export async function openBenchmarkRecords(
  clientId: RecordsClientId,
  options: BenchmarkRecordsOptions = {},
): Promise<BenchmarkRecordsBoundary> {
  const workspaceRoot = options.workspaceRoot ?? process.cwd()
  const endpoint = options.endpoint ?? process.env[RECORDS_SERVICE_URL_ENV]
  if (!endpoint) {
    const local = await openLocalRecords({ workspaceRoot, clientId })
    return {
      version: async () => await local.service.version(),
      put: async (record) =>
        await writeRecordsRecord(clientId, record, { ...options, workspaceRoot }),
      read: async (query) => await readLocalRecords(local.service, local.access, query),
      close: () => local.close(),
    }
  }
  const connection = recordsConnection(clientId, options)
  if (connection === undefined) {
    throw new RecordsUnavailableError(
      "the records service is configured and the client has no access to it",
    )
  }
  const client = new RecordsClient({
    endpoint: connection.endpoint,
    access: connection.access,
  })
  return {
    version: async () => await client.version(),
    put: async (record) =>
      await writeRecordsRecord(clientId, record, { ...options, workspaceRoot }),
    read: async (query) => await readServiceRecords(client, query),
    close: () => {},
  }
}

/**
 * Read the benchmark records of the local store.
 *
 * The reading follows every cursor of every page, so the answer holds every record that
 * matches the question and not only the first page of them.
 */
async function readLocalRecords(
  service: Parameters<typeof readBenchmarkRecords>[0],
  access: Parameters<typeof readBenchmarkRecords>[1],
  query: BenchmarkRecordsQuery,
): Promise<readonly BenchmarkDeliveredRecord[]> {
  if (query.id !== undefined) {
    return [{ record: await service.getRecord(access, query.id), delivery: "stored", provisional: false }]
  }
  const request = requestOf(query)
  const found: BenchmarkDeliveredRecord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await readBenchmarkRecords(
      service,
      access,
      cursor === undefined ? request : { ...request, cursor },
    )
    found.push(...page.records)
    if (!page.hasMore || page.nextCursor === undefined) break
    cursor = page.nextCursor
  }
  return found
}

/**
 * Read the benchmark records of the service.
 *
 * The capability is checked before the first read: an older peer fails closed with a
 * `schema_version` instead of answering a page of records that nobody can decode.
 */
function assertPromptVersions(version: RecordsServiceVersion): void {
  if (supportsPromptVersions(version)) return
  throw new RecordsCapabilityError(
    `the peer does not offer ${PROMPT_VERSIONS_CAPABILITY}, so it cannot serve prompt versions`,
  )
}

function asksForPromptVersions(query: BenchmarkRecordsQuery): boolean {
  return (
    query.kind === "prompt-version" ||
    (query.id !== undefined && query.id.startsWith("prompt-version:")) ||
    query.name !== undefined ||
    query.promptId !== undefined ||
    query.version !== undefined ||
    query.profile !== undefined ||
    query.ide !== undefined
  )
}

async function readServiceRecords(
  client: RecordsClient,
  query: BenchmarkRecordsQuery,
): Promise<readonly BenchmarkDeliveredRecord[]> {
  const version = await client.version()
  assertBenchmarkRecords(version)
  if (asksForPromptVersions(query)) assertPromptVersions(version)
  if (query.id !== undefined) {
    return [{ record: await client.getRecord(query.id), delivery: "stored", provisional: false }]
  }
  const request = requestOf(query)
  const found: BenchmarkDeliveredRecord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await client.listBenchmarkRecords(
      cursor === undefined ? request : { ...request, cursor },
    )
    found.push(...page.records)
    if (!page.hasMore || page.nextCursor === undefined) break
    cursor = page.nextCursor
  }
  return found
}
