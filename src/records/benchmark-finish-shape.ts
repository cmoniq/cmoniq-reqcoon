import type { RecordsIssue } from "./errors.js"
import {
  checkCountOrZero,
  checkDigest,
  checkEventBase,
  checkFields,
  checkInstant,
  checkRunId,
  checkSystemVersionId,
} from "./benchmark-fields.js"
import type { RecordsBenchmarkEvent } from "./benchmark-model.js"

/**
 * The shape of the seal of a run.
 *
 * The seal closes a run: it counts the events the run had and hashes their ids, so that a
 * reader can tell whether the run is whole.
 */

export function checkFinishShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsBenchmarkEvent | undefined {
  const fields = [
    "schemaVersion",
    "kind",
    "systemVersionId",
    "at",
    "runId",
    "type",
    "state",
    "priorEvents",
    "eventsDigest",
  ]
  const complete = checkFields(input, fields, issues)
  const base = checkEventBase(input, issues)
  const states = ["completed", "cancelled", "interrupted"] as const
  const state = states.find((candidate) => candidate === input.state)
  if (!state) issues.push({ field: "state", expected: `one of ${states.join(", ")}` })
  const priorEvents = checkCountOrZero(input.priorEvents, "priorEvents", issues)
  const eventsDigest = checkDigest(input.eventsDigest, "eventsDigest", issues)
  if (!complete || !base || !state || priorEvents === undefined || !eventsDigest) return undefined
  return {
    schemaVersion: base.schemaVersion,
    kind: "benchmark-event",
    id: String(input.id),
    systemVersionId: base.systemVersionId,
    at: base.at,
    runId: base.runId,
    type: "finish",
    state,
    priorEvents,
    eventsDigest,
  }
}
