import {
  RECORDS_RECORD_KINDS,
  RECORDS_SCHEMA_VERSION,
  expectedRecordId,
} from "./model.js"
import { canonicalJson } from "../core/elements.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"
import { MAX_BENCHMARK_RECORD_BYTES, MAX_RECORD_BYTES } from "./protocol.js"
import type { RecordsIssue } from "./errors.js"
import {
  checkAuditReportShape,
  checkSessionAuditShape,
  checkHumanAlignmentReviewShape,
  checkHumanRequirementReviewShape,
  checkReleaseNotesShape,
  checkSystemVersionShape,
  checkTestReportShape,
  isFilledString,
  isRecordObject,
} from "./shapes.js"
import { checkProposalDecisionShape, checkProposalShape } from "./proposal-shapes.js"
import { isBenchmarkRecord } from "./benchmark-model.js"
import {
  checkBenchmarkEventShape,
  checkBenchmarkRunShape,
  checkBenchmarkSetupShape,
} from "./benchmark-shapes.js"
import { checkPromptVersionShape } from "./prompt-shapes.js"

/**
 * The checks a record must pass before the service stores it.
 *
 * A refused record is not stored, and the refusal names the field and says what was
 * expected — never the record itself and never anything of its content.
 */

/** The answer of a check: the record, or the things that are wrong with it. */
export type RecordsValidation =
  | { readonly ok: true; readonly record: RecordsRecord }
  | { readonly ok: false; readonly issues: readonly RecordsIssue[] }

/** Build the typed record of a kind, and name the fields that are wrong with it. */
function buildRecord(
  kind: RecordsRecordKind,
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsRecord | undefined {
  switch (kind) {
    case "system-version":
      return checkSystemVersionShape(input, issues)
    case "release-notes":
      return checkReleaseNotesShape(input, issues)
    case "audit-report":
      return checkAuditReportShape(input, issues)
    case "session-audit":
      return checkSessionAuditShape(input, issues)
    case "test-report":
      return checkTestReportShape(input, issues)
    case "human-requirement-review":
      return checkHumanRequirementReviewShape(input, issues)
    case "human-alignment-review":
      return checkHumanAlignmentReviewShape(input, issues)
    case "proposal":
      return checkProposalShape(input, issues)
    case "proposal-decision":
      return checkProposalDecisionShape(input, issues)
    case "benchmark-setup":
      return checkBenchmarkSetupShape(input, issues)
    case "benchmark-run":
      return checkBenchmarkRunShape(input, issues)
    case "benchmark-event":
      return checkBenchmarkEventShape(input, issues)
    case "prompt-version":
      return checkPromptVersionShape(input, issues)
  }
}

/**
 * Check a record against the rules of the plan.
 *
 * The checks run in the order of the rules: the shape, the kind, the schema, the id, the
 * size, the enumerations, the times and the hashes. Every wrong field is named, so that
 * the sender can correct its own record.
 *
 * The id of a record is the hash of its content, and the service computes it. A sender
 * that leaves the id out gets the same record; a sender that names an id has to name
 * the right one.
 */
export function validateRecordsRecord(input: unknown): RecordsValidation {
  const issues: RecordsIssue[] = []
  if (!isRecordObject(input)) {
    return { ok: false, issues: [{ field: "record", expected: "an object" }] }
  }

  const kind = input.kind
  if (typeof kind !== "string" || !RECORDS_RECORD_KINDS.includes(kind as RecordsRecordKind)) {
    return {
      ok: false,
      issues: [{ field: "kind", expected: `one of ${RECORDS_RECORD_KINDS.join(", ")}` }],
    }
  }
  const recordKind = kind as RecordsRecordKind

  if (typeof input.schemaVersion !== "number" || !Number.isInteger(input.schemaVersion)) {
    issues.push({ field: "schemaVersion", expected: "a whole number" })
  } else if (input.schemaVersion > RECORDS_SCHEMA_VERSION) {
    issues.push({ field: "schemaVersion", expected: `not newer than ${RECORDS_SCHEMA_VERSION}` })
  }
  // The id may be missing — the service derives it from the content.
  const hasId = isFilledString(input.id)

  const record = buildRecord(recordKind, input, issues)
  if (!record || issues.length > 0) {
    return { ok: false, issues }
  }

  const expectedId = expectedRecordId(record)
  if (hasId && record.id !== expectedId) {
    issues.push({ field: "id", expected: `the hash of the content (${expectedId})` })
  }
  const complete: RecordsRecord = hasId ? record : { ...record, id: expectedId }

  const size = Buffer.byteLength(canonicalJson(complete), "utf8")
  const limit = isBenchmarkRecord(recordKind) ? MAX_BENCHMARK_RECORD_BYTES : MAX_RECORD_BYTES
  if (size > limit) {
    issues.push({ field: "record", expected: `at most ${limit} bytes` })
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, record: complete }
}
