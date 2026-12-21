import type { RecordsIssue } from "./errors.js"
import { isRecordObject } from "./shape-helpers.js"
import {
  checkCount,
  checkCountOrNothing,
  checkDigest,
  checkEventBase,
  checkEventId,
  checkFields,
  checkInstant,
  checkKeyList,
  checkLocalKey,
  checkRunId,
  checkSystemVersionId,
  checkText,
  checkTextOrNothing,
} from "./benchmark-fields.js"
import { checkArtifact, checkCharged, checkPrice, checkSession, checkTimings } from "./benchmark-parts.js"
import { checkSettings } from "./benchmark-settings.js"
import type {
  RecordsBenchmarkArtifact,
  RecordsBenchmarkBilling,
  RecordsBenchmarkEvent,
  RecordsBenchmarkPrice,
} from "./benchmark-model.js"

/**
 * The shapes of the events of an attempt.
 *
 * The start, the usage, the result, the evidence and the assessment are the events of one
 * attempt of a run. The seal of the run is not one of them: it has a shape of its own.
 */

export function checkStartShape(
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
    "assignment",
    "attempt",
    "actual",
    "isolation",
    "reason",
  ]
  const complete = checkFields(input, fields, issues)
  const base = checkEventBase(input, issues)
  const assignment = checkLocalKey(input.assignment, "assignment", issues)
  const attempt = checkCount(input.attempt, "attempt", issues)
  const actual = checkSettings(input.actual, "actual", issues)
  const isolation = input.isolation === "verified" || input.isolation === "refused" ? input.isolation : undefined
  if (!isolation) issues.push({ field: "isolation", expected: "verified or refused" })
  const reason = checkTextOrNothing(input.reason, "reason", issues)
  if (!complete || !base || !assignment || !attempt || !actual || !isolation || reason === undefined) {
    return undefined
  }
  return {
    schemaVersion: base.schemaVersion,
    kind: "benchmark-event",
    id: String(input.id),
    systemVersionId: base.systemVersionId,
    at: base.at,
    runId: base.runId,
    type: "start",
    assignment,
    attempt,
    actual,
    isolation,
    reason,
  }
}

/** Check the shape of the usage of a model call. */
export function checkUsageShape(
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
    "assignment",
    "attempt",
    "callId",
    "session",
    "role",
    "provider",
    "model",
    "billing",
    "charged",
    "missing",
  ]
  const complete = checkFields(input, fields, issues)
  const base = checkEventBase(input, issues)
  const assignment = checkLocalKey(input.assignment, "assignment", issues)
  const attempt = checkCount(input.attempt, "attempt", issues)
  const callId = checkLocalKey(input.callId, "callId", issues)
  const session = checkLocalKey(input.session, "session", issues)
  const role = checkLocalKey(input.role, "role", issues)
  const provider = checkLocalKey(input.provider, "provider", issues)
  const model = checkText(input.model, "model", issues)
  const charged = checkCharged(input.charged, "charged", issues)
  const missing = checkKeyList(input.missing, "missing", issues)

  const entries: { category: string; tokens: number | null; rate: RecordsBenchmarkPrice | null }[] = []
  if (!Array.isArray(input.billing)) {
    issues.push({ field: "billing", expected: "a list of categories" })
  } else {
    for (const entry of input.billing) {
      if (!isRecordObject(entry)) {
        issues.push({ field: "billing", expected: "a category of the usage" })
        continue
      }
      for (const key of Object.keys(entry)) {
        if (!["category", "tokens", "rate"].includes(key)) {
          issues.push({ field: `billing.${key}`, expected: "a field of the category" })
        }
      }
      const category = checkLocalKey(entry.category, "billing.category", issues)
      const tokens = checkCountOrNothing(entry.tokens, "billing.tokens", issues)
      const rate = entry.rate === null ? null : checkPrice(entry.rate, "billing.rate", issues)
      if (!category || tokens === undefined || rate === undefined) continue
      entries.push({ category, tokens, rate })
    }
  }

  if (
    !complete ||
    !base ||
    !assignment ||
    !attempt ||
    !callId ||
    !session ||
    !role ||
    !provider ||
    !model ||
    charged === undefined ||
    !missing
  ) {
    return undefined
  }
  return {
    schemaVersion: base.schemaVersion,
    kind: "benchmark-event",
    id: String(input.id),
    systemVersionId: base.systemVersionId,
    at: base.at,
    runId: base.runId,
    type: "usage",
    assignment,
    attempt,
    callId,
    session,
    role,
    provider,
    model,
    billing: entries,
    charged,
    missing,
  }
}

/** Check the shape of the end of an attempt. */
export function checkResultShape(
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
    "assignment",
    "attempt",
    "outcome",
    "verifier",
    "score",
    "reason",
    "departures",
    "timings",
  ]
  const complete = checkFields(input, fields, issues)
  const base = checkEventBase(input, issues)
  const assignment = checkLocalKey(input.assignment, "assignment", issues)
  const attempt = checkCount(input.attempt, "attempt", issues)
  const outcomes = [
    "solved",
    "unsolved",
    "unanswered",
    "held",
    "unsupported",
    "cancelled",
    "timeout",
    "infrastructure-error",
  ] as const
  const outcome = outcomes.find((candidate) => candidate === input.outcome)
  if (!outcome) issues.push({ field: "outcome", expected: `one of ${outcomes.join(", ")}` })
  const verifier = input.verifier === null ? null : checkArtifact(input.verifier, "verifier", issues)
  const score = checkTextOrNothing(input.score, "score", issues)
  const reason = checkTextOrNothing(input.reason, "reason", issues)
  const departures = checkKeyList(input.departures, "departures", issues)
  const timings = checkTimings(input.timings, "timings", issues)
  if (
    !complete ||
    !base ||
    !assignment ||
    !attempt ||
    !outcome ||
    verifier === undefined ||
    score === undefined ||
    reason === undefined ||
    !departures ||
    !timings
  ) {
    return undefined
  }
  return {
    schemaVersion: base.schemaVersion,
    kind: "benchmark-event",
    id: String(input.id),
    systemVersionId: base.systemVersionId,
    at: base.at,
    runId: base.runId,
    type: "result",
    assignment,
    attempt,
    outcome,
    verifier,
    score,
    reason,
    departures,
    timings,
  }
}

/** Check the shape of the evidence of a session. */
export function checkEvidenceShape(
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
    "assignment",
    "attempt",
    "session",
    "artifacts",
    "gaps",
  ]
  const complete = checkFields(input, fields, issues)
  const base = checkEventBase(input, issues)
  const assignment = checkLocalKey(input.assignment, "assignment", issues)
  const attempt = checkCount(input.attempt, "attempt", issues)
  const session = checkSession(input.session, "session", issues)

  const artifacts: RecordsBenchmarkArtifact[] = []
  if (!Array.isArray(input.artifacts)) {
    issues.push({ field: "artifacts", expected: "a list of artefacts" })
  } else {
    for (const entry of input.artifacts) {
      const artifact = checkArtifact(entry, "artifacts", issues)
      if (!artifact) continue
      artifacts.push(artifact)
    }
  }
  const gaps = checkKeyList(input.gaps, "gaps", issues)
  if (!complete || !base || !assignment || !attempt || !session || !gaps) return undefined
  return {
    schemaVersion: base.schemaVersion,
    kind: "benchmark-event",
    id: String(input.id),
    systemVersionId: base.systemVersionId,
    at: base.at,
    runId: base.runId,
    type: "evidence",
    assignment,
    attempt,
    session,
    artifacts,
    gaps,
  }
}

/** Check the shape of the verdict about one expectation. */
export function checkAssessmentShape(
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
    "assignment",
    "attempt",
    "key",
    "verdict",
    "observation",
    "assessor",
    "evidence",
    "supersedes",
  ]
  const complete = checkFields(input, fields, issues)
  const base = checkEventBase(input, issues)
  const assignment = checkLocalKey(input.assignment, "assignment", issues)
  const attempt = checkCount(input.attempt, "attempt", issues)
  const key = checkLocalKey(input.key, "key", issues)
  const verdict = input.verdict === "met" || input.verdict === "unmet" || input.verdict === "unassessed"
    ? input.verdict
    : undefined
  if (!verdict) issues.push({ field: "verdict", expected: "met, unmet or unassessed" })
  const observation = checkText(input.observation, "observation", issues)
  const assessor = checkLocalKey(input.assessor, "assessor", issues)
  const supersedes = input.supersedes === null ? null : checkEventId(input.supersedes, "supersedes", issues)

  const evidence: string[] = []
  if (!Array.isArray(input.evidence)) {
    issues.push({ field: "evidence", expected: "a list of the events the judgement rests on" })
  } else {
    for (const entry of input.evidence) {
      const id = checkEventId(entry, "evidence", issues)
      if (!id) continue
      evidence.push(id)
    }
  }
  if (
    !complete ||
    !base ||
    !assignment ||
    !attempt ||
    !key ||
    !verdict ||
    !observation ||
    !assessor ||
    supersedes === undefined
  ) {
    return undefined
  }
  return {
    schemaVersion: base.schemaVersion,
    kind: "benchmark-event",
    id: String(input.id),
    systemVersionId: base.systemVersionId,
    at: base.at,
    runId: base.runId,
    type: "assessment",
    assignment,
    attempt,
    key,
    verdict,
    observation,
    assessor,
    evidence,
    supersedes,
  }
}
