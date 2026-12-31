import { connectTo } from "@cmoniq/cmoniq-logging"
import { loadWorkspaceRattorneyConfig } from "./rattorney-config.js"
import { optionalLogger } from "../logging/logger.js"
import { traceHeaders } from "../logging/trace.js"
import type {
  OngoingRecord,
  OngoingRequest,
  OngoingRequirementRefs,
  OngoingTask,
  RattorneyOngoing,
  RattorneyWipRequest,
  SystemRattorneyData,
  WorkspaceRattorneyConfig,
} from "./rattorney-types.js"

/**
 * Read-only view on the ongoing work of `rattorney`.
 *
 * `rattorney` owns the request records; Reqcoon reads them and never writes a byte. The
 * read goes through the service of `rattorney` and its read-only access: the service
 * reduces the records to the work in flight, so no text of a message ever leaves it.
 *
 * Every field is read defensively: the records are written by another tool, and a
 * malformed answer must never take the report of Reqcoon down.
 */

/** The path the service answers the ongoing work at. */
const ONGOING_PATH = "/read/ongoing"

/** The milliseconds a read of the service may take before it is given up on. */
const SERVICE_TIMEOUT_MS = 2000

/** A string that carries something, read defensively. */
function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined
}

/** A list of strings, read defensively. */
function asStringArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
}

/** The ids of one kind, without duplicates and in a stable order. */
function uniqueIds(ids: readonly string[]): readonly string[] {
  return [...new Set(ids)].sort()
}

/** The requirement ids one request names, read defensively. */
function readRequirements(raw: unknown): readonly OngoingRequirementRefs[] {
  if (!Array.isArray(raw)) return []
  const refs: OngoingRequirementRefs[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue
    const record = entry as Record<string, unknown>
    const project = asString(record.project)
    if (!project) continue
    refs.push({
      project,
      prqs: asStringArray(record.prqs),
      ucs: asStringArray(record.ucs),
      srqs: asStringArray(record.srqs),
    })
  }
  return refs
}

/** One request in flight, read defensively. */
function readRequest(raw: unknown): OngoingRequest | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const record = raw as Record<string, unknown>
  const id = asString(record.id)
  if (!id) return undefined
  return {
    id,
    title: asString(record.title) ?? "(untitled request)",
    phase: asString(record.phase) ?? "working",
    requirements: readRequirements(record.requirements),
  }
}

/** One record of the ongoing work, read defensively. */
function readRecord(raw: unknown): OngoingRecord | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const record = raw as Record<string, unknown>
  const id = asString(record.id)
  if (!id) return undefined
  const requestsRaw = Array.isArray(record.requests) ? record.requests : []
  const requests: OngoingRequest[] = []
  for (const rawRequest of requestsRaw) {
    const request = readRequest(rawRequest)
    if (request) requests.push(request)
  }
  const branch = asString(record.branch)
  return {
    id,
    session: asString(record.session) ?? "",
    ...(branch ? { branch } : {}),
    receivedAt: asString(record.receivedAt) ?? "",
    paths: asStringArray(record.paths),
    requests,
  }
}

/** The records of the answer of the service, read defensively. */
function readRecords(parsed: unknown): readonly OngoingRecord[] | undefined {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined
  const record = parsed as Record<string, unknown>
  if (!Array.isArray(record.records)) return undefined
  const records: OngoingRecord[] = []
  for (const raw of record.records) {
    const parsedRecord = readRecord(raw)
    if (parsedRecord) records.push(parsedRecord)
  }
  return records
}

/** One unfinished non-`audit-plans` task, read defensively. */
function readTask(raw: unknown): OngoingTask | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const record = raw as Record<string, unknown>
  const id = asString(record.id)
  const project = asString(record.project)
  if (!id || !project) return undefined
  return {
    id,
    project,
    status: asString(record.status) ?? "open",
    requirements: readRequirements(record.requirements),
  }
}

/** The unfinished tasks of the answer of the service, read defensively (empty when omitted). */
function readTasks(parsed: unknown): readonly OngoingTask[] {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return []
  const record = parsed as Record<string, unknown>
  if (!Array.isArray(record.tasks)) return []
  const tasks: OngoingTask[] = []
  for (const raw of record.tasks) {
    const parsedTask = readTask(raw)
    if (parsedTask) tasks.push(parsedTask)
  }
  return tasks
}

/** The ongoing work that nobody could read. */
function unavailable(reason: string): RattorneyOngoing {
  return { available: false, reason, records: [], tasks: [] }
}

/**
 * Read the ongoing work from the service of `rattorney`.
 *
 * Only `GET` is ever sent: the bridge has no write path at all. A service that cannot be
 * reached, that refuses the access or that answers with something Reqcoon cannot read
 * leaves the work unavailable — the report of Reqcoon never depends on it.
 */
async function readOngoing(config: WorkspaceRattorneyConfig): Promise<RattorneyOngoing> {
  const url = `${config.serviceUrl.replace(/\/+$/, "")}${ONGOING_PATH}`
  const boundary = optionalLogger()?.outcomeLine("rattorney", ["service"])
  boundary?.set({ service: config.serviceUrl })
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SERVICE_TIMEOUT_MS)
  try {
    connectTo("rattorney", "http")
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${config.readToken}`,
        ...traceHeaders(),
      },
      signal: controller.signal,
    })
    if (response.status === 401 || response.status === 403) {
      boundary?.end("refused", {
        level: "ERROR",
        message: "the service of rattorney refused the access",
      })
      return unavailable("the service of rattorney refuses the access")
    }
    if (!response.ok) {
      boundary?.end("failed", {
        level: "ERROR",
        message: `the service of rattorney answered with ${response.status}`,
      })
      return unavailable(`the service of rattorney answers with ${response.status}`)
    }
    const parsed = (await response.json()) as unknown
    const records = readRecords(parsed)
    if (!records) {
      boundary?.end("failed", {
        level: "ERROR",
        message: "the service of rattorney answered with something Reqcoon cannot read",
      })
      return unavailable("the service of rattorney answers with something Reqcoon cannot read")
    }
    const asOf = asString((parsed as Record<string, unknown>).generatedAt)
    const tasks = readTasks(parsed)
    boundary?.end("answered", { message: "the service of rattorney answered" })
    return { available: true, records, tasks, ...(asOf ? { asOf } : {}) }
  } catch (error) {
    const cause = error instanceof Error ? error : new Error(String(error))
    boundary?.end("failed", {
      level: "ERROR",
      message: "the service of rattorney could not be reached",
      err: cause,
    })
    return unavailable("the service of rattorney cannot be reached")
  } finally {
    clearTimeout(timer)
  }
}

/**
 * The ongoing work of `rattorney`, as the clients see it.
 *
 * A workspace that names no service is not connected to `rattorney`: the bridge returns
 * `undefined` and nothing about Reqcoon changes. A workspace that names one but cannot
 * reach it gets the work as unavailable, with the reason why.
 */
export async function loadRattorneyOngoing(
  workspaceRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<RattorneyOngoing | undefined> {
  const config = loadWorkspaceRattorneyConfig(workspaceRoot, env)
  if (!config) return undefined
  const ongoing = await readOngoing(config)
  return { ...ongoing, ...(config.uiUrl ? { uiUrl: config.uiUrl } : {}) }
}

/**
 * The requests of `rattorney` that are still in flight and bound to one project.
 *
 * A request belongs to the project its requirements name. The oldest request comes
 * first, so that the order of the report does not depend on the order of the records.
 */
export function readRattorneyWipRequests(
  ongoing: RattorneyOngoing,
  projectId: string,
): readonly RattorneyWipRequest[] {
  const requests: RattorneyWipRequest[] = []
  for (const record of ongoing.records) {
    for (const request of record.requests) {
      const refs = request.requirements.filter((ref) => ref.project === projectId)
      if (refs.length === 0) continue
      requests.push({
        recordId: record.id,
        requestId: request.id,
        session: record.session,
        ...(record.branch ? { branch: record.branch } : {}),
        title: request.title,
        state: request.phase,
        receivedAt: record.receivedAt,
        project: projectId,
        prqs: uniqueIds(refs.flatMap((ref) => ref.prqs)),
        ucs: uniqueIds(refs.flatMap((ref) => ref.ucs)),
        srqs: uniqueIds(refs.flatMap((ref) => ref.srqs)),
        paths: record.paths,
      })
    }
  }
  return requests.sort((a, b) =>
    a.receivedAt === b.receivedAt
      ? a.requestId.localeCompare(b.requestId)
      : a.receivedAt.localeCompare(b.receivedAt),
  )
}

/** Unfinished non-`audit-plans` tasks relevant to one project (owned by or citing it). */
export function readRattorneyOngoingTasks(
  ongoing: RattorneyOngoing,
  projectId: string,
): readonly OngoingTask[] {
  const tasks = ongoing.tasks ?? []
  return tasks.filter(
    (task) =>
      task.project === projectId ||
      task.requirements.some((ref) => ref.project === projectId),
  )
}

/**
 * The ongoing work of `rattorney` for one system.
 *
 * Returns `undefined` when the workspace is not connected to `rattorney` — no service is
 * named. The bridge only reads.
 */
export function loadSystemRattorneyData(
  systemId: string,
  ongoing?: RattorneyOngoing,
): SystemRattorneyData | undefined {
  if (!ongoing) return undefined
  return {
    requests: readRattorneyWipRequests(ongoing, systemId),
    tasks: readRattorneyOngoingTasks(ongoing, systemId),
    available: ongoing.available,
    ...(ongoing.reason ? { reason: ongoing.reason } : {}),
    ...(ongoing.asOf ? { asOf: ongoing.asOf } : {}),
    ...(ongoing.uiUrl ? { uiUrl: ongoing.uiUrl } : {}),
  }
}
