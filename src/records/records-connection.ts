import { existsSync } from "node:fs"
import {
  loadRecordsAccessDirectoryIfAny,
  loadRecordsAccessFile,
  recordsAccessDirectory,
  recordsAccessFile,
} from "./access-config.js"
import type { RecordsAccessRegistry } from "./access-config.js"
import type { RecordsClientId } from "./access.js"
import { RecordsClient } from "./client.js"
import type { RecordsDelivery } from "./client.js"
import { RecordsError } from "./errors.js"
import { localRecordsPath, openLocalRecords, readLocalRecords } from "./local-records.js"
import {
  cacheRecords,
  offlineStore,
  queueRecord,
  readCachedRecords,
  readPendingRecords,
  replayQueuedRecords,
} from "./offline-cache.js"
import type { RecordsReplayGuard } from "./offline-cache.js"
import type { RecordsRecord } from "./model.js"
import { WRITER_CLIENT_BY_KIND } from "./records-sync.js"
import { readNeededRecords } from "./needed-records.js"
import type { HeldSystemVersions, ShownSystemVersions } from "./needed-records.js"
import {
  allRecords,
  groupRecords,
  unavailableRecords,
  type WorkspaceRecords,
} from "./workspace-records.js"
import type { CachedReqcoonStore } from "../store/sync.js"

/** The environment variable that names the service of the records. */
export const RECORDS_SERVICE_URL_ENV = "REQCOON_RECORDS_URL"

/** How long a call to the service may take. */
export const RECORDS_TIMEOUT_MS = 30_000

/** The way to the service of one client. */
export interface RecordsConnection {
  /** Where the service listens. */
  readonly endpoint: string
  /** The access of this client — it is never written to a log or a page. */
  readonly access: string
}

/** The settings of the way to the service. */
export interface RecordsConnectionOptions {
  /** Where the service listens — without it the environment is asked. */
  readonly endpoint?: string
  /** The directory with the access files — without it the home of the user is asked. */
  readonly directory?: string
  /** The file with the access of this client — one client, one file. */
  readonly accessFile?: string
  /** The access of this client — without it the access files are asked. */
  readonly access?: string
}

/**
 * The accesses of the clients: the file of one client, or the directory of them all.
 *
 * A client that is given a file of its own — such as a remote read-only bridge that
 * may not see the accesses of the others — reads that file alone.
 */
function loadAccesses(options: RecordsConnectionOptions): RecordsAccessRegistry | undefined {
  const file = options.accessFile ?? recordsAccessFile()
  if (file !== undefined && file.trim() !== "") return loadRecordsAccessFile(file)
  return loadRecordsAccessDirectoryIfAny(options.directory ?? recordsAccessDirectory())
}

/**
 * The token of a client, out of the access files — nothing when it has none.
 *
 * A client that is given its access does not read the files: the files may be broken,
 * and the access of the caller is the access of the client all the same.
 */
function accessTokenOf(
  clientId: RecordsClientId,
  options: RecordsConnectionOptions,
): string | undefined {
  return loadAccesses(options)?.access(clientId)?.token
}

/**
 * The way to the service of a client.
 *
 * The endpoint comes from the environment and the access from the file of the client: a
 * client without a file has no access and therefore no records. The access itself is
 * never written anywhere.
 */
export function recordsConnection(
  clientId: RecordsClientId,
  options: RecordsConnectionOptions = {},
): RecordsConnection | undefined {
  const endpoint = options.endpoint ?? process.env[RECORDS_SERVICE_URL_ENV]
  if (!endpoint) return undefined
  const access = options.access ?? accessTokenOf(clientId, options)
  if (!access) return undefined
  return { endpoint, access }
}

/** The settings of the reading of the records. */
export interface ReadRecordsOptions extends RecordsConnectionOptions {
  /** How long a call may take. */
  readonly timeoutMs?: number
  /** The fetch to use — the test uses its own. */
  readonly fetchImpl?: typeof fetch
  /** The workspace the local cache belongs to. */
  readonly workspaceRoot?: string
  /** The environment that names the local cache. */
  readonly env?: NodeJS.ProcessEnv
  /** The guard that holds a queued record back when it no longer fits. */
  readonly guard?: RecordsReplayGuard
  /**
   * The system versions the reader already has. Such a reader keeps its records in its own
   * memory and reads often, so its reading does not write the local cache.
   */
  readonly heldVersions?: HeldSystemVersions
  /** The system versions the reader shows beside the newest ones (`shownSystemVersions`). */
  readonly shownVersions?: ShownSystemVersions
}

/**
 * Read the records of the service as a client.
 *
 * A service that cannot be reached leaves the records unavailable — the client never
 * answers with an empty list and never falls back to a file. The one thing that may
 * answer instead is the local cache: it holds the records the service last gave us and the
 * writes that wait for it, so that the work continues while the service is away (D61).
 *
 * Without a service at all the local store of the workspace is the default: the records
 * live in `.reqcoon/records.db` and the client reads them there (Vision 2).
 */
export async function readRecordsAs(
  clientId: RecordsClientId,
  options: ReadRecordsOptions = {},
): Promise<WorkspaceRecords> {
  const endpoint = options.endpoint ?? process.env[RECORDS_SERVICE_URL_ENV]
  if (!endpoint) {
    // No service of the records is configured: the local store of the workspace is the
    // place of the records.
    return readLocalRecords(clientId, options)
  }
  let connection: RecordsConnection | undefined
  try {
    connection = recordsConnection(clientId, options)
  } catch (error) {
    // A broken access file is a fault of the setup, not of the service: the records are
    // unavailable and the reason says so. The message of the fault names the file, never
    // the access in it.
    return unavailableRecords(`the access files are broken: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!connection) {
    return readRecordsWithFallback({ ...options, reason: "no records service is configured" })
  }
  return readRecordsWithFallback({
    ...options,
    clientId,
    endpoint: connection.endpoint,
    access: connection.access,
  })
}

/** The settings of a reading that has the local cache behind it. */
export interface ReadRecordsFallbackOptions {
  /** Optional reader client id so outbox replay routes each record kind to its rightful writer. */
  readonly clientId?: RecordsClientId
  /** Optional access directory used to look up writer credentials during outbox replay. */
  readonly directory?: string
  /** Optional single-client access file; when set, records owned by other clients stay pending. */
  readonly accessFile?: string
  /** Where the service listens — without it the local cache answers. */
  readonly endpoint?: string
  /** The access of the client — without it the local cache answers. */
  readonly access?: string
  /** How long a call may take. */
  readonly timeoutMs?: number
  /** The fetch to use — the test uses its own. */
  readonly fetchImpl?: typeof fetch
  /** The workspace the local cache belongs to. */
  readonly workspaceRoot?: string
  /** The environment that names the local cache. */
  readonly env?: NodeJS.ProcessEnv
  /** Why the local cache answers instead of the service. */
  readonly reason?: string
  /** The guard that holds a queued record back when it no longer fits. */
  readonly guard?: RecordsReplayGuard
  /**
   * The system versions the reader already has. Such a reader keeps its records in its own
   * memory and reads often, so its reading does not write the local cache.
   */
  readonly heldVersions?: HeldSystemVersions
  /** The system versions the reader shows beside the newest ones (`shownSystemVersions`). */
  readonly shownVersions?: ShownSystemVersions
}

/**
 * Read the records of the service, with the local cache behind it.
 *
 * The service is the only place of the records. The cache is not a second place: it is the
 * snapshot of what the service last gave us and the durable outbox of the writes that
 * wait for it. While the service is away, the cache answers — and when the service
 * returns, the queued records are replayed into it.
 */
export async function readRecordsWithFallback(
  options: ReadRecordsFallbackOptions = {},
): Promise<WorkspaceRecords> {
  const store = offlineStore({
    workspaceRoot: options.workspaceRoot,
    ...(options.env ? { env: options.env } : {}),
  })
  if (!options.endpoint || !options.access) {
    return cachedRecords(store, options.reason ?? "no records service is configured")
  }
  const timeoutMs = options.timeoutMs ?? RECORDS_TIMEOUT_MS
  const makeClient = (access: string): RecordsClient =>
    new RecordsClient({
      endpoint: options.endpoint!,
      access,
      cache: store,
      timeoutMs,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    })
  const client = makeClient(options.access)
  const writerClients = new Map<RecordsClientId, RecordsClient | null>()
  if (options.clientId !== undefined) writerClients.set(options.clientId, client)
  const resolveWriterClient = (record: RecordsRecord): RecordsClient | undefined => {
    if (options.clientId === undefined) return client
    const writerId = WRITER_CLIENT_BY_KIND[record.kind]
    if (writerClients.has(writerId)) return writerClients.get(writerId) ?? undefined
    // Never deliver another role's queued record under a single-client reader token.
    if (options.accessFile !== undefined) {
      writerClients.set(writerId, null)
      return undefined
    }
    const writerConn = recordsConnection(writerId, {
      endpoint: options.endpoint,
      ...(options.directory === undefined ? {} : { directory: options.directory }),
    })
    const writerClient = writerConn ? makeClient(writerConn.access) : null
    writerClients.set(writerId, writerClient)
    return writerClient ?? undefined
  }
  // What waited in the outbox goes to the service first: each record is sent under its
  // rightful writer role, or skipped if this caller lacks that role's credential.
  await replayQueuedRecords(
    store,
    async (record) => {
      const writer = resolveWriterClient(record)
      if (!writer) return "skipped"
      return (await writer.putRecord(record)).outcome
    },
    options.guard,
  )
  const records = await readNeededRecords(
    { endpoint: options.endpoint, access: options.access, timeoutMs, fetchImpl: options.fetchImpl },
    { held: options.heldVersions, shown: options.shownVersions },
  )
  if (!records.available) {
    return cachedRecords(store, records.reason ?? "the records service cannot answer")
  }
  // The service answered: keep what it gave us, and let the service of the older plan
  // catch up with the records it holds.
  if (!options.heldVersions) cacheRecords(store, allRecords(records))
  await store.tryAutoSync()
  return records
}

/** The settings of a write of a record. */
export interface WriteRecordsOptions extends RecordsConnectionOptions {
  /** The workspace the local store belongs to. */
  readonly workspaceRoot?: string
  /** The environment that names the local cache. */
  readonly env?: NodeJS.ProcessEnv
}

/**
 * Write one record into the records of a workspace.
 *
 * A service of the records that is configured takes the record: it is the place of the
 * records, and the durable outbox of this checkout takes it when the service is away.
 * Without a service the local store of the workspace is the place — the same service,
 * the same rules, only a file instead of a network.
 */
export async function writeRecordsRecord(
  clientId: RecordsClientId,
  record: RecordsRecord,
  options: WriteRecordsOptions = {},
): Promise<RecordsDelivery> {
  const workspaceRoot = options.workspaceRoot ?? process.cwd()
  const endpoint = options.endpoint ?? process.env[RECORDS_SERVICE_URL_ENV]
  if (!endpoint) {
    const local = await openLocalRecords({ workspaceRoot, clientId })
    try {
      const result = await local.service.putRecord(local.access, record)
      return { outcome: result.outcome, record: result.record }
    } finally {
      local.close()
    }
  }
  const access = options.access ?? accessTokenOf(clientId, options)
  const cache = offlineStore({
    workspaceRoot,
    ...(options.env ? { env: options.env } : {}),
  })
  if (!access) {
    // A service is configured but this client has no access to it: the record waits in
    // the outbox of this checkout, where it stays until the access is there.
    queueRecord(cache, record)
    return { outcome: "queued", record }
  }
  const client = new RecordsClient({ endpoint, access, cache, workspaceRoot })
  const result = await client.putRecord(record)
  return { outcome: result.outcome, record: result.record }
}

/**
 * Whether at least one `system-version` record already exists for `system`.
 *
 * Uses a targeted `listRecords({ kind: "system-version", system, limit: 1 })` query
 * rather than downloading and caching the entire workspace store, keeping landing hooks
 * bounded in heap and bandwidth as record history grows.
 */
export async function hasStoredSystemVersion(
  clientId: RecordsClientId,
  system: string,
  options: ReadRecordsOptions = {},
): Promise<boolean> {
  const workspaceRoot = options.workspaceRoot ?? process.cwd()
  const cache = offlineStore({
    workspaceRoot,
    ...(options.env ? { env: options.env } : {}),
  })
  const hasSystem = (records: readonly RecordsRecord[]): boolean =>
    records.some((record) => record.kind === "system-version" && record.system === system)

  const endpoint = options.endpoint ?? process.env[RECORDS_SERVICE_URL_ENV]
  if (!endpoint) {
    if (existsSync(localRecordsPath(workspaceRoot))) {
      const local = await openLocalRecords({ workspaceRoot, clientId })
      try {
        const page = await local.service.listRecords(local.access, {
          kind: "system-version",
          system,
          limit: 1,
        })
        if (page.records.length > 0) return true
      } finally {
        local.close()
      }
    }
    return hasSystem(readCachedRecords(cache))
  }

  let connection: RecordsConnection | undefined
  try {
    connection = recordsConnection(clientId, options)
  } catch {
    return hasSystem(readCachedRecords(cache))
  }
  if (!connection) return hasSystem(readCachedRecords(cache))

  const client = new RecordsClient({
    endpoint: connection.endpoint,
    access: connection.access,
    cache,
    timeoutMs: options.timeoutMs ?? RECORDS_TIMEOUT_MS,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  })
  try {
    const page = await client.listRecords({ kind: "system-version", system, limit: 1 })
    if (page.records.length > 0) return true
    return hasSystem(readPendingRecords(cache))
  } catch (error) {
    if (error instanceof RecordsError) return hasSystem(readCachedRecords(cache))
    throw error
  }
}

/**
 * The records of the local cache, or the answer that there are none.
 *
 * A cache that holds nothing is not an empty list of records: the records stay
 * unavailable, and the reason says why.
 */
function cachedRecords(store: CachedReqcoonStore, reason: string): WorkspaceRecords {
  const records = readCachedRecords(store)
  if (records.length === 0) return unavailableRecords(reason)
  return { ...groupRecords(records), reason: `read from the local cache: ${reason}` }
}
