/**
 * Loopback proxies for sibling `@cmoniq/cmoniq-map` layers inside `reqcoon`'s Cockpit UI:
 * - `Health` (`wotter`) over loopback HTTP (`connectTo("wotter", "http")`)
 * - `Activity` (`tracehound`) over `tracehound-pro` loopback HTTP (`connectTo("tracehound", "http")`)
 *   with fallback to the free `tracehound map-layer --json` CLI (`connectTo("tracehound", "cli")`)
 *   when `tracehound-pro` is not installed.
 *
 * Reads `cmoniq-tools.json` as single source of truth, refuses non-loopback hosts, declares
 * `connectTo(...)` only once a valid local registration/executable exists, and transitions
 * honestly to `status: "unavailable"` with cleared entries on any error or timeout.
 */
import { execFile } from "node:child_process"
import { accessSync, constants } from "node:fs"
import { delimiter, join } from "node:path"
import { cmoniqToolsPath, readCmoniqToolsRegistry, validateToolUiUrl } from "@cmoniq/cmoniq-config"
import { connectTo } from "@cmoniq/cmoniq-logging"
import {
  buildUnavailableLayerSnapshot,
  DEFAULT_LAYER_TIMEOUT_MS,
  readLayerUpstreamReason,
  sanitizeProxiedLayerSnapshot,
  type LayerSnapshot,
} from "@cmoniq/cmoniq-map"

export const WOTTER_TOOL_KEY = "wotter"
export const TRACEHOUND_TOOL_KEY = "tracehound"
export const TRACEHOUND_PRO_TOOL_KEY = "tracehound-pro"

export const HEALTH_LAYER_ID = "wotter"
export const HEALTH_LAYER_NAME = "Health"
export const HEALTH_LAYER_ENDPOINT = "/api/map/layers/health"

export const ACTIVITY_LAYER_ID = "tracehound"
export const ACTIVITY_LAYER_NAME = "Activity"
export const ACTIVITY_LAYER_ENDPOINT = "/api/map/layers/activity"

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"])
const MAX_CLI_BUFFER_BYTES = 4 * 1024 * 1024

export type SiblingUiUrlResolution =
  | { readonly ok: true; readonly baseUrl: string }
  | { readonly ok: false; readonly reason: string }

export type TracehoundActivitySource =
  | { readonly kind: "http"; readonly baseUrl: string }
  | { readonly kind: "cli" }
  | { readonly kind: "unavailable"; readonly reason: string }

export interface TracehoundCliResult {
  readonly ok: boolean
  readonly stdout: string
  readonly timedOut?: boolean
  readonly errorMessage?: string
}

export interface FetchSiblingMapLayerOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly forceRefresh?: boolean
  readonly fetchImpl?: typeof fetch
  readonly timeoutMs?: number
  readonly runTracehoundCli?: (args: readonly string[], timeoutMs: number, env: NodeJS.ProcessEnv) => Promise<TracehoundCliResult>
}

function resolvePositiveTimeoutMs(raw: number | undefined): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.trunc(raw)
  return DEFAULT_LAYER_TIMEOUT_MS
}

function isLoopbackHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

function findExecutableOnPath(command: string, env: NodeJS.ProcessEnv): string | null {
  const pathValue = env["PATH"] ?? ""
  const dirs = pathValue.split(delimiter).filter((dir) => dir.length > 0)
  const candidates =
    process.platform === "win32" ? [`${command}.cmd`, `${command}.exe`, command] : [command]
  for (const dir of dirs) {
    for (const candidate of candidates) {
      const fullPath = join(dir, candidate)
      try {
        accessSync(fullPath, constants.X_OK)
        return fullPath
      } catch {
        // Keep scanning PATH entries.
      }
    }
  }
  return null
}

/** Resolve `wotter`'s loopback UI base URL strictly from `cmoniq-tools.json`. */
export function resolveWotterUiUrl(env: NodeJS.ProcessEnv = process.env): SiblingUiUrlResolution {
  let registry
  try {
    registry = readCmoniqToolsRegistry(cmoniqToolsPath(env))
  } catch {
    return { ok: false, reason: "Tools registry could not be read" }
  }
  const entry = registry.tools?.[WOTTER_TOOL_KEY]
  if (!entry) return { ok: false, reason: "wotter is not registered in the tools registry" }
  if (entry.enabled === false) return { ok: false, reason: "wotter is disabled in the tools registry" }
  let validated: string | undefined
  try {
    validated = validateToolUiUrl(entry.uiUrl, `the tool "${WOTTER_TOOL_KEY}" of the tools registry`)
  } catch {
    return { ok: false, reason: "wotter uiUrl in the tools registry is invalid" }
  }
  if (!validated) return { ok: false, reason: "wotter has no uiUrl registered in the tools registry" }
  if (!isLoopbackHttpUrl(validated)) {
    return { ok: false, reason: "wotter uiUrl must point to a local loopback http address" }
  }
  return { ok: true, baseUrl: validated }
}

/**
 * Determine whether `reqcoon` should load `Activity` from `tracehound-pro` over loopback HTTP
 * or fall back to the free `tracehound map-layer --json` CLI when `tracehound-pro` is not installed.
 */
export function resolveTracehoundActivitySource(
  env: NodeJS.ProcessEnv = process.env,
): TracehoundActivitySource {
  let registry
  try {
    registry = readCmoniqToolsRegistry(cmoniqToolsPath(env))
  } catch {
    return { kind: "unavailable", reason: "Tools registry could not be read" }
  }

  const proEntry = registry.tools?.[TRACEHOUND_PRO_TOOL_KEY]
  const freeEntry = registry.tools?.[TRACEHOUND_TOOL_KEY]

  if (proEntry && proEntry.enabled !== false && proEntry.uiUrl !== undefined && proEntry.uiUrl !== "") {
    let validated: string | undefined
    try {
      validated = validateToolUiUrl(proEntry.uiUrl, `the tool "${TRACEHOUND_PRO_TOOL_KEY}" of the tools registry`)
    } catch {
      return { kind: "unavailable", reason: "tracehound-pro uiUrl in the tools registry is invalid" }
    }
    if (!validated || !isLoopbackHttpUrl(validated)) {
      return { kind: "unavailable", reason: "tracehound-pro uiUrl must point to a local loopback http address" }
    }
    return { kind: "http", baseUrl: validated }
  }

  if (freeEntry) {
    if (freeEntry.enabled === false) {
      return { kind: "unavailable", reason: "tracehound is disabled in the tools registry" }
    }
    return { kind: "cli" }
  }

  if (proEntry) {
    if (proEntry.enabled === false) {
      return { kind: "unavailable", reason: "tracehound-pro is disabled in the tools registry" }
    }
    return { kind: "cli" }
  }

  return { kind: "unavailable", reason: "tracehound is not registered in the tools registry" }
}

// connection: callers
async function fetchJsonWithTimeout(
  url: string,
  fetchImpl: typeof fetch | undefined,
  timeoutMs: number,
): Promise<
  | { readonly ok: true; readonly status: number; readonly httpOk: boolean; readonly parsed: unknown }
  | { readonly ok: false; readonly timedOut: boolean }
> {
  const abortController = new AbortController()
  const timer = setTimeout(() => abortController.abort(), timeoutMs)
  try {
    const requestInit: RequestInit = {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: abortController.signal,
    }
    const response = await (fetchImpl ? fetchImpl(url, requestInit) : fetch(url, requestInit))
    let parsed: unknown = null
    try {
      const text = await response.text()
      parsed = text.length > 0 ? JSON.parse(text) : null
    } catch {
      parsed = null
    }
    return { ok: true, status: response.status, httpOk: response.ok, parsed }
  } catch (err) {
    const timedOut =
      abortController.signal.aborted || (err instanceof Error && err.name === "AbortError")
    return { ok: false, timedOut }
  } finally {
    clearTimeout(timer)
  }
}

function runTracehoundMapLayerProcess(
  executable: string,
  timeoutMs: number,
  env: NodeJS.ProcessEnv,
): Promise<TracehoundCliResult> {
  connectTo("tracehound", "cli")
  return new Promise((resolveRun) => {
    execFile(
      executable,
      ["map-layer", "--json"],
      { encoding: "utf8", env, timeout: timeoutMs, maxBuffer: MAX_CLI_BUFFER_BYTES },
      (err, stdout) => {
        if (!err) {
          resolveRun({ ok: true, stdout: stdout ?? "" })
          return
        }
        const execErr = err as Error & { killed?: boolean; signal?: string | null }
        const timedOut = Boolean(execErr.killed && execErr.signal === "SIGTERM")
        resolveRun({ ok: false, stdout: stdout ?? "", timedOut, errorMessage: execErr.message })
      },
    )
  })
}

/** Proxy `wotter`'s live `Health` layer snapshot over loopback HTTP. */
export async function fetchWotterHealthLayer(
  options: FetchSiblingMapLayerOptions = {},
): Promise<LayerSnapshot> {
  const timeoutMs = resolvePositiveTimeoutMs(options.timeoutMs)
  const resolved = resolveWotterUiUrl(options.env)
  if (!resolved.ok) {
    return buildUnavailableLayerSnapshot({ id: HEALTH_LAYER_ID, name: HEALTH_LAYER_NAME, reason: resolved.reason, timeoutMs })
  }
  const suffix = options.forceRefresh === true ? "?refresh=1" : ""
  const url = `${resolved.baseUrl}${HEALTH_LAYER_ENDPOINT}${suffix}`
  connectTo("wotter", "http")
  const fetched = await fetchJsonWithTimeout(url, options.fetchImpl, timeoutMs)
  if (!fetched.ok) {
    return buildUnavailableLayerSnapshot({
      id: HEALTH_LAYER_ID,
      name: HEALTH_LAYER_NAME,
      reason: fetched.timedOut ? `wotter timed out after ${timeoutMs} ms` : "wotter web interface is not reachable",
      timeoutMs,
    })
  }
  if (!fetched.httpOk) {
    return buildUnavailableLayerSnapshot({
      id: HEALTH_LAYER_ID,
      name: HEALTH_LAYER_NAME,
      reason: readLayerUpstreamReason(fetched.parsed) ?? `wotter returned HTTP ${fetched.status}`,
      timeoutMs,
    })
  }
  return sanitizeProxiedLayerSnapshot(fetched.parsed, {
    id: HEALTH_LAYER_ID,
    name: HEALTH_LAYER_NAME,
    baseUrl: resolved.baseUrl,
    timeoutMs,
    unavailableReason: "wotter reported Health layer unavailable",
  })
}

/** Proxy `tracehound`'s live `Activity` layer via `tracehound-pro` HTTP or free `tracehound` CLI. */
export async function fetchTracehoundActivityLayer(
  options: FetchSiblingMapLayerOptions = {},
): Promise<LayerSnapshot> {
  const timeoutMs = resolvePositiveTimeoutMs(options.timeoutMs)
  const env = options.env ?? process.env
  const source = resolveTracehoundActivitySource(env)
  if (source.kind === "unavailable") {
    return buildUnavailableLayerSnapshot({ id: ACTIVITY_LAYER_ID, name: ACTIVITY_LAYER_NAME, reason: source.reason, timeoutMs })
  }

  if (source.kind === "http") {
    const suffix = options.forceRefresh === true ? "?refresh=1" : ""
    const url = `${source.baseUrl}${ACTIVITY_LAYER_ENDPOINT}${suffix}`
    connectTo("tracehound", "http")
    const fetched = await fetchJsonWithTimeout(url, options.fetchImpl, timeoutMs)
    if (!fetched.ok) {
      return buildUnavailableLayerSnapshot({
        id: ACTIVITY_LAYER_ID,
        name: ACTIVITY_LAYER_NAME,
        reason: fetched.timedOut
          ? `tracehound-pro timed out after ${timeoutMs} ms`
          : "tracehound-pro web interface is not reachable",
        timeoutMs,
      })
    }
    if (!fetched.httpOk) {
      return buildUnavailableLayerSnapshot({
        id: ACTIVITY_LAYER_ID,
        name: ACTIVITY_LAYER_NAME,
        reason: readLayerUpstreamReason(fetched.parsed) ?? `tracehound-pro returned HTTP ${fetched.status}`,
        timeoutMs,
      })
    }
    return sanitizeProxiedLayerSnapshot(fetched.parsed, {
      id: ACTIVITY_LAYER_ID,
      name: ACTIVITY_LAYER_NAME,
      baseUrl: source.baseUrl,
      timeoutMs,
      unavailableReason: "tracehound-pro reported Activity layer unavailable",
    })
  }

  let cliResult: TracehoundCliResult
  if (options.runTracehoundCli) {
    cliResult = await options.runTracehoundCli(["map-layer", "--json"], timeoutMs, env)
  } else {
    const executable = findExecutableOnPath(TRACEHOUND_TOOL_KEY, env)
    if (!executable) {
      return buildUnavailableLayerSnapshot({
        id: ACTIVITY_LAYER_ID,
        name: ACTIVITY_LAYER_NAME,
        reason: "tracehound executable was not found on PATH",
        timeoutMs,
      })
    }
    cliResult = await runTracehoundMapLayerProcess(executable, timeoutMs, env)
  }

  if (!cliResult.ok) {
    return buildUnavailableLayerSnapshot({
      id: ACTIVITY_LAYER_ID,
      name: ACTIVITY_LAYER_NAME,
      reason: cliResult.timedOut ? `tracehound timed out after ${timeoutMs} ms` : "tracehound map-layer command failed",
      timeoutMs,
    })
  }
  let parsed: unknown = null
  try {
    parsed = cliResult.stdout.trim().length > 0 ? JSON.parse(cliResult.stdout) : null
  } catch {
    parsed = null
  }
  return sanitizeProxiedLayerSnapshot(parsed, {
    id: ACTIVITY_LAYER_ID,
    name: ACTIVITY_LAYER_NAME,
    timeoutMs,
    unavailableReason: "tracehound reported Activity layer unavailable",
  })
}
