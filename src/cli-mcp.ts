import { statSync, type BigIntStats } from "node:fs"
import { startReadOnlyMcpServer } from "./bridge/mcp-server.js"
import { resolveWorkspaceAllowlist } from "./bridge/bridge-access.js"
import { readFlag } from "./cli-args.js"
import {
  isBuiltInRecordsClientId,
  isProjectScopedClient,
  isValidCustomScopedClientId,
  RECORDS_CLIENT_IDS,
} from "./records/access.js"
import type { RecordsClientId } from "./records/access.js"
import {
  loadRecordsAccessDirectoryIfAny,
  loadRecordsAccessFile,
  recordsAccessDirectory,
  recordsAccessFile,
} from "./records/access-config.js"
import { localRecordsPath } from "./records/local-records.js"
import type { HeldSystemVersions } from "./records/needed-records.js"
import { readRecordsAs, RECORDS_SERVICE_URL_ENV } from "./records/records-connection.js"
import { unavailableRecords, type WorkspaceRecords } from "./records/workspace-records.js"
import { reportRefusal } from "./logging/output.js"
import { eventOf } from "./logging/events.js"
import { mcpUnknownClientRefusal, mcpWithoutReadonlyRefusal } from "./cli-refusals.js"

/**
 * Runs the strictly read-only MCP bridge.
 *
 * The bridge lives in its own module because it is the only way in that reads the
 * records as a client of its own: the client decides which rights and which projects
 * the bridge gets, and the access of that client is the only thing that carries them.
 * A project-scoped bridge runs as the client `reader` (or a configured custom scoped
 * client id), with its own access file.
 *
 * The refusal of a wrong `--client` belongs here too: a name that is neither a built-in
 * client of the service nor configured in the client's access file is refused before
 * anything is read, so a typo cannot widen the access.
 */
function hasConfiguredScopedClient(clientId: string): boolean {
  if (!isValidCustomScopedClientId(clientId)) return false
  try {
    const file = recordsAccessFile()
    const registry =
      file !== undefined && file.trim() !== ""
        ? loadRecordsAccessFile(file)
        : loadRecordsAccessDirectoryIfAny(recordsAccessDirectory())
    const entry = registry?.access(clientId)
    return entry !== undefined && entry.projects !== undefined && entry.projects.length > 0
  } catch {
    return false
  }
}

export async function runMcpCommand(rest: string[], root: string): Promise<number> {
  if (!rest.includes("--readonly")) {
    reportRefusal(mcpWithoutReadonlyRefusal(), eventOf("reqcoon", "mcp", "refused"))
    return 2
  }
  const clientFlag = readFlag(rest, "--client")
  const clientId = clientFlag ?? "agents"
  if (!isBuiltInRecordsClientId(clientId) && !hasConfiguredScopedClient(clientId)) {
    reportRefusal(mcpUnknownClientRefusal(clientId, RECORDS_CLIENT_IDS), eventOf("reqcoon", "mcp", "refused"))
    return 2
  }
  const allowFlag = readFlag(rest, "--allow")
  const envAllow = process.env.REQCOON_BRIDGE_ALLOW_PROJECTS?.trim()
  const allowProjects = allowFlag
    ? allowFlag
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : !envAllow && !isProjectScopedClient({ clientId })
      ? resolveWorkspaceAllowlist(root)
      : undefined
  // The clients read the records only from the service: a service that cannot be
  // reached leaves them unavailable, never empty. The first tool call reads them, not the
  // start: a reading takes many calls to the service, an agentic IDE gives up on a server that
  // does not answer in time, and a new build restarts the servers of all sessions at once.
  const typedClient = clientId as RecordsClientId
  const refreshRecords = process.env[RECORDS_SERVICE_URL_ENV]
    ? createRemoteRecordsRefresher(typedClient, root)
    : createLocalRecordsRefresher(typedClient, root)
  await startReadOnlyMcpServer({
    workspaceRoot: root,
    ...(allowProjects ? { allowProjects } : {}),
    refreshRecords,
  })
  return 0
}

/** Default minimum interval between remote records refreshes in a long-lived MCP bridge. */
const DEFAULT_REMOTE_REFRESH_TTL_MS = 15_000

/** Parse optional `REQCOON_MCP_REFRESH_MS` override (mainly for deterministic tests). */
function remoteRefreshTtlMs(): number {
  const raw = process.env.REQCOON_MCP_REFRESH_MS
  if (raw === undefined || raw.trim() === "") return DEFAULT_REMOTE_REFRESH_TTL_MS
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_REMOTE_REFRESH_TTL_MS
}

/** Read the remote records on the first call and again after `ttlMs` has elapsed, so long-lived MCP sessions see new landings. */
function createRemoteRecordsRefresher(
  clientId: RecordsClientId,
  workspaceRoot: string,
): () => Promise<WorkspaceRecords> {
  let cached: WorkspaceRecords | undefined
  const heldVersions: HeldSystemVersions = new Map()
  let lastLoadedAt = 0
  const ttlMs = remoteRefreshTtlMs()
  return async () => {
    const now = Date.now()
    if (cached && now - lastLoadedAt < ttlMs) return cached
    try {
      cached = await readRecordsAs(clientId, { workspaceRoot, heldVersions })
      lastLoadedAt = Date.now()
      return cached
    } catch (error) {
      return unavailableRecords(
        `could not read the remote records: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
}

/** File stat signature of `.reqcoon/records.db` and its optional WAL sidecar. */
function localRecordsSignature(workspaceRoot: string): string {
  const dbPath = localRecordsPath(workspaceRoot)
  const db = statSync(dbPath, { bigint: true, throwIfNoEntry: false })
  const wal = statSync(`${dbPath}-wal`, { bigint: true, throwIfNoEntry: false })
  const part = (info: BigIntStats | undefined): string =>
    info ? `${info.ino}:${info.mtimeNs}:${info.size}` : "missing"
  return `${part(db)}|${part(wal)}`
}

/** Read local `.reqcoon/records.db` on the first call and again when its file stat signature changes. */
function createLocalRecordsRefresher(
  clientId: RecordsClientId,
  workspaceRoot: string,
): () => Promise<WorkspaceRecords> {
  let cached: WorkspaceRecords | undefined
  let lastSignature: string | undefined
  return async () => {
    const nextSignature = localRecordsSignature(workspaceRoot)
    if (cached && nextSignature === lastSignature) return cached
    try {
      cached = await readRecordsAs(clientId, { workspaceRoot })
      lastSignature = nextSignature
      return cached
    } catch (error) {
      return unavailableRecords(
        `could not read the local records: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
}
