import { sha256Hex } from "../core/elements.js"
import type { RecordsAccess } from "./access.js"
import type {
  RecordsBenchmarkAttemptEvent,
  RecordsBenchmarkEvent,
  RecordsBenchmarkRunRecord,
} from "./benchmark-model.js"
import { checkVersion, refused } from "./benchmark-verdict.js"
import type { BenchmarkRecordReader, BenchmarkVerdict } from "./benchmark-verdict.js"

/**
 * The rules of the events of a benchmark run.
 *
 * The events of a run come in the order of the run: the start of an attempt, the usage of
 * a call, the end of the attempt, the evidence of a session, the verdict about an
 * expectation and the seal of the run. A key of the run is claimed once, and a run that is
 * sealed takes no more events.
 */

export async function checkEvent(
  event: RecordsBenchmarkEvent,
  reader: BenchmarkRecordReader,
  access: RecordsAccess,
): Promise<BenchmarkVerdict> {
  const stored = await reader.read(event.runId)
  if (!stored || stored.kind !== "benchmark-run") {
    return refused("invalid_request", "runId", "a run that is stored")
  }
  const run = stored
  const version = await checkVersion(run.systemVersionId, reader, access)
  if (!version.ok) return version
  if (event.systemVersionId !== run.systemVersionId) {
    return refused("invalid_request", "systemVersionId", "the version of the run")
  }

  const events = await eventsOfRun(run.id, reader)
  if (event.type === "finish") {
    return await checkFinish(event, run, events)
  }

  const sealed = events.some((candidate) => candidate.type === "finish")
  if (sealed) {
    return refused("invalid_request", "runId", "a run that is not sealed")
  }
  const assignmentKey = event.assignment
  const attemptNumber = event.attempt
  const assignment = run.assignments.find(
    (candidate) => candidate.assignment === assignmentKey,
  )
  if (!assignment) {
    return refused("invalid_request", "assignment", "an assignment of the run")
  }
  const attempts = await checkAttemptOrder(assignmentKey, attemptNumber, attemptEvents(events))
  if (!attempts.ok) return attempts
  const ofAttempt = attemptEvents(events).filter(
    (candidate) => candidate.assignment === assignmentKey && candidate.attempt === attemptNumber,
  )

  switch (event.type) {
    case "start":
      return checkStart(event, ofAttempt)
    case "usage":
      return checkUsage(event, ofAttempt, attemptEvents(events))
    case "result":
      return checkResult(event, ofAttempt)
    case "evidence":
      return checkEvidence(event, ofAttempt)
    case "assessment":
      return await checkAssessment(event, ofAttempt, attemptEvents(events), run, reader)
  }
}

/**
 * The events of an attempt — every event of the run but the seal.
 *
 * The seal belongs to the run and not to an attempt, so the rules of an attempt leave it
 * out.
 */
function attemptEvents(
  events: readonly RecordsBenchmarkEvent[],
): readonly RecordsBenchmarkAttemptEvent[] {
  return events.filter(
    (candidate): candidate is RecordsBenchmarkAttemptEvent => candidate.type !== "finish",
  )
}

/** The events of one run, in the order they are stored. */
async function eventsOfRun(
  runId: string,
  reader: BenchmarkRecordReader,
): Promise<readonly RecordsBenchmarkEvent[]> {
  const events = await reader.readAll("benchmark-event")
  return events.filter(
    (candidate): candidate is RecordsBenchmarkEvent =>
      candidate.kind === "benchmark-event" && candidate.runId === runId,
  )
}

/**
 * Check that the attempts of an assignment come in their order.
 *
 * The first attempt is 1 and every attempt after it needs the attempt before it: an
 * attempt that skips one would leave a gap in the record of the assignment.
 */
function checkAttemptOrder(
  assignmentKey: string,
  attemptNumber: number,
  events: readonly RecordsBenchmarkAttemptEvent[],
): BenchmarkVerdict {
  for (let earlier = 1; earlier < attemptNumber; earlier += 1) {
    const closed = events.some(
      (candidate) =>
        candidate.assignment === assignmentKey &&
        candidate.attempt === earlier &&
        candidate.type === "result",
    )
    if (!closed) {
      return refused("invalid_request", "attempt", "the attempts before it, each with a result")
    }
  }
  return { ok: true }
}

/** Check the start of an attempt. */
function checkStart(
  event: Extract<RecordsBenchmarkEvent, { type: "start" }>,
  ofAttempt: readonly RecordsBenchmarkAttemptEvent[],
): BenchmarkVerdict {
  if (ofAttempt.some((candidate) => candidate.type === "start")) {
    return refused("conflict", "attempt", "an attempt that was not started yet")
  }
  if (ofAttempt.some((candidate) => candidate.type === "result")) {
    return refused("invalid_request", "attempt", "an attempt that is not closed yet")
  }
  if (event.isolation === "verified" && event.reason !== null) {
    return refused("invalid_request", "reason", "no reason for a verified start")
  }
  if (event.isolation === "refused" && event.reason === null) {
    return refused("invalid_request", "reason", "the check that refused the isolation")
  }
  return { ok: true }
}

/** Check the usage of a model call. */
function checkUsage(
  event: Extract<RecordsBenchmarkEvent, { type: "usage" }>,
  ofAttempt: readonly RecordsBenchmarkAttemptEvent[],
  events: readonly RecordsBenchmarkAttemptEvent[],
): BenchmarkVerdict {
  const start = ofAttempt.find((candidate) => candidate.type === "start")
  if (!start || start.isolation !== "verified") {
    return refused("invalid_request", "attempt", "an attempt that was started")
  }
  if (ofAttempt.some((candidate) => candidate.type === "result")) {
    return refused("invalid_request", "attempt", "an attempt that is not closed yet")
  }
  const call = events.find(
    (candidate) => candidate.type === "usage" && candidate.callId === event.callId,
  )
  if (call) {
    return refused("conflict", "callId", "a call that no other call uses")
  }
  return { ok: true }
}

/** Check the end of an attempt. */
function checkResult(
  event: Extract<RecordsBenchmarkEvent, { type: "result" }>,
  ofAttempt: readonly RecordsBenchmarkAttemptEvent[],
): BenchmarkVerdict {
  const start = ofAttempt.find((candidate) => candidate.type === "start")
  const withoutStart = event.outcome === "held" || event.outcome === "cancelled"
  if (!start && !withoutStart) {
    return refused("invalid_request", "outcome", "the outcome of an attempt that was started")
  }
  if (ofAttempt.some((candidate) => candidate.type === "result")) {
    return refused("conflict", "attempt", "an attempt that was not closed yet")
  }
  return { ok: true }
}

/** Check the evidence of a session. */
function checkEvidence(
  event: Extract<RecordsBenchmarkEvent, { type: "evidence" }>,
  ofAttempt: readonly RecordsBenchmarkAttemptEvent[],
): BenchmarkVerdict {
  const start = ofAttempt.find((candidate) => candidate.type === "start")
  if (!start || start.isolation !== "verified") {
    return refused("invalid_request", "attempt", "an attempt that was started")
  }
  const session = ofAttempt.find(
    (candidate) => candidate.type === "evidence" && candidate.session.session === event.session.session,
  )
  if (session) {
    return refused("conflict", "session", "a session that has no other evidence")
  }
  return { ok: true }
}

/** Check the verdict about one expectation of one attempt. */
async function checkAssessment(
  event: Extract<RecordsBenchmarkEvent, { type: "assessment" }>,
  ofAttempt: readonly RecordsBenchmarkAttemptEvent[],
  events: readonly RecordsBenchmarkAttemptEvent[],
  run: RecordsBenchmarkRunRecord,
  reader: BenchmarkRecordReader,
): Promise<BenchmarkVerdict> {
  const stored = await reader.read(run.setupId)
  if (!stored || stored.kind !== "benchmark-setup") {
    return refused("invalid_request", "runId", "a run whose setup is stored")
  }
  const expectation = stored.expectations.find((candidate) => candidate.key === event.key)
  if (!expectation) {
    return refused("invalid_request", "key", "an expectation of the setup")
  }
  for (const id of event.evidence) {
    const referenced = events.find((candidate) => candidate.id === id)
    const ofTheAttempt =
      referenced !== undefined &&
      (referenced.type === "evidence" || referenced.type === "result") &&
      referenced.assignment === event.assignment &&
      referenced.attempt === event.attempt
    if (!ofTheAttempt) {
      return refused("invalid_request", "evidence", "an evidence or a result of the attempt")
    }
  }
  const current = ofAttempt.find(
    (candidate) => candidate.type === "assessment" && candidate.key === event.key && candidate.supersedes === null,
  )
  if (current && event.supersedes === null) {
    return refused("conflict", "key", "a key that has no other assessment")
  }
  if (event.supersedes !== null) {
    const superseded = events.find((candidate) => candidate.id === event.supersedes)
    if (!superseded || superseded.type !== "assessment") {
      return refused("invalid_request", "supersedes", "an assessment of the run")
    }
    if (!current || current.id !== event.supersedes) {
      return refused("invalid_request", "supersedes", "the current assessment of the key")
    }
  }
  return { ok: true }
}

/**
 * Check the seal of a run.
 *
 * The seal counts the events of the run and hashes their ids, so that a reader can tell
 * whether the run is whole. Every assignment must be accounted for and every attempt
 * that was started must be closed: a run that is sealed with an open attempt is a run
 * that lost something.
 */
async function checkFinish(
  event: Extract<RecordsBenchmarkEvent, { type: "finish" }>,
  run: RecordsBenchmarkRunRecord,
  events: readonly RecordsBenchmarkEvent[],
): Promise<BenchmarkVerdict> {
  if (events.some((candidate) => candidate.type === "finish")) {
    return refused("conflict", "runId", "a run that was not sealed yet")
  }
  if (event.priorEvents !== events.length) {
    return refused("invalid_request", "priorEvents", "the number of the events before the seal")
  }
  if (event.eventsDigest !== eventsDigest(events.map((candidate) => candidate.id))) {
    return refused("invalid_request", "eventsDigest", "the hash of the events before the seal")
  }
  for (const assignment of run.assignments) {
    const closed = events.some(
      (candidate) =>
        candidate.type === "result" && candidate.assignment === assignment.assignment,
    )
    if (!closed) {
      return refused("invalid_request", "assignments", "a result for every assignment of the run")
    }
  }
  for (const start of events.filter((candidate) => candidate.type === "start")) {
    const closed = events.some(
      (candidate) =>
        candidate.type === "result" &&
        candidate.assignment === start.assignment &&
        candidate.attempt === start.attempt,
    )
    if (!closed) {
      return refused("invalid_request", "assignments", "a result for every attempt that was started")
    }
  }
  return { ok: true }
}

/**
 * The hash of the events before the seal of a run.
 *
 * The ids are sorted and joined with a line feed, without a trailing one, so that the
 * hash does not depend on the order the events arrived in.
 */
export function eventsDigest(ids: readonly string[]): string {
  return sha256Hex([...ids].sort().join("\n"))
}
