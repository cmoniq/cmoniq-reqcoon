import { existsSync } from "node:fs"
import { join } from "node:path"
import type { RecordsAccess, RecordsClientId } from "./access.js"
import { offlineStore, readCachedRecords } from "./offline-cache.js"
import type { RecordsRecord } from "./model.js"
import { MAX_LIST_LIMIT } from "./protocol.js"
import { RecordsService } from "./service.js"
import { SqliteRecordsStore } from "./sqlite-store.js"
import {
  groupRecords,
  unavailableRecords,
  type WorkspaceRecords,
} from "./workspace-records.js"

/** The directory of the local store of the records, inside the workspace. */
const LOCAL_RECORDS_DIRECTORY = ".reqcoon"

/** The file of the local store of the records, inside the directory. */
const LOCAL_RECORDS_FILE = "records.db"

/** The access of the local store: it never leaves the machine. */
const LOCAL_ACCESS_TOKEN = "local"

/**
 * The local store of the records of a workspace.
 *
 * The store is a file of SQLite in the workspace of the clients: `.reqcoon/records.db`.
 * A workstation that has no service of the records keeps its records there — without
 * CouchDB, without Docker and without a homeserver (Vision 2).
 */
interface LocalRecords {
  /** The service that writes to the store — the same one the remote server runs. */
  readonly service: RecordsService
  /** The access of the client in the local store: its rights, and nothing more. */
  readonly access: RecordsAccess
  /** Where the store lives. */
  readonly path: string
  /** Close the file of the store. */
  close(): void
}

/** The settings of the local store of the records. */
interface LocalRecordsOptions {
  /** The workspace the store belongs to. */
  readonly workspaceRoot?: string
  /** The environment that names the local cache. */
  readonly env?: NodeJS.ProcessEnv
}

/** Where the local store of the records lives in a workspace. */
export function localRecordsPath(workspaceRoot: string): string {
  return join(workspaceRoot, LOCAL_RECORDS_DIRECTORY, LOCAL_RECORDS_FILE)
}

/**
 * Open the local store of the records of a workspace.
 *
 * The service over the store applies the rules of the plan in the same order as the one
 * the remote server runs: the rights, the checks, the id, the rules of the kind, the race. The
 * client of the local store is the client it names — its rights come from the table of
 * the plan, and its access never leaves the machine.
 */
export async function openLocalRecords(options: {
  readonly workspaceRoot: string
  readonly clientId: RecordsClientId
}): Promise<LocalRecords> {
  const path = localRecordsPath(options.workspaceRoot)
  const store = new SqliteRecordsStore(path)
  await store.init()
  return {
    service: new RecordsService({ store }),
    access: { clientId: options.clientId, token: LOCAL_ACCESS_TOKEN },
    path,
    close: () => store.close(),
  }
}

/** Read every page of the local store. */
async function readAllLocalRecords(
  service: RecordsService,
  access: RecordsAccess,
): Promise<readonly RecordsRecord[]> {
  const all: RecordsRecord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await service.listRecords(access, {
      limit: MAX_LIST_LIMIT,
      ...(cursor ? { cursor } : {}),
    })
    all.push(...page.records)
    if (!page.hasMore || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return all
}

/**
 * Read the records of the local store of a workspace.
 *
 * The local store is the default when no service of the records is configured. The cache
 * of this checkout lies on top of it: it holds what a service gave us before, and the
 * writes that wait for a service. A store that holds nothing at all is like a service
 * that is not there: the records stay unavailable, and the reason names the file.
 */
export async function readLocalRecords(
  clientId: RecordsClientId,
  options: LocalRecordsOptions = {},
): Promise<WorkspaceRecords> {
  const workspaceRoot = options.workspaceRoot ?? process.cwd()
  const cache = offlineStore({
    workspaceRoot,
    ...(options.env ? { env: options.env } : {}),
  })
  const path = localRecordsPath(workspaceRoot)
  const there = existsSync(path)
  const local = there ? await openLocalRecords({ workspaceRoot, clientId }) : undefined
  try {
    const records = local ? await readAllLocalRecords(local.service, local.access) : []
    const merged = new Map<string, RecordsRecord>()
    for (const record of records) merged.set(record.id, record)
    // The cache lies on top: a record that waited for a service is newer than the one
    // the service gave us before it went.
    // A system version of the cache may come without its snapshot: the local one stays.
    for (const record of readCachedRecords(cache)) {
      const local = merged.get(record.id)
      const snapshot = local?.kind === "system-version" ? local.snapshot : undefined
      merged.set(record.id, record.kind === "system-version" && snapshot ? { snapshot, ...record } : record)
    }
    const all = [...merged.values()]
    if (all.length === 0) {
      return unavailableRecords(
        there
          ? `the local store of the records holds nothing yet: ${path}`
          : `the local store of the records is not there yet: ${path}`,
      )
    }
    return groupRecords(all)
  } finally {
    local?.close()
  }
}
