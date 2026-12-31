/**
 * Live `@cmoniq/cmoniq-map` integration for multi-kind workflows (SRQ-REQ-097).
 *
 * Uses `@cmoniq/cmoniq-config`'s `readConnectionData()` and `@cmoniq/cmoniq-map`'s
 * `resolveConnectionMap()` / `checkConnections()` to:
 * 1. Validate workflow `Connections:` (`from -> to (type)`) against the live map with
 *    exact `SRQ-REQ-096` `not-checkable` fallback for non-public parts when no personal
 *    extension is loaded.
 * 2. Validate optional `Map view:` IDs against merged map views.
 * 3. Attach runtime-only `place` and check status to evaluated workflows (never stored in
 *    `system-version` snapshots per SRQ-REQ-007).
 * 4. Build a `@cmoniq/cmoniq-map`-compatible `LayerSnapshot` (`entries` per part +
 *    `connections` per edge) for `wotter`, `reqcoon`, and `tracehound-pro`.
 * 5. Resolve `<root>:<path>` map `src` files to affected workflows for `reqcoon impact`.
 */

import { readConnectionData, type ConnectionData } from "@cmoniq/cmoniq-config"
import {
  checkConnections,
  createPublicMap,
  DEFAULT_LAYER_TIMEOUT_MS,
  findWorstLayerState,
  mergeMaps,
  PUBLIC_PART_IDS,
  resolveConnectionMap,
  type CheckedConnection,
  type ConnectionLayerEntry,
  type ConnectionMap,
  type LayerDetail,
  type LayerEntry,
  type LayerSnapshot,
  type LayerState,
  type MapDocument,
  type MapOverlay,
  type PlacedConnection,
} from "@cmoniq/cmoniq-map"
import { homedir } from "node:os"
import { relative, resolve } from "node:path"
import type { AlignmentFinding } from "./findings.js"
import type { SystemAlignmentReport, WorkspaceAlignmentReport } from "./report-types.js"
import type {
  EvaluatedWorkflowConnection,
  EvaluatedWorkflowNode,
  ParsedWorkflowSection,
} from "./workflow-types.js"

const PUBLIC_PART_ID_SET = new Set<string>(PUBLIC_PART_IDS)
const PRO_SUFFIX = "-pro"

/** Canonical layer ID and display label for `reqcoon`'s workflow overlay on `cmoniq-map`. */
export const WORKFLOW_MAP_LAYER_ID = "reqcoon-workflows"
export const WORKFLOW_MAP_LAYER_NAME = "Workflows"

/** Resolved connection map, live checks, and merged document cached once per evaluation run. */
export interface WorkflowMapContext {
  readonly connectionData: ConnectionData
  readonly connectionMap: ConnectionMap
  readonly checkedConnections: readonly CheckedConnection[]
  readonly mergedMap: MapDocument
  readonly extensionLoaded: boolean
  readonly roots: Readonly<Record<string, string>>
  readonly viewIds: ReadonlySet<string>
}

/**
 * Safely read local machine connection data via `@cmoniq/cmoniq-config`.
 *
 * Fails open with an empty public-only `ConnectionData` when the tools registry is malformed
 * or unreadable in an isolated sandbox so `reqcoon report` stays strictly report-only.
 */
export function loadSafeConnectionData(env: NodeJS.ProcessEnv = process.env): ConnectionData {
  try {
    return readConnectionData(env)
  } catch {
    return {
      installedTools: [],
      machineAddresses: [],
      env: { ...env },
      extension: { state: "absent", map: null },
      readFile: () => ({ state: "missing" }),
    }
  }
}

/** Build a reusable `@cmoniq/cmoniq-map` evaluation context from machine connection data. */
export function createWorkflowMapContext(connectionData?: ConnectionData): WorkflowMapContext {
  const data = connectionData ?? loadSafeConnectionData()
  const base = createPublicMap()
  const extensionOverlay = data.extension.map as MapOverlay | null
  const mergedMap = mergeMaps(base, extensionOverlay)
  const connectionMap = resolveConnectionMap(data, base)
  const checkedConnections = checkConnections(data, base)
  const viewIds = new Set((mergedMap.tools.views ?? []).map((view) => view.id))
  return {
    connectionData: data,
    connectionMap,
    checkedConnections,
    mergedMap,
    extensionLoaded: data.extension.state === "loaded",
    roots: extensionOverlay?.roots ?? {},
    viewIds,
  }
}

function normalizeProPart(part: string): string {
  if (part.endsWith(PRO_SUFFIX)) {
    const base = part.slice(0, -PRO_SUFFIX.length)
    if (PUBLIC_PART_ID_SET.has(base)) return base
  }
  return part
}

function matchesEdge(
  candidate: { readonly from: string; readonly to: string; readonly type: string },
  target: { readonly from: string; readonly to: string; readonly type: string },
): boolean {
  return (
    candidate.type === target.type &&
    normalizeProPart(candidate.from) === normalizeProPart(target.from) &&
    normalizeProPart(candidate.to) === normalizeProPart(target.to)
  )
}

function connectionSources(connection: PlacedConnection): readonly string[] {
  if (!connection.src) return []
  return typeof connection.src === "string" ? [connection.src] : [...connection.src]
}

/**
 * Evaluate a workflow's optional `Connections:` and `Map view:` against `@cmoniq/cmoniq-map`.
 *
 * Mirrors `SRQ-REQ-096`: a missing connection naming a non-public part while the personal
 * extension is not loaded is reported as `not-checkable` (no error finding), whereas a missing
 * connection with public endpoints or a loaded personal extension emits a report-only warning.
 */
export function evaluateWorkflowMapLinks(
  section: ParsedWorkflowSection,
  mapContext: WorkflowMapContext,
  findings: AlignmentFinding[],
): {
  readonly connectionStates?: readonly EvaluatedWorkflowConnection[]
  readonly mapViewStatus?: "ok" | "missing" | "not-checkable"
} {
  let connectionStates: EvaluatedWorkflowConnection[] | undefined
  if (section.connections.length > 0) {
    connectionStates = section.connections.map((ref): EvaluatedWorkflowConnection => {
      const matched = mapContext.connectionMap.connections.find((conn) => matchesEdge(conn, ref))
      const checked = mapContext.checkedConnections.find((conn) => matchesEdge(conn, ref))
      if (matched) {
        const src = connectionSources(matched)
        return {
          from: ref.from,
          to: ref.to,
          type: ref.type,
          status: "ok",
          place: matched.place,
          ...(matched.recommended ? { recommended: true as const } : {}),
          ...(checked ? { checkResult: checked.result } : {}),
          ...(checked?.address ? { address: checked.address } : {}),
          ...(checked?.reason ? { reason: checked.reason } : {}),
          ...(checked?.wayOut ? { wayOut: checked.wayOut } : {}),
          ...(src.length > 0 ? { src } : {}),
        }
      }

      const bothPublic =
        PUBLIC_PART_ID_SET.has(normalizeProPart(ref.from)) &&
        PUBLIC_PART_ID_SET.has(normalizeProPart(ref.to))
      if (!mapContext.extensionLoaded && !bothPublic) {
        return {
          from: ref.from,
          to: ref.to,
          type: ref.type,
          status: "not-checkable",
          reason: `Personal map extension is ${mapContext.connectionData.extension.state} and "${ref.from} -> ${ref.to} (${ref.type})" names a non-public part`,
          wayOut: "Configure ~/.config/cmoniq/map.json (or CMONIQ_MAP_FILE) to validate private map connections",
        }
      }

      const message = `${section.id}: declared connection "${ref.from} -> ${ref.to} (${ref.type})" is not in cmoniq-map`
      findings.push({
        severity: "warning",
        kind: "unknown-workflow-connection",
        nodeId: section.id,
        path: section.file,
        message,
      })
      return {
        from: ref.from,
        to: ref.to,
        type: ref.type,
        status: "missing",
        reason: message,
        wayOut: "Correct the connection in WORKFLOWS.md or add it to @cmoniq/cmoniq-map / personal map extension",
      }
    })
  }

  let mapViewStatus: "ok" | "missing" | "not-checkable" | undefined
  if (section.mapView) {
    if (mapContext.viewIds.has(section.mapView)) {
      mapViewStatus = "ok"
    } else if (!mapContext.extensionLoaded) {
      mapViewStatus = "not-checkable"
    } else {
      mapViewStatus = "missing"
      findings.push({
        severity: "warning",
        kind: "unknown-workflow-map-view",
        nodeId: section.id,
        path: section.file,
        message: `${section.id}: declared Map view "${section.mapView}" does not exist in cmoniq-map (known views: ${[...mapContext.viewIds].sort().join(", ") || "none"})`,
      })
    }
  }

  return {
    ...(connectionStates ? { connectionStates } : {}),
    ...(mapViewStatus ? { mapViewStatus } : {}),
  }
}

function workflowLayerState(wf: EvaluatedWorkflowNode): LayerState {
  if (wf.proofs.some((p) => !p.exists) || !wf.valid) return "failed"
  if (
    wf.proofs.some((p) => !p.tagged) ||
    wf.mapViewStatus === "missing" ||
    (wf.connectionStates ?? []).some(
      (c) => c.status === "missing" || c.checkResult === "wrong" || c.place === "not-installed",
    )
  ) {
    return "attention"
  }
  return "ok"
}

function formatKindBreakdown(workflows: readonly EvaluatedWorkflowNode[]): string {
  const counts = new Map<string, number>()
  for (const wf of workflows) {
    counts.set(wf.kind, (counts.get(wf.kind) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([kind, count]) => `${count} ${kind}`)
    .join(", ")
}

/**
 * Build a `@cmoniq/cmoniq-map` `LayerSnapshot` summarizing workflows per project part
 * (`entries` + `details[]`) and per traversed map connection (`connections[]`).
 */
export function buildWorkflowMapLayer(
  report: WorkspaceAlignmentReport,
  options: { readonly reqcoonUiUrl?: string; readonly checkedAt?: string } = {},
): LayerSnapshot {
  const baseUiUrl = options.reqcoonUiUrl?.replace(/\/+$/, "")
  const entries: LayerEntry[] = []
  const edgeAccumulator = new Map<
    string,
    { readonly from: string; readonly to: string; readonly type: string; readonly workflows: EvaluatedWorkflowNode[] }
  >()

  for (const sys of report.systems) {
    const workflows = sys.workflows ?? []
    if (workflows.length === 0) continue
    const states = workflows.map(workflowLayerState)
    const worst = findWorstLayerState(states) ?? "ok"
    const validCount = workflows.filter((wf) => wf.valid).length
    const details: LayerDetail[] = workflows.map((wf) => ({
      label: `${wf.id} (${wf.kind})`,
      text: wf.title,
      state: workflowLayerState(wf),
      ...(baseUiUrl
        ? { link: `${baseUiUrl}/#project=${encodeURIComponent(sys.id)}&node=${encodeURIComponent(wf.id)}` }
        : {}),
    }))
    entries.push({
      part: sys.id,
      state: worst,
      text: `${workflows.length} workflow${workflows.length === 1 ? "" : "s"} (${formatKindBreakdown(workflows)}) — ${validCount}/${workflows.length} valid`,
      ...(baseUiUrl ? { link: `${baseUiUrl}/#project=${encodeURIComponent(sys.id)}` } : {}),
      details,
    })

    for (const wf of workflows) {
      for (const conn of wf.connections) {
        const key = `${normalizeProPart(conn.from)}|${normalizeProPart(conn.to)}|${conn.type}`
        const existing = edgeAccumulator.get(key)
        if (existing) {
          existing.workflows.push(wf)
        } else {
          edgeAccumulator.set(key, {
            from: normalizeProPart(conn.from),
            to: normalizeProPart(conn.to),
            type: conn.type,
            workflows: [wf],
          })
        }
      }
    }
  }

  const connections: ConnectionLayerEntry[] = [...edgeAccumulator.values()]
    .sort((a, b) => `${a.from}:${a.to}:${a.type}`.localeCompare(`${b.from}:${b.to}:${b.type}`))
    .map((group) => ({
      from: group.from,
      to: group.to,
      type: group.type,
      state: findWorstLayerState(group.workflows.map(workflowLayerState)) ?? "ok",
      text: `Workflows: ${group.workflows.map((wf) => `${wf.id} (${wf.kind})`).join(", ")}`,
    }))

  return {
    id: WORKFLOW_MAP_LAYER_ID,
    name: WORKFLOW_MAP_LAYER_NAME,
    status: "ready",
    checkedAt: options.checkedAt ?? report.generatedAt,
    timeoutMs: DEFAULT_LAYER_TIMEOUT_MS,
    entries,
    connections,
  }
}

function expandRootPath(rawFolder: string): string {
  if (rawFolder === "~") return homedir()
  if (rawFolder.startsWith("~/")) return resolve(homedir(), rawFolder.slice(2))
  return resolve(rawFolder)
}

/**
 * Resolve changed paths matching any `<root>:<path>` source of a `cmoniq-map` connection
 * back to the workflows whose `Connections:` traverse that edge (for `reqcoon impact`).
 */
export function matchChangedPathsToMapWorkflows(
  workspaceRoot: string,
  systems: readonly SystemAlignmentReport[],
  changedPaths: readonly string[],
  mapContext: WorkflowMapContext,
): ReadonlyMap<string, readonly { readonly workflow: EvaluatedWorkflowNode; readonly systemId: string; readonly reason: string }[]> {
  const hitsByWorkflowKey = new Map<
    string,
    Array<{ readonly workflow: EvaluatedWorkflowNode; readonly systemId: string; readonly reason: string }>
  >()
  if (changedPaths.length === 0) return hitsByWorkflowKey

  const normalizedChanged = new Set(
    changedPaths.map((p) => p.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase()),
  )
  const resolvedWsRoot = resolve(workspaceRoot)

  const matchingEdges: Array<{ readonly conn: PlacedConnection; readonly matchedSrc: string }> = []
  for (const conn of mapContext.connectionMap.connections) {
    for (const rawSrc of connectionSources(conn)) {
      const colonIdx = rawSrc.indexOf(":")
      if (colonIdx <= 0) continue
      const rootName = rawSrc.slice(0, colonIdx)
      const relPath = rawSrc.slice(colonIdx + 1).replace(/\\/g, "/").replace(/^\.\//, "")
      if (!relPath) continue
      const rootFolder = mapContext.roots[rootName]
      let candidateRel = relPath
      if (rootFolder) {
        const abs = resolve(expandRootPath(rootFolder), relPath)
        const wsRel = relative(resolvedWsRoot, abs).replace(/\\/g, "/")
        if (wsRel && !wsRel.startsWith("..")) candidateRel = wsRel
      }
      const lower = candidateRel.toLowerCase()
      const hit = [...normalizedChanged].some(
        (needle) => lower === needle || lower.endsWith(`/${needle}`) || needle.endsWith(`/${lower}`),
      )
      if (hit) {
        matchingEdges.push({ conn, matchedSrc: candidateRel })
        break
      }
    }
  }

  if (matchingEdges.length === 0) return hitsByWorkflowKey

  for (const sys of systems) {
    for (const wf of sys.workflows ?? []) {
      for (const edgeRef of wf.connections) {
        for (const { conn, matchedSrc } of matchingEdges) {
          if (!matchesEdge(conn, edgeRef)) continue
          const key = `${sys.id}:${wf.id}`
          const list = hitsByWorkflowKey.get(key) ?? []
          list.push({
            workflow: wf,
            systemId: sys.id,
            reason: `map-connection:${edgeRef.from}->${edgeRef.to}(${edgeRef.type}):${matchedSrc}`,
          })
          hitsByWorkflowKey.set(key, list)
        }
      }
    }
  }

  return hitsByWorkflowKey
}
