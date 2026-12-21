import type { RecordsIssue } from "./errors.js"
import { isFilledString } from "./shape-helpers.js"
import { BENCHMARK_SCHEMA_VERSION } from "./benchmark-model.js"

/**
 * The checks of the fields of the benchmark records.
 *
 * The contract of benchhound writes the fields of its records down: a hash, a moment, a
 * key, a count, a price. Every field is checked here, so that the shapes of the kinds
 * hold the rules of their own kind and nothing else.
 */

/** The pattern of a hash: lowercase SHA-256. */
const DIGEST_PATTERN = /^[a-f0-9]{64}$/

/** The pattern of the id of a system version. */
const SYSTEM_VERSION_ID_PATTERN = /^system-version:[a-f0-9]{64}$/

/** The pattern of the id of a benchmark setup. */
const SETUP_ID_PATTERN = /^benchmark-setup:[a-f0-9]{64}$/

/** The pattern of the id of a benchmark run. */
const RUN_ID_PATTERN = /^benchmark-run:[a-f0-9]{64}$/

/** The pattern of the id of a benchmark event. */
const EVENT_ID_PATTERN = /^benchmark-event:[a-f0-9]{64}$/

/** The pattern of a key that is local to a record. */
const LOCAL_KEY_PATTERN = /^[a-zA-Z0-9._:-]{1,160}$/

/** The pattern of a currency. */
export const CURRENCY_PATTERN = /^[A-Z]{3}$/

/** The pattern of an amount of money. */
export const AMOUNT_PATTERN = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/

/** The pattern of the key of an execution. */
export const EXECUTION_KEY_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/

/**
 * Check that a record carries exactly the fields of its kind.
 *
 * The id may be missing: the service takes it over the content of the record. Every other
 * field is needed, and a field that the contract does not know is refused.
 */
export function checkFields(
  input: Record<string, unknown>,
  fields: readonly string[],
  issues: RecordsIssue[],
): boolean {
  let complete = true
  const allowed = [...fields, "id"]
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) {
      issues.push({ field: key, expected: "a field of the record" })
      complete = false
    }
  }
  for (const key of fields) {
    if (!(key in input)) {
      issues.push({ field: key, expected: "a field of the record" })
      complete = false
    }
  }
  return complete
}

/** Check a hash of content. */
export function checkDigest(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (typeof value !== "string" || !DIGEST_PATTERN.test(value)) {
    issues.push({ field, expected: "a hash of content" })
    return undefined
  }
  return value
}

/** Check a moment of time — the contract writes every moment in UTC. */
export function checkInstant(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (typeof value !== "string" || !value.endsWith("Z") || Number.isNaN(Date.parse(value))) {
    issues.push({ field, expected: "a moment of time in UTC" })
    return undefined
  }
  return value
}

/** Check a key that is local to a record. */
export function checkLocalKey(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (typeof value !== "string" || !LOCAL_KEY_PATTERN.test(value)) {
    issues.push({ field, expected: "a key of letters, digits, dots, underscores, colons and dashes" })
    return undefined
  }
  return value
}

/** Check a text that has something in it. */
export function checkText(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (!isFilledString(value)) {
    issues.push({ field, expected: "a non-empty string" })
    return undefined
  }
  return value
}

/** Check a whole number of at least one. */
export function checkCount(value: unknown, field: string, issues: RecordsIssue[]): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    issues.push({ field, expected: "a whole number of at least one" })
    return undefined
  }
  return value
}

/** Check a whole number of at least zero, or nothing when it is unknown. */
export function checkCountOrNothing(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): number | null | undefined {
  if (value === null) return null
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    issues.push({ field, expected: "a whole number of at least zero or null" })
    return undefined
  }
  return value
}

/**
 * Check a limit of time: a whole number of at least one, or nothing when there is no limit.
 *
 * A limit of zero would stop the trial before it began, so the contract asks for at least
 * one millisecond.
 */
export function checkLimitOrNothing(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): number | null | undefined {
  if (value === null) return null
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    issues.push({ field, expected: "a whole number of at least one or null" })
    return undefined
  }
  return value
}

/** Check a whole number of at least zero. */
export function checkCountOrZero(value: unknown, field: string, issues: RecordsIssue[]): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    issues.push({ field, expected: "a whole number of at least zero" })
    return undefined
  }
  return value
}

/** Check a text that has something in it, or nothing when it is unknown. */
export function checkTextOrNothing(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): string | null | undefined {
  if (value === null) return null
  if (!isFilledString(value)) {
    issues.push({ field, expected: "a non-empty string or null" })
    return undefined
  }
  return value
}

/** Check the id of a system version. */
export function checkSystemVersionId(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): string | undefined {
  if (typeof value !== "string" || !SYSTEM_VERSION_ID_PATTERN.test(value)) {
    issues.push({ field, expected: "the id of a system version" })
    return undefined
  }
  return value
}

/** Check the id of a benchmark setup. */
export function checkSetupId(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (typeof value !== "string" || !SETUP_ID_PATTERN.test(value)) {
    issues.push({ field, expected: "the id of a benchmark setup" })
    return undefined
  }
  return value
}

/** Check the id of a benchmark run. */
export function checkRunId(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (typeof value !== "string" || !RUN_ID_PATTERN.test(value)) {
    issues.push({ field, expected: "the id of a benchmark run" })
    return undefined
  }
  return value
}

/** Check the id of a benchmark event. */
export function checkEventId(value: unknown, field: string, issues: RecordsIssue[]): string | undefined {
  if (typeof value !== "string" || !EVENT_ID_PATTERN.test(value)) {
    issues.push({ field, expected: "the id of a benchmark event" })
    return undefined
  }
  return value
}

export function checkKeyList(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): readonly string[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field, expected: "a list of keys" })
    return undefined
  }
  const keys: string[] = []
  for (const entry of value) {
    const key = checkText(entry, field, issues)
    if (!key) return undefined
    keys.push(key)
  }
  return keys
}

/**
 * Check a list of keys that names every key once.
 *
 * The variables of a measurement are the names of its axes: the same name twice is the
 * same axis twice, which is not a measurement of two axes.
 */
export function checkUniqueKeyList(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): readonly string[] | undefined {
  const keys = checkKeyList(value, field, issues)
  if (!keys) return undefined
  const seen = new Set<string>()
  for (const key of keys) {
    if (seen.has(key)) {
      issues.push({ field, expected: "every key once" })
      return undefined
    }
    seen.add(key)
  }
  return keys
}

/**
 * Check the version of the shape of a benchmark record.
 *
 * The contract of benchhound fixes the version: a record of another version is not a
 * record of this contract, so it is refused instead of being read as this one.
 */
export function checkSchemaVersion(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): number | undefined {
  if (value !== BENCHMARK_SCHEMA_VERSION) {
    issues.push({ field, expected: `the version ${BENCHMARK_SCHEMA_VERSION} of the contract` })
    return undefined
  }
  return value
}

/** Check the fields every event of a run carries. */
export function checkEventBase(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): { schemaVersion: number; systemVersionId: string; at: string; runId: string } | undefined {
  const schemaVersion = checkSchemaVersion(input.schemaVersion, "schemaVersion", issues)
  const systemVersionId = checkSystemVersionId(input.systemVersionId, "systemVersionId", issues)
  const at = checkInstant(input.at, "at", issues)
  const runId = checkRunId(input.runId, "runId", issues)
  if (schemaVersion === undefined || !systemVersionId || !at || !runId) return undefined
  return { schemaVersion, systemVersionId, at, runId }
}
