import type { RecordsClientId } from "./access.js"
import { RecordsClient } from "./client.js"
import type { RecordsPutOutcome } from "./client.js"
import { offlineStore, replayQueuedRecords } from "./offline-cache.js"
import type { RecordsReplayGuard } from "./offline-cache.js"
import { recordsConnection } from "./records-connection.js"
import type { RecordsConnection } from "./records-connection.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"
import { collectPendingAcross, RECORDS_COLLECTION } from "../store/offline/outbox.js"
import type { CachedReqcoonStore } from "../store/sync.js"

/**
 * The client role that holds write rights for each kind of record.
 *
 * The service enforces rights per client (SRQ-REQ-061), so `reqcoon sync` must deliver
 * queued audit reports as `reqoncile`, system versions as `recorder`, and human reviews
 * or decisions as `developer` instead of sending every record as `developer`.
 * The benchmark records are delivered as `benchhound`, the only client that holds their right.
 */
export const WRITER_CLIENT_BY_KIND: Readonly<Record<RecordsRecordKind, RecordsClientId>> = {
  "audit-report": "reqoncile",
  "session-audit": "developer",
  "system-version": "recorder",
  "test-report": "recorder",
  "release-notes": "developer",
  "human-requirement-review": "developer",
  "human-alignment-review": "developer",
  "proposal": "developer",
  "proposal-decision": "developer",
  "benchmark-setup": "benchhound",
  "benchmark-run": "benchhound",
  "benchmark-event": "benchhound",
  "prompt-version": "developer",
}

/** The client roles tried in order when checking whether any sync access is configured. */
const DEFAULT_SYNC_CLIENTS: readonly RecordsClientId[] = ["developer", "reqoncile", "recorder", "cli", "agents"]

/**
 * The sync of the records with the service of the records.
 *
 * The outbox of the cache holds the records that waited while the service was away — the
 * human reviews of the requirements among them. The service of the records speaks another
 * protocol than the remote server of the older plan, so the remote server client cannot deliver them: the
 * client of the records does it (SRQ-REQ-064).
 *
 * This module is that client, used by the command line: `reqcoon sync` flushes the
 * queued records to the service and says how many were delivered, how many wait and how
 * many are parked for the developer.
 */

/** The settings of the sync of the records. */
export interface RecordsSyncOptions {
  /** The workspace of the local cache. */
  readonly workspaceRoot?: string
  /** The cache to work on — one is made when it is not given. */
  readonly store?: CachedReqcoonStore
  /** Whether the sync may only be looked at, not carried out. */
  readonly dryRun?: boolean
  /** Where the service listens — without it the environment is asked. */
  readonly endpoint?: string
  /** The access of this client — without it the access files are asked. */
  readonly access?: string
  /** The directory with the access files — without it the home of the user is asked. */
  readonly accessDirectory?: string
  /** The guard that holds a queued record back when it no longer fits. */
  readonly guard?: RecordsReplayGuard
  /** The fetch to use — the test uses its own. */
  readonly fetchImpl?: typeof fetch
  /** How long a call may take. */
  readonly timeoutMs?: number
}

/** What the sync of the records did. */
export interface RecordsSyncReport {
  /** Whether a service of the records is configured at all. */
  readonly configured: boolean
  /** Where the service listens — it is never written when it is not configured. */
  readonly endpoint?: string
  /** The records that were delivered to the service. */
  readonly written: number
  /** The records that wait for the next try. */
  readonly pending: number
  /** The records that were refused and wait for the developer. */
  readonly parked: number
  /** Why the records were not delivered — nothing when they were. */
  readonly reason?: string
}

/** The records that wait in the outbox of the cache. */
function waitingRecords(store: CachedReqcoonStore): number {
  return collectPendingAcross(store.listOutboxes(), RECORDS_COLLECTION).length
}

/** Look up one client's connection using the sync options. */
function connectionForClient(
  clientId: RecordsClientId,
  options: RecordsSyncOptions,
): RecordsConnection | undefined {
  return recordsConnection(clientId, {
    ...(options.endpoint === undefined ? {} : { endpoint: options.endpoint }),
    ...(options.access === undefined ? {} : { access: options.access }),
    ...(options.accessDirectory === undefined ? {} : { directory: options.accessDirectory }),
  })
}

/**
 * Deliver the queued records to the service of the records.
 *
 * Without a service of the records nothing is delivered and the records keep waiting:
 * the report says so, so that the developer knows that the queue is not empty yet.
 */
export async function syncRecordsService(
  options: RecordsSyncOptions = {},
): Promise<RecordsSyncReport> {
  const workspaceRoot = options.workspaceRoot ?? process.cwd()
  const store = options.store ?? offlineStore({ workspaceRoot })
  let defaultConnection: RecordsConnection | undefined
  try {
    for (const clientId of DEFAULT_SYNC_CLIENTS) {
      defaultConnection = connectionForClient(clientId, options)
      if (defaultConnection) break
    }
  } catch (error) {
    // A broken access file is a fault of the setup, not of the service: the records keep
    // waiting, and the reason names the file, never the access in it.
    return {
      configured: false,
      written: 0,
      pending: waitingRecords(store),
      parked: 0,
      reason: `the access files are broken: ${error instanceof Error ? error.message : String(error)}`,
    }
  }
  if (!defaultConnection) {
    return {
      configured: false,
      written: 0,
      pending: waitingRecords(store),
      parked: 0,
      reason: "no service of the records is configured",
    }
  }
  if (options.dryRun) {
    return {
      configured: true,
      endpoint: defaultConnection.endpoint,
      written: 0,
      pending: waitingRecords(store),
      parked: 0,
    }
  }
  const makeClient = (conn: RecordsConnection): RecordsClient =>
    new RecordsClient({
      endpoint: conn.endpoint,
      access: conn.access,
      cache: store,
      workspaceRoot,
      ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
      ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    })
  const defaultClient = makeClient(defaultConnection)
  const clients = new Map<RecordsClientId, RecordsClient>()
  const clientForRecord = (record: RecordsRecord): RecordsClient => {
    if (options.access !== undefined) return defaultClient
    const clientId = WRITER_CLIENT_BY_KIND[record.kind]
    const existing = clients.get(clientId)
    if (existing) return existing
    const conn = connectionForClient(clientId, options)
    const client = conn ? makeClient(conn) : defaultClient
    clients.set(clientId, client)
    return client
  }
  const result = await replayQueuedRecords(
    store,
    async (record: RecordsRecord): Promise<RecordsPutOutcome> =>
      (await clientForRecord(record).putRecord(record)).outcome,
    options.guard,
  )
  return {
    configured: true,
    endpoint: defaultConnection.endpoint,
    written: result.written,
    pending: result.pending,
    parked: result.parked,
  }
}
