/**
 * `@cmoniq/cmoniq-map` `Requirements` layer builder for `reqcoon` (Step 8 of `shared-map`).
 *
 * Shows proven (`testStatus === "passed"`) and open (`alignmentState === "unimplemented"`)
 * requirements on each part badge, keeping outdated audit checks strictly inside the side
 * panel (`details[]`) so outdated audits never paint an outdated sign across every map box.
 */

import {
  DEFAULT_LAYER_TIMEOUT_MS,
  type LayerDetail,
  type LayerEntry,
  type LayerSnapshot,
  type LayerState,
} from "@cmoniq/cmoniq-map"
import type { SystemAlignmentReport, WorkspaceAlignmentReport } from "./report-types.js"

/** Canonical layer ID, display name, and loopback HTTP path for `reqcoon`'s Requirements layer. */
export const REQUIREMENTS_LAYER_ID = "reqcoon"
export const REQUIREMENTS_LAYER_NAME = "Requirements"
export const REQUIREMENTS_LAYER_ENDPOINT = "/api/map/layers/requirements"

/** Compact requirement counts for one project matching `reqcoon report`. */
export interface ProjectRequirementsLayerCounts {
  readonly total: number
  readonly proven: number
  readonly failedTests: number
  readonly open: number
  readonly drifted: number
  readonly currentAligned: number
  readonly currentDrifted: number
  readonly current: number
  readonly outdated: number
  readonly notAudited: number
  readonly hasAuditRecords: boolean
}

/** Optional formatting settings when projecting a workspace report into a map layer. */
export interface BuildRequirementsMapLayerOptions {
  /** Base URL of `reqcoon`'s Cockpit UI for external callers; omitted defaults to `#project=<id>`. */
  readonly reqcoonUiUrl?: string
  /** Explicit ISO-8601 timestamp for `checkedAt`; defaults to `report.generatedAt`. */
  readonly checkedAt?: string
}

/** Compute proven, open, drift, and audit-freshness counts for one evaluated project. */
export function summarizeProjectRequirementsForMap(
  system: SystemAlignmentReport,
): ProjectRequirementsLayerCounts {
  const total = system.srqs.length
  let proven = 0
  let failedTests = 0
  let open = 0
  let drifted = 0
  let currentAligned = 0
  let currentDrifted = 0
  let outdated = 0
  let notAudited = 0

  for (const srq of system.srqs) {
    if (srq.testStatus === "passed") proven += 1
    else if (srq.testStatus === "failed") failedTests += 1

    if (srq.alignmentState === "unimplemented") open += 1
    else if (srq.alignmentState === "drifted") drifted += 1

    switch (srq.agenticState.status) {
      case "aligned":
        currentAligned += 1
        break
      case "drifted":
        currentDrifted += 1
        break
      case "outdated":
        outdated += 1
        break
      default:
        notAudited += 1
        break
    }
  }

  const current = currentAligned + currentDrifted
  const hasAuditRecords = Boolean(system.reqoncile?.connected) || current > 0 || outdated > 0

  return {
    total,
    proven,
    failedTests,
    open,
    drifted,
    currentAligned,
    currentDrifted,
    current,
    outdated,
    notAudited,
    hasAuditRecords,
  }
}

/**
 * Derive the map part badge state from proven/open/drifted status alone.
 *
 * Outdated semantic audits NEVER downgrade the part state so they never appear as a sign on
 * the map canvas — they are reported strictly in the side panel `details[]`.
 */
export function requirementsPartLayerState(counts: ProjectRequirementsLayerCounts): LayerState {
  if (counts.failedTests > 0 || counts.drifted > 0) return "failed"
  if (counts.proven < counts.total || counts.open > 0) return "attention"
  return "ok"
}

function formatPartSummaryText(counts: ProjectRequirementsLayerCounts): string {
  const parts = [`${counts.proven} of ${counts.total} proven`]
  if (counts.open > 0) parts.push(`${counts.open} open`)
  if (counts.failedTests > 0) parts.push(`${counts.failedTests} failed`)
  else if (counts.drifted > 0) parts.push(`${counts.drifted} drifted`)
  return parts.join(" · ")
}

function formatAuditDetails(counts: ProjectRequirementsLayerCounts): readonly LayerDetail[] {
  if (!counts.hasAuditRecords) {
    return [
      {
        label: "Audit checks",
        text: "records unavailable",
        state: "attention",
      },
    ]
  }

  const details: LayerDetail[] = []
  if (counts.current > 0) {
    const breakdown =
      counts.currentDrifted > 0 && counts.currentAligned > 0
        ? `${counts.currentAligned} aligned, ${counts.currentDrifted} drifted`
        : counts.currentDrifted > 0
          ? `${counts.currentDrifted} drifted`
          : `${counts.currentAligned} aligned`
    details.push({
      label: "Current checks",
      text: `${counts.current} of ${counts.total} current (${breakdown})`,
      state: counts.currentDrifted > 0 ? "failed" : "ok",
    })
  }

  if (counts.outdated > 0) {
    details.push({
      label: "Outdated checks",
      text:
        counts.outdated === counts.total
          ? `all ${counts.total} checks are outdated`
          : `${counts.outdated} of ${counts.total} checks are outdated`,
      state: "attention",
    })
  }

  if (counts.notAudited > 0) {
    details.push({
      label: counts.current > 0 || counts.outdated > 0 ? "Not audited" : "Audit checks",
      text: `${counts.notAudited} of ${counts.total} not audited`,
      state: "attention",
    })
  }

  return details
}

/**
 * Build a compact `@cmoniq/cmoniq-map` `LayerSnapshot` for all projects in `report`.
 *
 * Each project with at least one requirement produces one `LayerEntry` keyed by `part: sys.id`
 * (which `cmoniq-map` matches against both `part.id` and `part.project`).
 */
export function buildRequirementsMapLayer(
  report: WorkspaceAlignmentReport,
  options: BuildRequirementsMapLayerOptions = {},
): LayerSnapshot {
  const baseUiUrl = options.reqcoonUiUrl?.replace(/\/+$/, "")
  const entries: LayerEntry[] = []

  for (const sys of report.systems) {
    if (sys.srqs.length === 0) continue
    const counts = summarizeProjectRequirementsForMap(sys)
    const link = baseUiUrl
      ? `${baseUiUrl}/#project=${encodeURIComponent(sys.id)}`
      : `#project=${encodeURIComponent(sys.id)}`
    entries.push({
      part: sys.id,
      state: requirementsPartLayerState(counts),
      text: formatPartSummaryText(counts),
      link,
      details: formatAuditDetails(counts),
    })
  }

  return {
    id: REQUIREMENTS_LAYER_ID,
    name: REQUIREMENTS_LAYER_NAME,
    status: "ready",
    checkedAt: options.checkedAt ?? report.generatedAt,
    timeoutMs: DEFAULT_LAYER_TIMEOUT_MS,
    entries,
  }
}

/** Build an honest `unavailable` Requirements layer snapshot with cleared entries. */
export function buildUnavailableRequirementsLayer(reason: string): LayerSnapshot {
  return {
    id: REQUIREMENTS_LAYER_ID,
    name: REQUIREMENTS_LAYER_NAME,
    status: "unavailable",
    reason,
    timeoutMs: DEFAULT_LAYER_TIMEOUT_MS,
    entries: [],
  }
}
