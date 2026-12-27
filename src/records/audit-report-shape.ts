import type {
  RecordsAuditDifference,
  RecordsAuditNode,
  RecordsAuditReportRecord,
  RecordsSessionAuditRecord,
} from "./model.js"
import type { RecordsIssue } from "./errors.js"
import { checkAgenticRequirementReviewShape } from "./review-shapes.js"
import {
  checkAuditPhaseReviewsShape,
  checkCodeQualityReviewsShape,
} from "./audit-subreview-shapes.js"
import { isFilledString, isNumberInRange, isRecordObject, isTimestamp } from "./shape-helpers.js"

/**
 * The shape of an audit report.
 *
 * The report of an audit is the record that carries the verdicts of an agent: the result
 * of the alignment review, how sure it is, the evidence, and the differences it found with
 * the nodes that may have to change. There is no third answer — a report that names a
 * result it cannot prove is refused.
 *
 * The report carries the second result of the agent as well: the review of the wording and
 * the content of the requirements. It is optional — a report without it has not reviewed
 * the requirements, and that is the "unaudited" of the terms, not a third verdict.
 */

/** Check the connected nodes of an audit report. */
function checkAuditNodes(value: unknown, issues: RecordsIssue[]): RecordsAuditNode[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "nodes", expected: "a list of { id, kind, hash }" })
    return undefined
  }
  const nodes: RecordsAuditNode[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "nodes[]", expected: "{ id, kind, hash }" })
      complete = false
      continue
    }
    if (!isFilledString(entry.id) || !isFilledString(entry.kind) || !isFilledString(entry.hash)) {
      issues.push({ field: "nodes[]", expected: "{ id, kind, hash } with non-empty strings" })
      complete = false
    }
    nodes.push({ id: String(entry.id), kind: String(entry.kind), hash: String(entry.hash) })
  }
  return complete ? nodes : undefined
}

/** Check the differences of an audit report: the evidence and the nodes that may have to change. */
function checkAuditDifferences(
  value: unknown,
  issues: RecordsIssue[],
): RecordsAuditDifference[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "differences", expected: "a list of { evidence, nodes }" })
    return undefined
  }
  const differences: RecordsAuditDifference[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "differences[]", expected: "{ evidence, nodes }" })
      complete = false
      continue
    }
    if (typeof entry.evidence !== "string" || !Array.isArray(entry.nodes)) {
      issues.push({ field: "differences[]", expected: "{ evidence, nodes }" })
      complete = false
      continue
    }
    const nodes = entry.nodes.filter((n): n is string => isFilledString(n))
    if (nodes.length !== entry.nodes.length) {
      issues.push({ field: "differences[].nodes", expected: "a list of non-empty strings" })
      complete = false
    }
    differences.push({ evidence: entry.evidence, nodes })
  }
  return complete ? differences : undefined
}

/** Check the shape of an audit report. */
export function checkAuditReportShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsAuditReportRecord | undefined {
  const systemVersionId = isFilledString(input.systemVersionId) ? input.systemVersionId : undefined
  if (!systemVersionId) issues.push({ field: "systemVersionId", expected: "a non-empty string" })
  const startNode = isFilledString(input.startNode) ? input.startNode : undefined
  if (!startNode) issues.push({ field: "startNode", expected: "a non-empty string" })
  const nodes = checkAuditNodes(input.nodes, issues)
  if (input.result !== "aligned" && input.result !== "drifted") {
    issues.push({ field: "result", expected: "aligned or drifted" })
  }
  if (!isNumberInRange(input.confidence, 0, 100)) {
    issues.push({ field: "confidence", expected: "a number from 0 to 100" })
  }
  if (typeof input.evidence !== "string") issues.push({ field: "evidence", expected: "a string" })
  const differences = checkAuditDifferences(input.differences, issues)
  const requirementReview =
    input.requirementReview === undefined
      ? undefined
      : checkAgenticRequirementReviewShape(input.requirementReview, issues)
  const codeQuality =
    input.codeQuality === undefined
      ? undefined
      : checkCodeQualityReviewsShape(input.codeQuality, issues)
  const auditPhases =
    input.auditPhases === undefined
      ? undefined
      : checkAuditPhaseReviewsShape(input.auditPhases, issues)
  const auditor = isFilledString(input.auditor) ? input.auditor : undefined
  if (!auditor) issues.push({ field: "auditor", expected: "a non-empty string" })
  if (!isTimestamp(input.auditedAt)) {
    issues.push({ field: "auditedAt", expected: "an ISO 8601 timestamp" })
  }
  const reqoncileVersion = isFilledString(input.reqoncileVersion) ? input.reqoncileVersion : undefined
  if (input.reqoncileVersion !== undefined && !reqoncileVersion) {
    issues.push({ field: "reqoncileVersion", expected: "a non-empty string" })
  }
  const promptHash = isFilledString(input.promptHash) ? input.promptHash : undefined
  if (input.promptHash !== undefined && !promptHash) {
    issues.push({ field: "promptHash", expected: "a non-empty string" })
  }
  const model = isFilledString(input.model) ? input.model : undefined
  if (input.model !== undefined && !model) {
    issues.push({ field: "model", expected: "a non-empty string" })
  }
  // A report of a difference that names no difference would say "drifted" and leave the
  // reader without the nodes that may have to change.
  if (differences && input.result === "drifted" && differences.length === 0) {
    issues.push({ field: "differences", expected: "at least one difference for a drifted result" })
  }
  if (
    !systemVersionId ||
    !startNode ||
    !nodes ||
    (input.result !== "aligned" && input.result !== "drifted") ||
    !isNumberInRange(input.confidence, 0, 100) ||
    typeof input.evidence !== "string" ||
    !differences ||
    (input.requirementReview !== undefined && !requirementReview) ||
    (input.codeQuality !== undefined && !codeQuality) ||
    (input.auditPhases !== undefined && !auditPhases) ||
    !auditor ||
    !isTimestamp(input.auditedAt) ||
    (input.reqoncileVersion !== undefined && !reqoncileVersion) ||
    (input.promptHash !== undefined && !promptHash) ||
    (input.model !== undefined && !model)
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "audit-report",
    id: String(input.id),
    systemVersionId,
    startNode,
    nodes,
    result: input.result,
    confidence: input.confidence,
    evidence: input.evidence,
    differences,
    ...(requirementReview ? { requirementReview } : {}),
    ...(codeQuality ? { codeQuality } : {}),
    ...(auditPhases ? { auditPhases } : {}),
    auditor,
    auditedAt: input.auditedAt,
    ...(reqoncileVersion ? { reqoncileVersion } : {}),
    ...(promptHash ? { promptHash } : {}),
    ...(model ? { model } : {}),
  }
}

/** Check the shape of a parallel interactive session-audit record (SRQ-REQ-095). */
export function checkSessionAuditShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsSessionAuditRecord | undefined {
  const system = isFilledString(input.system) ? input.system : undefined
  if (!system) issues.push({ field: "system", expected: "a non-empty string" })
  const systemVersionId = isFilledString(input.systemVersionId) ? input.systemVersionId : undefined
  if (input.systemVersionId !== undefined && !systemVersionId) {
    issues.push({ field: "systemVersionId", expected: "a non-empty string" })
  }
  const startNode = isFilledString(input.startNode) ? input.startNode : undefined
  if (!startNode) issues.push({ field: "startNode", expected: "a non-empty string" })
  const nodes = checkAuditNodes(input.nodes, issues)
  if (input.result !== "aligned" && input.result !== "drifted") {
    issues.push({ field: "result", expected: "aligned or drifted" })
  }
  if (!isNumberInRange(input.confidence, 0, 100)) {
    issues.push({ field: "confidence", expected: "a number from 0 to 100" })
  }
  if (typeof input.evidence !== "string") issues.push({ field: "evidence", expected: "a string" })
  const differences = checkAuditDifferences(input.differences, issues)
  const requirementReview =
    input.requirementReview === undefined
      ? undefined
      : checkAgenticRequirementReviewShape(input.requirementReview, issues)
  const codeQuality =
    input.codeQuality === undefined
      ? undefined
      : checkCodeQualityReviewsShape(input.codeQuality, issues)
  const auditPhases =
    input.auditPhases === undefined
      ? undefined
      : checkAuditPhaseReviewsShape(input.auditPhases, issues)
  const auditor = isFilledString(input.auditor) ? input.auditor : undefined
  if (!auditor) issues.push({ field: "auditor", expected: "a non-empty string" })
  if (!isTimestamp(input.auditedAt)) {
    issues.push({ field: "auditedAt", expected: "an ISO 8601 timestamp" })
  }
  const model = isFilledString(input.model) ? input.model : undefined
  if (input.model !== undefined && !model) {
    issues.push({ field: "model", expected: "a non-empty string" })
  }
  const sessionId = isFilledString(input.sessionId) ? input.sessionId : undefined
  if (input.sessionId !== undefined && !sessionId) {
    issues.push({ field: "sessionId", expected: "a non-empty string" })
  }
  const requestId = isFilledString(input.requestId) ? input.requestId : undefined
  if (input.requestId !== undefined && !requestId) {
    issues.push({ field: "requestId", expected: "a non-empty string" })
  }
  if (differences && input.result === "drifted" && differences.length === 0) {
    issues.push({ field: "differences", expected: "at least one difference for a drifted result" })
  }
  if (
    !system ||
    (input.systemVersionId !== undefined && !systemVersionId) ||
    !startNode ||
    !nodes ||
    (input.result !== "aligned" && input.result !== "drifted") ||
    !isNumberInRange(input.confidence, 0, 100) ||
    typeof input.evidence !== "string" ||
    !differences ||
    (input.requirementReview !== undefined && !requirementReview) ||
    (input.codeQuality !== undefined && !codeQuality) ||
    (input.auditPhases !== undefined && !auditPhases) ||
    !auditor ||
    !isTimestamp(input.auditedAt) ||
    (input.model !== undefined && !model) ||
    (input.sessionId !== undefined && !sessionId) ||
    (input.requestId !== undefined && !requestId)
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "session-audit",
    id: String(input.id),
    system,
    ...(systemVersionId ? { systemVersionId } : {}),
    startNode,
    nodes,
    result: input.result,
    confidence: input.confidence,
    evidence: input.evidence,
    differences,
    ...(requirementReview ? { requirementReview } : {}),
    ...(codeQuality ? { codeQuality } : {}),
    ...(auditPhases ? { auditPhases } : {}),
    auditor,
    auditedAt: input.auditedAt,
    ...(model ? { model } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(requestId ? { requestId } : {}),
  }
}
