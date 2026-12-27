import type {
  RecordsAuditPhaseFinding,
  RecordsAuditPhaseQuote,
  RecordsAuditPhaseReview,
  RecordsCodeQualityFinding,
  RecordsCodeQualityReview,
} from "./review-model.js"
import type { RecordsIssue } from "./errors.js"
import { isFilledString, isNumberInRange, isRecordObject } from "./shape-helpers.js"

/**
 * Shape validators for the optional sub-review arrays carried on an `audit-report`:
 * `codeQuality` (SRQ-RCL-027) and `auditPhases` (SRQ-RCL-042).
 *
 * Every invalid entry names its exact field path and expected shape so `reqoncile`
 * refusals pinpoint the broken field without dropping valid reviews silently.
 */

const CODE_QUALITY_VERDICTS = new Set(["conforming", "non-conforming"])
const AUDIT_PHASE_VERDICTS = new Set(["adequate", "gaps-found", "not-applicable"])

/** Whether `value` is a positive 1-based line number integer. */
function isPositiveLineNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1
}

/** Validate `codeQuality[].findings[]` entries. */
function checkCodeQualityFindings(
  value: unknown,
  fieldPrefix: string,
  issues: RecordsIssue[],
): RecordsCodeQualityFinding[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: fieldPrefix, expected: "a list of { file, line, text, convention }" })
    return undefined
  }
  const findings: RecordsCodeQualityFinding[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: `${fieldPrefix}[]`, expected: "{ file, line, text, convention }" })
      complete = false
      continue
    }
    const file = isFilledString(entry.file) ? entry.file : undefined
    const line = isPositiveLineNumber(entry.line) ? entry.line : undefined
    const text = typeof entry.text === "string" ? entry.text : undefined
    const convention = isFilledString(entry.convention) ? entry.convention : undefined
    if (!file) issues.push({ field: `${fieldPrefix}[].file`, expected: "a non-empty string" })
    if (!line) issues.push({ field: `${fieldPrefix}[].line`, expected: "a positive integer" })
    if (text === undefined) issues.push({ field: `${fieldPrefix}[].text`, expected: "a string" })
    if (!convention) issues.push({ field: `${fieldPrefix}[].convention`, expected: "a non-empty string" })
    if (!file || !line || text === undefined || !convention) {
      complete = false
      continue
    }
    findings.push({ file, line, text, convention })
  }
  return complete ? findings : undefined
}

/** Validate `codeQuality` array on an `audit-report` record (SRQ-RCL-027). */
export function checkCodeQualityReviewsShape(
  value: unknown,
  issues: RecordsIssue[],
): RecordsCodeQualityReview[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "codeQuality", expected: "a list of code-quality reviews" })
    return undefined
  }
  const reviews: RecordsCodeQualityReview[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({
        field: "codeQuality[]",
        expected: "{ file, verdict, confidence, evidence, findings, fileHash, conventionsHash }",
      })
      complete = false
      continue
    }
    const file = isFilledString(entry.file) ? entry.file : undefined
    if (!file) issues.push({ field: "codeQuality[].file", expected: "a non-empty string" })
    const verdict =
      typeof entry.verdict === "string" && CODE_QUALITY_VERDICTS.has(entry.verdict)
        ? (entry.verdict as "conforming" | "non-conforming")
        : undefined
    if (!verdict) issues.push({ field: "codeQuality[].verdict", expected: "conforming or non-conforming" })
    const confidence = isNumberInRange(entry.confidence, 0, 100) ? entry.confidence : undefined
    if (confidence === undefined) {
      issues.push({ field: "codeQuality[].confidence", expected: "a number from 0 to 100" })
    }
    const evidence = typeof entry.evidence === "string" ? entry.evidence : undefined
    if (evidence === undefined) issues.push({ field: "codeQuality[].evidence", expected: "a string" })
    const findings = checkCodeQualityFindings(entry.findings, "codeQuality[].findings", issues)
    const fileHash = isFilledString(entry.fileHash) ? entry.fileHash : undefined
    if (!fileHash) issues.push({ field: "codeQuality[].fileHash", expected: "a non-empty string" })
    const conventionsHash = isFilledString(entry.conventionsHash) ? entry.conventionsHash : undefined
    if (!conventionsHash) {
      issues.push({ field: "codeQuality[].conventionsHash", expected: "a non-empty string" })
    }
    if (!file || !verdict || confidence === undefined || evidence === undefined || !findings || !fileHash || !conventionsHash) {
      complete = false
      continue
    }
    reviews.push({ file, verdict, confidence, evidence, findings, fileHash, conventionsHash })
  }
  return complete ? reviews : undefined
}

/** Validate optional `quotes` array on an `auditPhases[].findings[]` entry. */
function checkAuditPhaseQuotes(
  value: unknown,
  issues: RecordsIssue[],
): RecordsAuditPhaseQuote[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "auditPhases[].findings[].quotes", expected: "a list of { path, line, text }" })
    return undefined
  }
  const quotes: RecordsAuditPhaseQuote[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "auditPhases[].findings[].quotes[]", expected: "{ path, line, text }" })
      complete = false
      continue
    }
    const path = isFilledString(entry.path) ? entry.path : undefined
    const line = isPositiveLineNumber(entry.line) ? entry.line : undefined
    const text = typeof entry.text === "string" ? entry.text : undefined
    if (!path) issues.push({ field: "auditPhases[].findings[].quotes[].path", expected: "a non-empty string" })
    if (!line) issues.push({ field: "auditPhases[].findings[].quotes[].line", expected: "a positive integer" })
    if (text === undefined) {
      issues.push({ field: "auditPhases[].findings[].quotes[].text", expected: "a string" })
    }
    if (!path || !line || text === undefined) {
      complete = false
      continue
    }
    quotes.push({ path, line, text })
  }
  return complete ? quotes : undefined
}

/** Validate `auditPhases[].findings[]` entries. */
function checkAuditPhaseFindings(
  value: unknown,
  issues: RecordsIssue[],
): RecordsAuditPhaseFinding[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "auditPhases[].findings", expected: "a list of { summary, quotes? }" })
    return undefined
  }
  const findings: RecordsAuditPhaseFinding[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "auditPhases[].findings[]", expected: "{ summary, quotes? }" })
      complete = false
      continue
    }
    const summary = isFilledString(entry.summary) ? entry.summary : undefined
    if (!summary) issues.push({ field: "auditPhases[].findings[].summary", expected: "a non-empty string" })
    const quotes =
      entry.quotes === undefined ? undefined : checkAuditPhaseQuotes(entry.quotes, issues)
    if (!summary || (entry.quotes !== undefined && !quotes)) {
      complete = false
      continue
    }
    findings.push({
      summary,
      ...(quotes && quotes.length > 0 ? { quotes } : {}),
    })
  }
  return complete ? findings : undefined
}

/** Validate `auditPhases` array on an `audit-report` record (SRQ-RCL-042). */
export function checkAuditPhaseReviewsShape(
  value: unknown,
  issues: RecordsIssue[],
): RecordsAuditPhaseReview[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "auditPhases", expected: "a list of declarative audit-phase reviews" })
    return undefined
  }
  const reviews: RecordsAuditPhaseReview[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({
        field: "auditPhases[]",
        expected: "{ auditType, auditPhase, verdict, confidence, evidence, deterministicFindings, findings }",
      })
      complete = false
      continue
    }
    const auditType = isFilledString(entry.auditType) ? entry.auditType : undefined
    if (!auditType) issues.push({ field: "auditPhases[].auditType", expected: "a non-empty string" })
    const auditPhase = isFilledString(entry.auditPhase) ? entry.auditPhase : undefined
    if (!auditPhase) issues.push({ field: "auditPhases[].auditPhase", expected: "a non-empty string" })
    const verdict =
      typeof entry.verdict === "string" && AUDIT_PHASE_VERDICTS.has(entry.verdict)
        ? (entry.verdict as "adequate" | "gaps-found" | "not-applicable")
        : undefined
    if (!verdict) {
      issues.push({ field: "auditPhases[].verdict", expected: "adequate, gaps-found, or not-applicable" })
    }
    const confidence = isNumberInRange(entry.confidence, 0, 100) ? entry.confidence : undefined
    if (confidence === undefined) {
      issues.push({ field: "auditPhases[].confidence", expected: "a number from 0 to 100" })
    }
    const evidence = typeof entry.evidence === "string" ? entry.evidence : undefined
    if (evidence === undefined) issues.push({ field: "auditPhases[].evidence", expected: "a string" })
    const detValid =
      Array.isArray(entry.deterministicFindings) &&
      entry.deterministicFindings.every((item) => typeof item === "string")
    if (!detValid) {
      issues.push({ field: "auditPhases[].deterministicFindings", expected: "a list of strings" })
    }
    const findings = checkAuditPhaseFindings(entry.findings, issues)
    const model = isFilledString(entry.model) ? entry.model : undefined
    if (entry.model !== undefined && !model) {
      issues.push({ field: "auditPhases[].model", expected: "a non-empty string" })
    }
    const promptHash = isFilledString(entry.promptHash) ? entry.promptHash : undefined
    if (entry.promptHash !== undefined && !promptHash) {
      issues.push({ field: "auditPhases[].promptHash", expected: "a non-empty string" })
    }
    if (
      !auditType ||
      !auditPhase ||
      !verdict ||
      confidence === undefined ||
      evidence === undefined ||
      !detValid ||
      !findings ||
      (entry.model !== undefined && !model) ||
      (entry.promptHash !== undefined && !promptHash)
    ) {
      complete = false
      continue
    }
    reviews.push({
      auditType,
      auditPhase,
      verdict,
      confidence,
      evidence,
      deterministicFindings: (entry.deterministicFindings as string[]).map((item) => String(item)),
      findings,
      ...(model ? { model } : {}),
      ...(promptHash ? { promptHash } : {}),
    })
  }
  return complete ? reviews : undefined
}
