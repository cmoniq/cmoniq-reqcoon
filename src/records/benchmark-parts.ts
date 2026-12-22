import type { RecordsIssue } from "./errors.js"
import { isRecordObject } from "./shape-helpers.js"
import {
  AMOUNT_PATTERN,
  CURRENCY_PATTERN,
  checkCountOrNothing,
  checkCountOrZero,
  checkDigest,
  checkFields,
  checkInstant,
  checkKeyList,
  checkLocalKey,
  checkSystemVersionId,
  checkText,
  checkTextOrNothing,
} from "./benchmark-fields.js"
import { checkPromptVersionId } from "./prompt-shapes.js"
import type {
  RecordsBenchmarkArtifact,
  RecordsBenchmarkBilling,
  RecordsBenchmarkCharged,
  RecordsBenchmarkExpectation,
  RecordsBenchmarkPrice,
  RecordsBenchmarkSession,
  RecordsBenchmarkTask,
  RecordsBenchmarkTimings,
} from "./benchmark-model.js"

/**
 * The parts of a benchmark record.
 *
 * A record carries parts that are records of their own kind: a task of the benchmark, an
 * expectation of it, an artefact of the trial, the price of a token, the timings of an
 * attempt. They are checked here, so that the shapes of the kinds hold the rules of their
 * own kind.
 */

export function checkTask(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkTask | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "a task of the benchmark" })
    return undefined
  }
  const required = ["taskId", "revision", "baseCommit", "verifierDigest", "protocolDigest", "dataset"]
  const allowed = [...required, "promptVersionId"]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the task" })
      complete = false
    }
  }
  for (const key of required) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the task" })
      complete = false
    }
  }
  if (!complete) return undefined
  const taskId = checkLocalKey(value.taskId, `${field}.taskId`, issues)
  const revision = checkText(value.revision, `${field}.revision`, issues)
  const baseCommit = checkText(value.baseCommit, `${field}.baseCommit`, issues)
  const verifierDigest = checkDigest(value.verifierDigest, `${field}.verifierDigest`, issues)
  const protocolDigest = checkDigest(value.protocolDigest, `${field}.protocolDigest`, issues)
  const dataset = checkText(value.dataset, `${field}.dataset`, issues)
  const promptVersionId =
    value.promptVersionId === undefined
      ? undefined
      : checkPromptVersionId(value.promptVersionId, `${field}.promptVersionId`, issues)
  if (
    !taskId ||
    !revision ||
    !baseCommit ||
    !verifierDigest ||
    !protocolDigest ||
    !dataset ||
    (value.promptVersionId !== undefined && !promptVersionId)
  ) {
    return undefined
  }
  return {
    taskId,
    revision,
    baseCommit,
    verifierDigest,
    protocolDigest,
    dataset,
    ...(promptVersionId !== undefined ? { promptVersionId } : {}),
  }
}

/** Check one expectation of a benchmark. */
export function checkExpectation(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkExpectation | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "an expectation of the benchmark" })
    return undefined
  }
  const fields = ["key", "source", "level", "method", "criterion", "ruleDigest"]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the expectation" })
      complete = false
    }
  }
  for (const key of fields) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the expectation" })
      complete = false
    }
  }
  if (!complete) return undefined

  const key = checkLocalKey(value.key, `${field}.key`, issues)
  let source: RecordsBenchmarkExpectation["source"] | undefined
  if (!isRecordObject(value.source)) {
    issues.push({ field: `${field}.source`, expected: "the place the expectation comes from" })
  } else {
    for (const name of Object.keys(value.source)) {
      if (!["systemVersionId", "nodeId", "hash"].includes(name)) {
        issues.push({ field: `${field}.source.${name}`, expected: "a field of the source" })
      }
    }
    const systemVersionId = checkSystemVersionId(
      value.source.systemVersionId,
      `${field}.source.systemVersionId`,
      issues,
    )
    const nodeId = checkText(value.source.nodeId, `${field}.source.nodeId`, issues)
    const hash = checkDigest(value.source.hash, `${field}.source.hash`, issues)
    if (systemVersionId && nodeId && hash) source = { systemVersionId, nodeId, hash }
  }
  const level = value.level === "vision" || value.level === "prq" ? value.level : undefined
  if (!level) issues.push({ field: `${field}.level`, expected: "vision or prq" })
  const method =
    value.method === "check" || value.method === "measurement" || value.method === "judgement"
      ? value.method
      : undefined
  if (!method) issues.push({ field: `${field}.method`, expected: "check, measurement or judgement" })
  const criterion = checkText(value.criterion, `${field}.criterion`, issues)
  const ruleDigest = checkDigest(value.ruleDigest, `${field}.ruleDigest`, issues)
  if (!key || !source || !level || !method || !criterion || !ruleDigest) return undefined
  return { key, source, level, method, criterion, ruleDigest }
}

/** Check one artefact of a trial. */
export function checkArtifact(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkArtifact | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "an artefact with a hash and a kind of bytes" })
    return undefined
  }
  for (const key of Object.keys(value)) {
    if (key !== "digest" && key !== "mediaType") {
      issues.push({ field: `${field}.${key}`, expected: "a field of the artefact" })
      return undefined
    }
  }
  const digest = checkDigest(value.digest, `${field}.digest`, issues)
  const mediaType = checkText(value.mediaType, `${field}.mediaType`, issues)
  if (!digest || !mediaType) return undefined
  return { digest, mediaType }
}

/** Check the price of one token. */
export function checkPrice(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkPrice | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "a price of one token" })
    return undefined
  }
  const fields = ["currency", "perToken", "source", "effectiveAt"]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the price" })
      complete = false
    }
  }
  for (const key of fields) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the price" })
      complete = false
    }
  }
  if (!complete) return undefined
  if (typeof value.currency !== "string" || !CURRENCY_PATTERN.test(value.currency)) {
    issues.push({ field: `${field}.currency`, expected: "a currency of three letters" })
  }
  if (typeof value.perToken !== "string" || !AMOUNT_PATTERN.test(value.perToken)) {
    issues.push({ field: `${field}.perToken`, expected: "an amount of money" })
  }
  const source = checkText(value.source, `${field}.source`, issues)
  const effectiveAt = checkInstant(value.effectiveAt, `${field}.effectiveAt`, issues)
  if (!source || !effectiveAt) return undefined
  return {
    currency: String(value.currency),
    perToken: String(value.perToken),
    source,
    effectiveAt,
  }
}

/** Check what a call was charged. */
export function checkCharged(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkCharged | null | undefined {
  if (value === null) return null
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "the charge of the call or null" })
    return undefined
  }
  for (const key of Object.keys(value)) {
    if (key !== "currency" && key !== "amount") {
      issues.push({ field: `${field}.${key}`, expected: "a field of the charge" })
      return undefined
    }
  }
  if (typeof value.currency !== "string" || !CURRENCY_PATTERN.test(value.currency)) {
    issues.push({ field: `${field}.currency`, expected: "a currency of three letters" })
  }
  if (typeof value.amount !== "string" || !AMOUNT_PATTERN.test(value.amount)) {
    issues.push({ field: `${field}.amount`, expected: "an amount of money" })
  }
  return { currency: String(value.currency), amount: String(value.amount) }
}

/** Check the timings of an attempt. */
export function checkTimings(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkTimings | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "the timings of the attempt" })
    return undefined
  }
  const fields = [
    "elapsedMs",
    "activeMs",
    "developerWaitMs",
    "humanWorkMs",
    "questions",
    "approvals",
  ]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the timings" })
      complete = false
    }
  }
  for (const key of fields) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the timings" })
      complete = false
    }
  }
  if (!complete) return undefined
  const elapsedMs = checkCountOrZero(value.elapsedMs, `${field}.elapsedMs`, issues)
  const activeMs = checkCountOrNothing(value.activeMs, `${field}.activeMs`, issues)
  const developerWaitMs = checkCountOrNothing(
    value.developerWaitMs,
    `${field}.developerWaitMs`,
    issues,
  )
  const humanWorkMs = checkCountOrNothing(value.humanWorkMs, `${field}.humanWorkMs`, issues)
  const questions = checkCountOrNothing(value.questions, `${field}.questions`, issues)
  const approvals = checkCountOrNothing(value.approvals, `${field}.approvals`, issues)
  if (
    elapsedMs === undefined ||
    activeMs === undefined ||
    developerWaitMs === undefined ||
    humanWorkMs === undefined ||
    questions === undefined ||
    approvals === undefined
  ) {
    return undefined
  }
  return { elapsedMs, activeMs, developerWaitMs, humanWorkMs, questions, approvals }
}

/** Check the session of a trial. */
export function checkSession(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkSession | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "the session of the trial" })
    return undefined
  }
  const fields = ["session", "role", "cmon_trace", "cmon_session", "cmon_task", "cmon_request"]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the session" })
      complete = false
    }
  }
  for (const key of fields) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the session" })
      complete = false
    }
  }
  if (!complete) return undefined
  const session = checkLocalKey(value.session, `${field}.session`, issues)
  const role = checkLocalKey(value.role, `${field}.role`, issues)
  const trace = checkKeyList(value.cmon_trace, `${field}.cmon_trace`, issues)
  const cmonSession = checkTextOrNothing(value.cmon_session, `${field}.cmon_session`, issues)
  const task = checkKeyList(value.cmon_task, `${field}.cmon_task`, issues)
  const request = checkKeyList(value.cmon_request, `${field}.cmon_request`, issues)
  if (!session || !role || !trace || cmonSession === undefined || !task || !request) {
    return undefined
  }
  return {
    session,
    role,
    cmon_trace: trace,
    cmon_session: cmonSession,
    cmon_task: task,
    cmon_request: request,
  }
}
