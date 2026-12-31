/**
 * `@cmoniq/cmoniq-map` `Workflows` layer projection and generic edge-lens builder (SRQ-REQ-097).
 *
 * Emits per-project workflow summaries (`entries[]`), per-workflow inspector details with
 * generic `LayerDetail.lens` payloads for every workflow declaring `Connections:`, optional
 * top-level `LayerSnapshot.lenses` for cross-tool workspace projects not represented by a
 * single public part, and per-edge `connections[]` marks.
 */

import {
  DEFAULT_LAYER_TIMEOUT_MS,
  findWorstLayerState,
  PUBLIC_PART_IDS,
  type ConnectionLayerEntry,
  type LayerDetail,
  type LayerEntry,
  type LayerLens,
  type LayerLensEdge,
  type LayerSnapshot,
  type LayerState,
} from "@cmoniq/cmoniq-map"
import type { WorkspaceAlignmentReport } from "./report-types.js"
import type { EvaluatedWorkflowNode } from "./workflow-types.js"

const PUBLIC_PART_ID_SET = new Set<string>(PUBLIC_PART_IDS)
const PRO_SUFFIX = "-pro"

/** Canonical layer ID and display label for `reqcoon`'s workflow overlay on `cmoniq-map`. */
export const WORKFLOW_MAP_LAYER_ID = "reqcoon-workflows"
export const WORKFLOW_MAP_LAYER_NAME = "Workflows"

function normalizeProPart(part: string): string {
  if (part.endsWith(PRO_SUFFIX)) {
    const base = part.slice(0, -PRO_SUFFIX.length)
    if (PUBLIC_PART_ID_SET.has(base)) return base
  }
  return part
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
 * Build a generic `@cmoniq/cmoniq-map` `LayerLens` for one workflow with declared `Connections:`.
 *
 * Returns `undefined` when the workflow declares no connections so focus buttons only appear
 * for workflows that actually trace a path across the tools-level map.
 */
export function buildWorkflowLayerLens(
  systemId: string,
  wf: EvaluatedWorkflowNode,
): LayerLens | undefined {
  if (wf.connections.length === 0) return undefined
  const edges: LayerLensEdge[] = wf.connections.map((conn, index) => ({
    from: normalizeProPart(conn.from),
    to: normalizeProPart(conn.to),
    type: conn.type,
    step: String(index + 1),
  }))
  return {
    id: `${systemId}:${wf.id}`,
    title: `${wf.id} — ${wf.title}`,
    note: `${wf.kind} workflow · ${edges.length} connection${edges.length === 1 ? "" : "s"}`,
    edges,
  }
}

/**
 * Build a `@cmoniq/cmoniq-map` `LayerSnapshot` summarizing workflows per project part
 * (`entries` + `details[]` with `LayerDetail.lens`), per traversed map connection
 * (`connections[]`), and top-level `lenses[]` for cross-tool non-part workspace workflows.
 */
export function buildWorkflowMapLayer(
  report: WorkspaceAlignmentReport,
  options: { readonly reqcoonUiUrl?: string; readonly checkedAt?: string } = {},
): LayerSnapshot {
  const baseUiUrl = options.reqcoonUiUrl?.replace(/\/+$/, "")
  const entries: LayerEntry[] = []
  const topLevelLenses: LayerLens[] = []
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
    const isTopLevelWorkspaceProject = !PUBLIC_PART_ID_SET.has(normalizeProPart(sys.id))
    const details: LayerDetail[] = workflows.map((wf) => {
      const lens = buildWorkflowLayerLens(sys.id, wf)
      if (lens !== undefined && isTopLevelWorkspaceProject) {
        topLevelLenses.push(lens)
      }
      return {
        label: `${wf.id} (${wf.kind})`,
        text: wf.title,
        state: workflowLayerState(wf),
        ...(baseUiUrl
          ? { link: `${baseUiUrl}/#project=${encodeURIComponent(sys.id)}&node=${encodeURIComponent(wf.id)}` }
          : {}),
        ...(lens !== undefined ? { lens } : {}),
      }
    })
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

  topLevelLenses.sort((left, right) => left.id.localeCompare(right.id))

  return {
    id: WORKFLOW_MAP_LAYER_ID,
    name: WORKFLOW_MAP_LAYER_NAME,
    status: "ready",
    checkedAt: options.checkedAt ?? report.generatedAt,
    timeoutMs: DEFAULT_LAYER_TIMEOUT_MS,
    entries,
    connections,
    ...(topLevelLenses.length > 0 ? { lenses: topLevelLenses } : {}),
  }
}
