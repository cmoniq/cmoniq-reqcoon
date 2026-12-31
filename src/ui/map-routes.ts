/**
 * Server-side composition of the shared Cmoniq interface map (`@cmoniq/cmoniq-map`)
 * and loopback HTTP handlers for `/api/map`, `/api/map/layers/requirements`,
 * `/api/map/layers/workflows`, `/assets/cmoniq-map/*`, and `/assets/brands/mark-*.svg`.
 *
 * Keeps private overlay names strictly in memory and loopback responses — never logs them.
 */

import { existsSync, readFileSync } from "node:fs"
import type { IncomingMessage, ServerResponse } from "node:http"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  readMapExtension,
  type MapExtensionInvalidReason,
} from "@cmoniq/cmoniq-config"
import {
  buildUnavailableLayerSnapshot,
  createPublicMap,
  DEFAULT_LAYER_TIMEOUT_MS,
  filterVisibleMap,
  mergeMaps,
  prepareMapForRender,
  PUBLIC_PART_IDS,
  type LayerSnapshot,
  type MapDocument,
  type MapOverlay,
  type MapWarning,
} from "@cmoniq/cmoniq-map"
import { discoverWorkspaceManifests, loadSystemManifest } from "../core/manifest.js"
import {
  buildUnavailableRequirementsLayer,
  REQUIREMENTS_LAYER_ENDPOINT,
  REQUIREMENTS_LAYER_ID,
  REQUIREMENTS_LAYER_NAME,
} from "../core/requirements-map-layer.js"
import { WORKFLOW_MAP_LAYER_ID, WORKFLOW_MAP_LAYER_NAME } from "../core/workflow-map.js"
import {
  ACTIVITY_LAYER_ENDPOINT,
  ACTIVITY_LAYER_ID,
  ACTIVITY_LAYER_NAME,
  fetchTracehoundActivityLayer,
  fetchWotterHealthLayer,
  HEALTH_LAYER_ENDPOINT,
  HEALTH_LAYER_ID,
  HEALTH_LAYER_NAME,
  type TracehoundCliResult,
} from "./map-siblings.js"
import { hasBrandMarkAsset, readBrandMarkSvg } from "./page/brand-marks.js"

const REQCOON_PART_ID = "reqcoon"
const PRO_SUFFIX = "-pro"
const MAP_JS_ASSET_RE = /^[a-z0-9-]+\.js$/
const BRAND_MARK_ROUTE_RE = /^\/assets\/brands\/mark-([a-z0-9-]+)\.svg$/
const PUBLIC_PART_ID_SET = new Set<string>(PUBLIC_PART_IDS)

/** HTTP route for `reqcoon`'s Workflows map layer snapshot. */
export const WORKFLOW_MAP_LAYER_ENDPOINT = "/api/map/layers/workflows"

/** Layer descriptor advertised by `GET /api/map` so the browser fetches layers asynchronously. */
export interface ReqcoonMapLayerDescriptor {
  readonly id: string
  readonly name: string
  readonly endpoint: string
  readonly timeoutMs: number
  readonly defaultActive: boolean
}

/** JSON payload returned by `GET /api/map` (structure only; never waits for layer fetches). */
export interface ReqcoonMapPayload {
  readonly map: MapDocument
  readonly warnings: readonly MapWarning[]
  readonly availableMarks: readonly string[]
  readonly hasPrivateOverlay: boolean
  readonly privateMapError: MapExtensionInvalidReason | null
  readonly layers: readonly ReqcoonMapLayerDescriptor[]
}

/** Dependencies passed from `server.ts` into `handleMapRouteRequest()`. */
export interface ReqcoonMapRouteContext {
  readonly workspaceRoot: string
  readonly manifestPaths?: readonly string[]
  readonly env: NodeJS.ProcessEnv
  readonly getRequirementsLayer: (forceRefresh: boolean, reqcoonUiUrl?: string) => Promise<LayerSnapshot>
  readonly getWorkflowsLayer: (forceRefresh: boolean, reqcoonUiUrl?: string) => Promise<LayerSnapshot>
  readonly getHealthLayer?: (forceRefresh: boolean) => Promise<LayerSnapshot>
  readonly getActivityLayer?: (forceRefresh: boolean) => Promise<LayerSnapshot>
  readonly fetchImpl?: typeof fetch
  readonly layerTimeoutMs?: number
  readonly runTracehoundCli?: (args: readonly string[], timeoutMs: number, env: NodeJS.ProcessEnv) => Promise<TracehoundCliResult>
}

let cachedCmoniqMapDistDir: string | null = null

/** Resolve the `dist/src` directory of the installed `@cmoniq/cmoniq-map` package. */
export function resolveCmoniqMapDistDir(): string {
  if (cachedCmoniqMapDistDir === null) {
    cachedCmoniqMapDistDir = dirname(fileURLToPath(import.meta.resolve("@cmoniq/cmoniq-map")))
  }
  return cachedCmoniqMapDistDir
}

/**
 * Load an allowlisted browser ESM file from `@cmoniq/cmoniq-map`'s `dist/src/` directory.
 * Returns `null` for unknown filenames or any path traversal attempt.
 */
export function loadCmoniqMapAssetJs(filename: string): string | null {
  if (!MAP_JS_ASSET_RE.test(filename)) return null
  const fullPath = join(resolveCmoniqMapDistDir(), filename)
  if (!existsSync(fullPath)) return null
  return readFileSync(fullPath, "utf8")
}

function normalizeToolToMapPart(rawName: string): string {
  const lower = rawName.trim().toLowerCase()
  if (lower.endsWith(PRO_SUFFIX)) {
    const base = lower.slice(0, -PRO_SUFFIX.length)
    if (PUBLIC_PART_ID_SET.has(base)) return base
  }
  return lower
}

function addPublicPartIfKnown(target: Set<string>, rawName: string | undefined): void {
  if (!rawName) return
  const normalized = normalizeToolToMapPart(rawName)
  if (PUBLIC_PART_ID_SET.has(normalized)) target.add(normalized)
}

function discoverWorkspaceProjectIds(
  workspaceRoot: string,
  manifestPaths?: readonly string[],
): readonly string[] {
  try {
    const paths = manifestPaths ? [...manifestPaths] : discoverWorkspaceManifests(workspaceRoot)
    const ids: string[] = []
    for (const p of paths) {
      try {
        ids.push(loadSystemManifest(p).id)
      } catch {
        // Skip unreadable manifests so map structure still renders.
      }
    }
    return ids
  } catch {
    return []
  }
}

/**
 * Determine which Cmoniq tool parts and custom overlay parts should be visible on the map.
 *
 * Always includes `reqcoon`, enabled tools from `cmoniq-tools.json`, known public Cmoniq
 * projects registered in the workspace, and custom non-public parts from a private overlay.
 */
export function resolveVisibleMapParts(
  workspaceProjectIds: readonly string[],
  env: NodeJS.ProcessEnv,
  overlay: MapOverlay | null,
): ReadonlySet<string> {
  const visible = new Set<string>([REQCOON_PART_ID])

  try {
    const registry = readCmoniqToolsRegistry(cmoniqToolsPath(env))
    for (const [toolName, entry] of Object.entries(registry.tools ?? {})) {
      if (entry?.enabled === false) continue
      addPublicPartIfKnown(visible, toolName)
    }
  } catch {
    // Fail open when the tools registry is malformed so the map still renders.
  }

  for (const projectId of workspaceProjectIds) {
    addPublicPartIfKnown(visible, projectId)
  }

  for (const part of overlay?.tools?.components ?? []) {
    if (!PUBLIC_PART_ID_SET.has(part.id)) visible.add(part.id)
  }

  return visible
}

function collectAvailableMarks(map: MapDocument): readonly string[] {
  const referenced = new Set<string>()
  for (const part of map.tools.components) {
    if (typeof part.mark === "string" && part.mark.length > 0) referenced.add(part.mark)
  }
  for (const node of map.topology?.nodes ?? []) {
    if (typeof node.mark === "string" && node.mark.length > 0) referenced.add(node.mark)
  }
  return [...referenced].filter((slug) => hasBrandMarkAsset(slug)).sort()
}

/**
 * Compose the visible map document for `GET /api/map` by merging `@cmoniq/cmoniq-map`'s public
 * base map with any optional private overlay from `~/.config/cmoniq/map.json`.
 */
export function buildReqcoonMapPayload(options: {
  readonly workspaceRoot: string
  readonly manifestPaths?: readonly string[]
  readonly env?: NodeJS.ProcessEnv
}): ReqcoonMapPayload {
  const env = options.env ?? process.env
  const extension = readMapExtension(env)
  const overlay = extension.map as MapOverlay | null
  const merged = mergeMaps(createPublicMap(), overlay)
  const workspaceProjectIds = discoverWorkspaceProjectIds(
    options.workspaceRoot,
    options.manifestPaths,
  )
  const visibleParts = resolveVisibleMapParts(workspaceProjectIds, env, overlay)
  const filtered = filterVisibleMap(merged, visibleParts)
  const prepared = prepareMapForRender(filtered)

  return {
    map: prepared.map,
    warnings: prepared.warnings,
    availableMarks: collectAvailableMarks(prepared.map),
    hasPrivateOverlay: extension.state === "loaded",
    privateMapError: extension.state === "invalid" ? extension.reason : null,
    layers: [
      { id: REQUIREMENTS_LAYER_ID, name: REQUIREMENTS_LAYER_NAME, endpoint: REQUIREMENTS_LAYER_ENDPOINT, timeoutMs: DEFAULT_LAYER_TIMEOUT_MS, defaultActive: true },
      { id: WORKFLOW_MAP_LAYER_ID, name: WORKFLOW_MAP_LAYER_NAME, endpoint: WORKFLOW_MAP_LAYER_ENDPOINT, timeoutMs: DEFAULT_LAYER_TIMEOUT_MS, defaultActive: false },
      { id: HEALTH_LAYER_ID, name: HEALTH_LAYER_NAME, endpoint: HEALTH_LAYER_ENDPOINT, timeoutMs: DEFAULT_LAYER_TIMEOUT_MS, defaultActive: false },
      { id: ACTIVITY_LAYER_ID, name: ACTIVITY_LAYER_NAME, endpoint: ACTIVITY_LAYER_ENDPOINT, timeoutMs: DEFAULT_LAYER_TIMEOUT_MS, defaultActive: false },
    ],
  }
}

function writeMapResponse(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string,
  extraHeaders: Record<string, string> = {},
): void {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    ...extraHeaders,
  })
  res.end(body)
}

function rejectNonReadMethod(res: ServerResponse): void {
  writeMapResponse(
    res,
    405,
    "application/json; charset=utf-8",
    JSON.stringify({ ok: false, error: "Method not allowed" }),
    { Allow: "GET, HEAD" },
  )
}

function sendLayerPromise(
  res: ServerResponse,
  isHead: boolean,
  promise: Promise<LayerSnapshot>,
  fallback: LayerSnapshot,
): void {
  promise
    .then((snapshot) => {
      const statusCode = snapshot.status === "unavailable" ? 503 : 200
      writeMapResponse(
        res,
        statusCode,
        "application/json; charset=utf-8",
        isHead ? "" : JSON.stringify(snapshot),
      )
    })
    .catch(() => {
      writeMapResponse(
        res,
        503,
        "application/json; charset=utf-8",
        isHead ? "" : JSON.stringify(fallback),
      )
    })
}

function resolveLayerRequest(
  urlPath: string,
  forceRefresh: boolean,
  selfUrl: string | undefined,
  ctx: ReqcoonMapRouteContext,
): { readonly promise: Promise<LayerSnapshot>; readonly fallback: LayerSnapshot } | null {
  const timeoutOpt = ctx.layerTimeoutMs !== undefined ? { timeoutMs: ctx.layerTimeoutMs } : {}
  const fetchOpt = ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}
  if (urlPath === REQUIREMENTS_LAYER_ENDPOINT) {
    return {
      promise: ctx.getRequirementsLayer(forceRefresh, selfUrl),
      fallback: buildUnavailableRequirementsLayer("Requirements evaluation failed"),
    }
  }
  if (urlPath === WORKFLOW_MAP_LAYER_ENDPOINT) {
    return {
      promise: ctx.getWorkflowsLayer(forceRefresh, selfUrl),
      fallback: buildUnavailableLayerSnapshot({ id: WORKFLOW_MAP_LAYER_ID, name: WORKFLOW_MAP_LAYER_NAME, reason: "Workflow layer evaluation failed" }),
    }
  }
  if (urlPath === HEALTH_LAYER_ENDPOINT) {
    return {
      promise: ctx.getHealthLayer ? ctx.getHealthLayer(forceRefresh) : fetchWotterHealthLayer({ env: ctx.env, forceRefresh, ...fetchOpt, ...timeoutOpt }),
      fallback: buildUnavailableLayerSnapshot({ id: HEALTH_LAYER_ID, name: HEALTH_LAYER_NAME, reason: "Could not load Health layer from wotter", ...timeoutOpt }),
    }
  }
  if (urlPath === ACTIVITY_LAYER_ENDPOINT) {
    return {
      promise: ctx.getActivityLayer
        ? ctx.getActivityLayer(forceRefresh)
        : fetchTracehoundActivityLayer({
            env: ctx.env,
            forceRefresh,
            ...fetchOpt,
            ...timeoutOpt,
            ...(ctx.runTracehoundCli ? { runTracehoundCli: ctx.runTracehoundCli } : {}),
          }),
      fallback: buildUnavailableLayerSnapshot({ id: ACTIVITY_LAYER_ID, name: ACTIVITY_LAYER_NAME, reason: "Could not load Activity layer from tracehound", ...timeoutOpt }),
    }
  }
  return null
}

/**
 * Handle read-only map HTTP routes (`/assets/cmoniq-map/*`, `/assets/brands/mark-*.svg`,
 * `/api/map`, `/api/map/layers/{requirements,workflows,health,activity}`).
 * Returns `true` when the request was handled.
 */
export function handleMapRouteRequest(
  req: IncomingMessage,
  res: ServerResponse,
  parsedUrl: URL,
  ctx: ReqcoonMapRouteContext,
): boolean {
  const urlPath = parsedUrl.pathname
  const method = req.method ?? "GET"
  const isRead = method === "GET" || method === "HEAD"
  const isHead = method === "HEAD"

  if (urlPath.startsWith("/assets/cmoniq-map/")) {
    if (!isRead) { rejectNonReadMethod(res); return true }
    const js = loadCmoniqMapAssetJs(urlPath.slice("/assets/cmoniq-map/".length))
    if (js === null) return false
    writeMapResponse(res, 200, "application/javascript; charset=utf-8", isHead ? "" : js, { "Cache-Control": "public, max-age=3600" })
    return true
  }

  const brandMarkMatch = BRAND_MARK_ROUTE_RE.exec(urlPath)
  if (brandMarkMatch) {
    if (!isRead) { rejectNonReadMethod(res); return true }
    const svg = readBrandMarkSvg(brandMarkMatch[1]!)
    if (svg === null) return false
    writeMapResponse(res, 200, "image/svg+xml; charset=utf-8", isHead ? "" : svg, { "Cache-Control": "public, max-age=3600" })
    return true
  }

  if (urlPath === "/api/map") {
    if (!isRead) { rejectNonReadMethod(res); return true }
    const payload = buildReqcoonMapPayload({
      workspaceRoot: ctx.workspaceRoot,
      ...(ctx.manifestPaths ? { manifestPaths: ctx.manifestPaths } : {}),
      env: ctx.env,
    })
    writeMapResponse(res, 200, "application/json; charset=utf-8", isHead ? "" : JSON.stringify(payload))
    return true
  }

  const forceRefresh = parsedUrl.searchParams.get("refresh") === "1"
  const selfUrl = req.headers.host ? `http://${req.headers.host}` : undefined
  const layerReq = resolveLayerRequest(urlPath, forceRefresh, selfUrl, ctx)
  if (layerReq) {
    if (!isRead) { rejectNonReadMethod(res); return true }
    sendLayerPromise(res, isHead, layerReq.promise, layerReq.fallback)
    return true
  }

  return false
}
