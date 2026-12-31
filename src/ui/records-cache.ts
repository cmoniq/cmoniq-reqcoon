import type { ShownSystemVersions } from "../records/needed-records.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { offlineStore, readCachedRecords } from "../records/offline-cache.js"
import { groupRecords } from "../records/workspace-records.js"

const REMOTE_RECORDS_CACHE_TTL_MS = 60_000

function isRemoteNonLoopbackEndpoint(endpoint: string | undefined): boolean {
  if (!endpoint) return false
  try {
    const host = new URL(endpoint).hostname.toLowerCase()
    return host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]"
  } catch {
    return false
  }
}

/**
 * In-memory records cache for slow remote non-loopback records services so compact map
 * layer endpoints stay well under 1 second after warm-up while refreshing asynchronously.
 *
 * Local `.reqcoon/records.db` and loopback mock servers always bypass caching so reads
 * reflect every write immediately.
 */
export interface CockpitRecordsCache {
  /** The records, with the snapshots of the system versions that `shown` names. */
  read(forceRefresh?: boolean, shown?: ShownSystemVersions): Promise<WorkspaceRecords>
  invalidate(): void
  close(): void
}

export function createCockpitRecordsCache(options: {
  readonly endpoint?: string
  readonly workspaceRoot: string
  readonly env: NodeJS.ProcessEnv
  readonly readRecords: () => Promise<WorkspaceRecords>
  /** Add the snapshots of system versions that the records came without. */
  readonly addVersions: (records: WorkspaceRecords, shown: ShownSystemVersions) => Promise<WorkspaceRecords>
}): CockpitRecordsCache {
  const remoteMode = isRemoteNonLoopbackEndpoint(options.endpoint)
  let cached: { readonly value: WorkspaceRecords; readonly loadedAt: number } | null = null
  let inflight: Promise<WorkspaceRecords> | null = null
  let closed = false

  const refreshRemote = (): Promise<WorkspaceRecords> => {
    if (inflight) return inflight
    const pending = options
      .readRecords()
      .then((loaded) => {
        if (!closed && loaded.available) {
          cached = { value: loaded, loadedAt: Date.now() }
        }
        return loaded
      })
      .finally(() => {
        if (inflight === pending) inflight = null
      })
    inflight = pending
    return pending
  }

  const readAll = async (forceRefresh: boolean): Promise<WorkspaceRecords> => {
    if (!remoteMode) return options.readRecords()
    if (cached !== null) {
      if (forceRefresh || Date.now() - cached.loadedAt >= REMOTE_RECORDS_CACHE_TTL_MS) {
        void refreshRemote().catch(() => {})
      }
      return cached.value
    }
    if (!forceRefresh) {
      const docs = readCachedRecords(
        offlineStore({ workspaceRoot: options.workspaceRoot, env: options.env }),
      )
      if (docs.length > 0) {
        const grouped = groupRecords(docs)
        cached = { value: grouped, loadedAt: Date.now() }
        void refreshRemote().catch(() => {})
        return grouped
      }
    }
    return refreshRemote()
  }

  return {
    async read(forceRefresh = false, shown?: ShownSystemVersions): Promise<WorkspaceRecords> {
      const records = await readAll(forceRefresh)
      if (!shown || !records.available) return records
      const completed = await options.addVersions(records, shown)
      if (cached?.value === records) cached = { ...cached, value: completed }
      return completed
    },
    invalidate(): void {
      cached = null
    },
    close(): void {
      closed = true
    },
  }
}
