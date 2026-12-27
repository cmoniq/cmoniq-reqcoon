import type {
  RecordsReleaseNotesRecord,
  RecordsSnapshot,
  RecordsSnapshotNode,
  RecordsSystemCommit,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
  RecordsTestResult,
} from "./model.js"
import type { RecordsIssue } from "./errors.js"
import { checkAuditReportShape, checkSessionAuditShape } from "./audit-report-shape.js"
import { isFilledString, isNumberInRange, isRecordObject, isTimestamp } from "./shape-helpers.js"

export { checkAuditReportShape, checkSessionAuditShape } from "./audit-report-shape.js"
export {
  checkAuditPhaseReviewsShape,
  checkCodeQualityReviewsShape,
} from "./audit-subreview-shapes.js"
export { checkHumanAlignmentReviewShape, checkHumanRequirementReviewShape } from "./review-shapes.js"
export { isFilledString, isRecordObject } from "./shape-helpers.js"

/**
 * The shape of every kind of record.
 *
 * Each builder checks the fields of its kind and hands back the typed record, or the
 * things that are wrong with it. The fields are checked one by one, so that the refusal
 * names every wrong field and not only the first one.
 */

/** Check the commits of a system version: every repository once, every commit named. */
function checkCommits(value: unknown, issues: RecordsIssue[]): RecordsSystemCommit[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push({ field: "commits", expected: "a non-empty list of { repository, commit }" })
    return undefined
  }
  const commits: RecordsSystemCommit[] = []
  const seen = new Set<string>()
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "commits", expected: "a list of { repository, commit }" })
      complete = false
      continue
    }
    if (!isFilledString(entry.repository)) {
      issues.push({ field: "commits[].repository", expected: "a non-empty string" })
      complete = false
    }
    if (!isFilledString(entry.commit)) {
      issues.push({ field: "commits[].commit", expected: "a non-empty string" })
      complete = false
    }
    if (seen.has(String(entry.repository))) {
      issues.push({ field: "commits[].repository", expected: "every repository once" })
      complete = false
    }
    seen.add(String(entry.repository))
    commits.push({ repository: String(entry.repository), commit: String(entry.commit) })
  }
  return complete ? commits : undefined
}

/** Check the nodes of a snapshot: their text, their links and their hashes — never file content. */
function checkSnapshot(value: unknown, issues: RecordsIssue[]): RecordsSnapshot | undefined {
  if (value === undefined) return undefined
  if (!isRecordObject(value) || !Array.isArray(value.nodes)) {
    issues.push({ field: "snapshot", expected: "{ nodes: [...] }" })
    return undefined
  }
  const nodes: RecordsSnapshotNode[] = []
  let complete = true
  for (const entry of value.nodes) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "snapshot.nodes[]", expected: "{ id, kind, hash }" })
      complete = false
      continue
    }
    if (!isFilledString(entry.id)) {
      issues.push({ field: "snapshot.nodes[].id", expected: "a non-empty string" })
      complete = false
    }
    if (!isFilledString(entry.kind)) {
      issues.push({ field: "snapshot.nodes[].kind", expected: "a non-empty string" })
      complete = false
    }
    if (!isFilledString(entry.hash)) {
      issues.push({ field: "snapshot.nodes[].hash", expected: "a non-empty string" })
      complete = false
    }
    if (entry.text !== undefined && typeof entry.text !== "string") {
      issues.push({ field: "snapshot.nodes[].text", expected: "a string" })
      complete = false
    }
    if (entry.termsHash !== undefined && !isFilledString(entry.termsHash)) {
      issues.push({ field: "snapshot.nodes[].termsHash", expected: "a non-empty string" })
      complete = false
    }
    if (entry.links !== undefined && !Array.isArray(entry.links)) {
      issues.push({ field: "snapshot.nodes[].links", expected: "a list of strings" })
      complete = false
    }
    const links = Array.isArray(entry.links) ? entry.links.map(String) : undefined
    nodes.push({
      id: String(entry.id),
      kind: String(entry.kind),
      hash: String(entry.hash),
      text: typeof entry.text === "string" ? entry.text : undefined,
      ...(typeof entry.termsHash === "string" ? { termsHash: entry.termsHash } : {}),
      links,
    })
  }
  return complete ? { nodes } : undefined
}

/** Check the results of one test run. */
function checkTestResults(value: unknown, issues: RecordsIssue[]): RecordsTestResult[] | undefined {
  if (!Array.isArray(value)) {
    issues.push({ field: "results", expected: "a list of { name, status }" })
    return undefined
  }
  const results: RecordsTestResult[] = []
  let complete = true
  for (const entry of value) {
    if (!isRecordObject(entry)) {
      issues.push({ field: "results[]", expected: "{ name, status }" })
      complete = false
      continue
    }
    if (!isFilledString(entry.name)) {
      issues.push({ field: "results[].name", expected: "a non-empty string" })
      complete = false
    }
    if (entry.status !== "passed" && entry.status !== "failed" && entry.status !== "error") {
      issues.push({ field: "results[].status", expected: "passed, failed or error" })
      complete = false
    }
    if (entry.detail !== undefined && typeof entry.detail !== "string") {
      issues.push({ field: "results[].detail", expected: "a string" })
      complete = false
    }
    results.push({
      name: String(entry.name),
      status: entry.status as RecordsTestResult["status"],
      detail: typeof entry.detail === "string" ? entry.detail : undefined,
    })
  }
  return complete ? results : undefined
}

/** Check the shape of a system version. */
export function checkSystemVersionShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsSystemVersionRecord | undefined {
  const system = isFilledString(input.system) ? input.system : undefined
  if (!system) issues.push({ field: "system", expected: "a non-empty string" })
  const commits = checkCommits(input.commits, issues)
  const snapshot = checkSnapshot(input.snapshot, issues)
  if (input.name !== undefined && !isFilledString(input.name)) {
    issues.push({ field: "name", expected: "a non-empty string" })
  }
  if (input.committedAt !== undefined && !isTimestamp(input.committedAt)) {
    issues.push({ field: "committedAt", expected: "an ISO 8601 timestamp" })
  }
  if (input.packageName !== undefined && !isFilledString(input.packageName)) {
    issues.push({ field: "packageName", expected: "a non-empty string" })
  }
  if (input.packageVersion !== undefined && !isFilledString(input.packageVersion)) {
    issues.push({ field: "packageVersion", expected: "a non-empty string" })
  }
  if (input.releaseTag !== undefined && !isFilledString(input.releaseTag)) {
    issues.push({ field: "releaseTag", expected: "a non-empty string" })
  }
  if (!system || !commits) return undefined
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "system-version",
    id: String(input.id),
    system,
    commits,
    snapshot,
    name: typeof input.name === "string" ? input.name : undefined,
    ...(typeof input.committedAt === "string" ? { committedAt: input.committedAt } : {}),
    ...(typeof input.packageName === "string" ? { packageName: input.packageName } : {}),
    ...(typeof input.packageVersion === "string" ? { packageVersion: input.packageVersion } : {}),
    ...(typeof input.releaseTag === "string" ? { releaseTag: input.releaseTag } : {}),
  }
}

/** Check the shape of the release notes. */
export function checkReleaseNotesShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsReleaseNotesRecord | undefined {
  const systemVersionId = isFilledString(input.systemVersionId) ? input.systemVersionId : undefined
  if (!systemVersionId) issues.push({ field: "systemVersionId", expected: "a non-empty string" })
  if (typeof input.text !== "string") issues.push({ field: "text", expected: "a string" })
  const author = isFilledString(input.author) ? input.author : undefined
  if (!author) issues.push({ field: "author", expected: "a non-empty string" })
  if (!isTimestamp(input.writtenAt)) {
    issues.push({ field: "writtenAt", expected: "an ISO 8601 timestamp" })
  }
  if (input.supersedes !== undefined && !isFilledString(input.supersedes)) {
    issues.push({ field: "supersedes", expected: "a non-empty string" })
  }
  if (!systemVersionId || !author || typeof input.text !== "string" || !isTimestamp(input.writtenAt)) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "release-notes",
    id: String(input.id),
    systemVersionId,
    text: input.text,
    author,
    writtenAt: input.writtenAt,
    supersedes: typeof input.supersedes === "string" ? input.supersedes : undefined,
  }
}

/** Check the shape of a test report. */
export function checkTestReportShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsTestReportRecord | undefined {
  const systemVersionId = isFilledString(input.systemVersionId) ? input.systemVersionId : undefined
  if (!systemVersionId) issues.push({ field: "systemVersionId", expected: "a non-empty string" })
  if (input.kindOfTest !== "unit" && input.kindOfTest !== "deployment") {
    issues.push({ field: "kindOfTest", expected: "unit or deployment" })
  }
  const results = checkTestResults(input.results, issues)
  if (!isTimestamp(input.ranAt)) issues.push({ field: "ranAt", expected: "an ISO 8601 timestamp" })
  if (input.command !== undefined && typeof input.command !== "string") {
    issues.push({ field: "command", expected: "a string" })
  }
  if (
    !systemVersionId ||
    !results ||
    (input.kindOfTest !== "unit" && input.kindOfTest !== "deployment") ||
    !isTimestamp(input.ranAt)
  ) {
    return undefined
  }
  return {
    schemaVersion: Number(input.schemaVersion),
    kind: "test-report",
    id: String(input.id),
    systemVersionId,
    kindOfTest: input.kindOfTest,
    results,
    ranAt: input.ranAt,
    command: typeof input.command === "string" ? input.command : undefined,
  }
}
