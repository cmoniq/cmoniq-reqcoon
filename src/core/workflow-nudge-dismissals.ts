/**
 * Local snooze and silence persistence for workflow rizzdeck-creation nudges (SRQ-REQ-102).
 *
 * Stored atomically under `<stateDir>/workflow-nudge-dismissals.json` with mode `0600`.
 * Supports per-project (`--project <id>`) and per-workflow (`--workflow <WF-ID>`) targets
 * with time-bounded snooze (`--for <duration>` / `--until <iso>`), permanent silence
 * (`--silence`), and restoration (`--clear`).
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { xdgStateHome } from "@cmoniq/cmoniq-config"

/** Filename storing workflow rizzdeck nudge dismissals inside reqcoon's state directory. */
export const WORKFLOW_NUDGE_DISMISSALS_FILENAME = "workflow-nudge-dismissals.json"

/** Schema version for the local workflow nudge dismissals file. */
const DISMISSALS_SCHEMA_VERSION = 1

/** Maximum snooze horizon in days (365 days) to catch accidental overflow typos. */
export const MAX_NUDGE_SNOOZE_DAYS = 365

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 60 * MS_PER_MINUTE
const MS_PER_DAY = 24 * MS_PER_HOUR
const MS_PER_WEEK = 7 * MS_PER_DAY
const MAX_NUDGE_SNOOZE_MS = MAX_NUDGE_SNOOZE_DAYS * MS_PER_DAY

const DURATION_PATTERN = /^(\d+(?:\.\d+)?)(m|h|d|w)$/i

/** Target granularity for a workflow rizzdeck nudge dismissal. */
export type WorkflowNudgeTargetKind = "project" | "workflow"

/** Mode of a persisted workflow rizzdeck nudge dismissal. */
export type WorkflowNudgeDismissMode = "snooze" | "silence"

/** One persisted dismissal entry (active snooze or permanent silence). */
export interface WorkflowNudgeDismissal {
  readonly targetKind: WorkflowNudgeTargetKind
  readonly targetId: string
  readonly mode: WorkflowNudgeDismissMode
  /** ISO-8601 expiry timestamp (present when `mode === "snooze"`). */
  readonly until?: string
  readonly updatedAt: string
}

/** Where reqcoon stores local workflow nudge dismissals. */
export interface WorkflowNudgeDismissalLocation {
  readonly env?: NodeJS.ProcessEnv
  readonly stateDir?: string
}

/** Input for creating or replacing one workflow nudge dismissal. */
export interface UpsertWorkflowNudgeDismissalInput {
  readonly targetKind: WorkflowNudgeTargetKind
  readonly targetId: string
  readonly mode: WorkflowNudgeDismissMode
  /** Required when `mode === "snooze"` (ISO-8601 timestamp strictly in the future). */
  readonly until?: string
}

/** Result of persisting a workflow nudge dismissal. */
export type UpsertWorkflowNudgeDismissalResult =
  | {
      readonly ok: true
      readonly entry: WorkflowNudgeDismissal
      readonly active: readonly WorkflowNudgeDismissal[]
      readonly path: string
    }
  | { readonly ok: false; readonly reason: string }

/** Result of clearing a workflow nudge dismissal. */
export interface ClearWorkflowNudgeDismissalResult {
  readonly removed: number
  readonly active: readonly WorkflowNudgeDismissal[]
  readonly path: string
}

/** Resolve the local state directory holding `workflow-nudge-dismissals.json`. */
export function resolveWorkflowNudgeStateDir(location: WorkflowNudgeDismissalLocation = {}): string {
  if (location.stateDir?.trim()) return location.stateDir.trim()
  const env = location.env ?? process.env
  const override = env.REQCOON_STATE_DIR?.trim()
  if (override) return override
  return join(xdgStateHome(env), "reqcoon")
}

/** Resolve the full path to `workflow-nudge-dismissals.json`. */
export function workflowNudgeDismissalsPath(location: WorkflowNudgeDismissalLocation = {}): string {
  return join(resolveWorkflowNudgeStateDir(location), WORKFLOW_NUDGE_DISMISSALS_FILENAME)
}

/** Normalize a dismissal target identifier (`WF-*` uppercased, project trimmed). */
export function normalizeDismissTargetId(kind: WorkflowNudgeTargetKind, raw: string): string {
  const trimmed = raw.trim()
  return kind === "workflow" ? trimmed.toUpperCase() : trimmed
}

/**
 * Parse a positive human snooze duration such as `30m`, `12h`, `7d`, or `2w` into milliseconds.
 * Returns `undefined` for malformed, zero/negative, or overly long (`> 365d`) durations.
 */
export function parseNudgeSnoozeDurationMs(raw: string): number | undefined {
  const match = DURATION_PATTERN.exec(raw.trim())
  if (!match) return undefined
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount <= 0) return undefined
  const unit = match[2]!.toLowerCase()
  const multiplier =
    unit === "m" ? MS_PER_MINUTE : unit === "h" ? MS_PER_HOUR : unit === "d" ? MS_PER_DAY : MS_PER_WEEK
  const ms = Math.round(amount * multiplier)
  if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_NUDGE_SNOOZE_MS) return undefined
  return ms
}

function isEntryActive(entry: WorkflowNudgeDismissal, nowMs: number): boolean {
  if (entry.mode === "silence") return true
  if (!entry.until) return false
  const untilMs = Date.parse(entry.until)
  return !Number.isNaN(untilMs) && untilMs > nowMs
}

/** Read all currently active (silenced or unexpired snoozed) workflow nudge dismissals. */
export function readActiveWorkflowNudgeDismissals(
  location: WorkflowNudgeDismissalLocation = {},
  now: Date = new Date(),
): WorkflowNudgeDismissal[] {
  const filePath = workflowNudgeDismissalsPath(location)
  if (!existsSync(filePath)) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown
  } catch {
    return []
  }
  const rawEntries =
    parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as { entries?: unknown }).entries)
      ? ((parsed as { entries: unknown[] }).entries)
      : []
  const nowMs = now.getTime()
  const active: WorkflowNudgeDismissal[] = []
  for (const item of rawEntries) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue
    const rec = item as Partial<WorkflowNudgeDismissal>
    if (rec.targetKind !== "project" && rec.targetKind !== "workflow") continue
    if (typeof rec.targetId !== "string" || rec.targetId.trim().length === 0) continue
    if (rec.mode !== "snooze" && rec.mode !== "silence") continue
    const normalizedId = normalizeDismissTargetId(rec.targetKind, rec.targetId)
    let untilIso: string | undefined
    if (rec.mode === "snooze") {
      if (typeof rec.until !== "string") continue
      const parsedUntil = Date.parse(rec.until)
      if (Number.isNaN(parsedUntil)) continue
      untilIso = new Date(parsedUntil).toISOString()
    }
    const entry: WorkflowNudgeDismissal = {
      targetKind: rec.targetKind,
      targetId: normalizedId,
      mode: rec.mode,
      ...(untilIso ? { until: untilIso } : {}),
      updatedAt:
        typeof rec.updatedAt === "string" && !Number.isNaN(Date.parse(rec.updatedAt))
          ? rec.updatedAt
          : now.toISOString(),
    }
    if (isEntryActive(entry, nowMs)) active.push(entry)
  }
  return active
}

function writeDismissalsAtomically(filePath: string, entries: readonly WorkflowNudgeDismissal[]): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  const payload = { schemaVersion: DISMISSALS_SCHEMA_VERSION, entries }
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  chmodSync(tmp, 0o600)
  renameSync(tmp, filePath)
}

/** Validate and persist a snooze or silence dismissal atomically (mode `0600`). */
export function upsertWorkflowNudgeDismissal(
  location: WorkflowNudgeDismissalLocation,
  input: UpsertWorkflowNudgeDismissalInput,
  now: Date = new Date(),
): UpsertWorkflowNudgeDismissalResult {
  const targetId = normalizeDismissTargetId(input.targetKind, input.targetId)
  if (!targetId) {
    return { ok: false, reason: `target ${input.targetKind} identifier must not be empty` }
  }
  let normalizedUntil: string | undefined
  if (input.mode === "snooze") {
    if (!input.until || input.until.trim().length === 0) {
      return { ok: false, reason: "snooze dismissal requires an ISO-8601 expiry timestamp" }
    }
    const untilMs = Date.parse(input.until.trim())
    if (Number.isNaN(untilMs)) {
      return { ok: false, reason: `invalid --until timestamp ${JSON.stringify(input.until)}` }
    }
    if (untilMs <= now.getTime()) {
      return { ok: false, reason: `--until timestamp must be in the future: ${input.until}` }
    }
    normalizedUntil = new Date(untilMs).toISOString()
  }

  const entry: WorkflowNudgeDismissal = {
    targetKind: input.targetKind,
    targetId,
    mode: input.mode,
    ...(normalizedUntil ? { until: normalizedUntil } : {}),
    updatedAt: now.toISOString(),
  }
  const existing = readActiveWorkflowNudgeDismissals(location, now).filter(
    (item) => !(item.targetKind === entry.targetKind && item.targetId === entry.targetId),
  )
  const active = [...existing, entry].sort((a, b) =>
    `${a.targetKind}:${a.targetId}`.localeCompare(`${b.targetKind}:${b.targetId}`),
  )
  const filePath = workflowNudgeDismissalsPath(location)
  writeDismissalsAtomically(filePath, active)
  return { ok: true, entry, active, path: filePath }
}

/** Remove any stored snooze or silence for `(targetKind, targetId)` and restore nudges. */
export function clearWorkflowNudgeDismissal(
  location: WorkflowNudgeDismissalLocation,
  targetKind: WorkflowNudgeTargetKind,
  rawTargetId: string,
  now: Date = new Date(),
): ClearWorkflowNudgeDismissalResult {
  const targetId = normalizeDismissTargetId(targetKind, rawTargetId)
  const existing = readActiveWorkflowNudgeDismissals(location, now)
  const kept = existing.filter((item) => !(item.targetKind === targetKind && item.targetId === targetId))
  const removed = existing.length - kept.length
  const filePath = workflowNudgeDismissalsPath(location)
  if (removed > 0 || existsSync(filePath)) {
    writeDismissalsAtomically(filePath, kept)
  }
  return { removed, active: kept, path: filePath }
}

/** Whether nudges for `(project, workflowId)` are currently suppressed by any active dismissal. */
export function isWorkflowNudgeSuppressed(
  project: string,
  workflowId: string,
  dismissals: readonly WorkflowNudgeDismissal[] | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!dismissals || dismissals.length === 0) return false
  const normProject = normalizeDismissTargetId("project", project)
  const normWorkflow = normalizeDismissTargetId("workflow", workflowId)
  return dismissals.some((entry) => {
    if (!isEntryActive(entry, nowMs)) return false
    if (entry.targetKind === "workflow") return entry.targetId === normWorkflow
    return entry.targetId === normProject
  })
}
