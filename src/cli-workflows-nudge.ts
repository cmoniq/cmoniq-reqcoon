/**
 * `reqcoon workflows nudge dismiss` CLI subcommand (`SRQ-REQ-102`).
 *
 * Persists local snooze (`--for`, `--until`), permanent silence (`--silence`), or
 * restoration (`--clear`) for a project (`--project <id>`) or workflow (`--workflow <WF-ID>`),
 * exiting `0` on valid updates and `2` on invalid flags without blocking workflow checks.
 */

import { readFlag, readPositionals } from "./cli-args.js"
import type { LevelNode } from "./cli-levels.js"
import { REQCOON_VALUE_FLAGS } from "./cli-level-tree.js"
import {
  clearWorkflowNudgeDismissal,
  parseNudgeSnoozeDurationMs,
  upsertWorkflowNudgeDismissal,
  type WorkflowNudgeTargetKind,
} from "./core/workflow-nudge-dismissals.js"
import { WORKFLOW_ID_PATTERN } from "./core/workflow-types.js"
import { eventOf } from "./logging/events.js"
import { reportRefusal } from "./logging/output.js"

const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/i
const DISMISS_USAGE =
  "reqcoon workflows nudge dismiss (--project <id> | --workflow <WF-ID>) (--for <duration> | --until <iso> | --silence | --clear) [--root <dir>] [--json]"

/** CLI level descriptor for `reqcoon workflows nudge dismiss`. */
export const WORKFLOWS_NUDGE_LEVEL: LevelNode = {
  name: "nudge",
  summary: "manage non-blocking rizzdeck-creation nudges for workflows with Step commands",
  usage: "dismiss (--project <id> | --workflow <WF-ID>) (--for <duration> | --until <iso> | --silence | --clear) [--root <dir>] [--json]",
  flags: ["--root", "--json"],
  children: [
    {
      name: "dismiss",
      summary: "snooze, silence, or clear rizzdeck-creation nudges for a project or workflow",
      usage: "(--project <id> | --workflow <WF-ID>) (--for <duration> | --until <iso> | --silence | --clear) [--root <dir>] [--json]",
      flags: ["--root", "--project", "--workflow", "--for", "--until", "--silence", "--clear", "--json"],
      children: [],
    },
  ],
}

function refuseDismiss(cause: string): number {
  reportRefusal(
    `REFUSED: ${cause}\n  Run: ${DISMISS_USAGE}`,
    eventOf("reqcoon", "cli", "refused"),
  )
  return 2
}

function readStrictFlagValue(args: readonly string[], flag: string): string | undefined {
  const raw = readFlag(args, flag)
  if (raw === undefined || raw.startsWith("-")) return undefined
  return raw.trim() || undefined
}

/** Run `reqcoon workflows nudge [dismiss ...]` subcommand. */
export async function runWorkflowsNudgeCommand(
  nudgeArgs: readonly string[],
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  const [sub, ...subRest] = nudgeArgs
  if (!sub) {
    await writeOut(`Usage:\n  ${DISMISS_USAGE}\n`)
    return 0
  }
  if (sub !== "dismiss") {
    return refuseDismiss(`unknown workflows nudge subcommand "${sub}".`)
  }

  const asJson = subRest.includes("--json")
  const positionals = readPositionals(subRest, REQCOON_VALUE_FLAGS)
  if (positionals.length > 0) {
    return refuseDismiss(`unexpected positional argument(s): ${positionals.join(", ")}.`)
  }

  const hasProject = subRest.includes("--project")
  const hasWorkflow = subRest.includes("--workflow")
  if (hasProject && hasWorkflow) {
    return refuseDismiss("pass either --project <id> or --workflow <WF-ID>, not both.")
  }
  if (!hasProject && !hasWorkflow) {
    return refuseDismiss("pass either --project <id> or --workflow <WF-ID>.")
  }

  let targetKind: WorkflowNudgeTargetKind
  let targetId: string
  if (hasProject) {
    const val = readStrictFlagValue(subRest, "--project")
    if (!val || !PROJECT_ID_PATTERN.test(val)) {
      return refuseDismiss(`invalid --project value ${JSON.stringify(val ?? "")}.`)
    }
    targetKind = "project"
    targetId = val
  } else {
    const val = readStrictFlagValue(subRest, "--workflow")
    if (!val || !WORKFLOW_ID_PATTERN.test(val.toUpperCase())) {
      return refuseDismiss(`invalid --workflow value ${JSON.stringify(val ?? "")} (expected WF-<PREFIX>-NN).`)
    }
    targetKind = "workflow"
    targetId = val.toUpperCase()
  }

  const hasFor = subRest.includes("--for")
  const hasUntil = subRest.includes("--until")
  const hasSilence = subRest.includes("--silence")
  const hasClear = subRest.includes("--clear")
  const modeCount = Number(hasFor) + Number(hasUntil) + Number(hasSilence) + Number(hasClear)
  if (modeCount === 0) {
    return refuseDismiss("specify one action: --for <duration>, --until <iso>, --silence, or --clear.")
  }
  if (modeCount > 1) {
    return refuseDismiss("pass only one of --for, --until, --silence, or --clear.")
  }

  const now = new Date()
  const location = { env: process.env }

  if (hasClear) {
    const result = clearWorkflowNudgeDismissal(location, targetKind, targetId, now)
    if (asJson) {
      await writeOut(
        `${JSON.stringify({ ok: true, action: "clear", targetKind, targetId, removed: result.removed, activeCount: result.active.length, path: result.path }, null, 2)}\n`,
      )
      return 0
    }
    const label = `${targetKind} ${targetId}`
    await writeOut(
      result.removed > 0
        ? `Cleared workflow rizzdeck nudge dismissal for ${label}.\n`
        : `No active workflow rizzdeck nudge dismissal for ${label}.\n`,
    )
    return 0
  }

  let mode: "snooze" | "silence" = "silence"
  let untilIso: string | undefined
  if (hasFor) {
    const rawDuration = readStrictFlagValue(subRest, "--for")
    if (!rawDuration) {
      return refuseDismiss("--for requires a duration such as 30m, 12h, 7d, or 2w.")
    }
    const durationMs = parseNudgeSnoozeDurationMs(rawDuration)
    if (durationMs === undefined) {
      return refuseDismiss(`invalid --for duration ${JSON.stringify(rawDuration)} (expected e.g. 30m, 12h, 7d, 2w; max 365d).`)
    }
    mode = "snooze"
    untilIso = new Date(now.getTime() + durationMs).toISOString()
  } else if (hasUntil) {
    const rawUntil = readStrictFlagValue(subRest, "--until")
    if (!rawUntil) {
      return refuseDismiss("--until requires an ISO-8601 timestamp with timezone.")
    }
    mode = "snooze"
    untilIso = rawUntil
  }

  const saved = upsertWorkflowNudgeDismissal(
    location,
    { targetKind, targetId, mode, ...(untilIso ? { until: untilIso } : {}) },
    now,
  )
  if (!saved.ok) return refuseDismiss(saved.reason)

  if (asJson) {
    await writeOut(
      `${JSON.stringify({ ok: true, action: mode, dismissal: saved.entry, activeCount: saved.active.length, path: saved.path }, null, 2)}\n`,
    )
    return 0
  }

  const scope = `${saved.entry.targetKind} ${saved.entry.targetId}`
  const clearHint = `reqcoon workflows nudge dismiss --${saved.entry.targetKind} ${saved.entry.targetId} --clear`
  if (saved.entry.mode === "silence") {
    await writeOut(`Silenced workflow rizzdeck nudges for ${scope} (restore with: ${clearHint}).\n`)
  } else {
    await writeOut(`Snoozed workflow rizzdeck nudges for ${scope} until ${saved.entry.until} (restore with: ${clearHint}).\n`)
  }
  return 0
}
