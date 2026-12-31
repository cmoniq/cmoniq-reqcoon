import type {
  RecordsAuditReportRecord,
  RecordsRecord,
  RecordsReleaseNotesRecord,
  RecordsSessionAuditRecord,
  RecordsSnapshotNode,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "./model.js"
import type { RecordsPage } from "./store.js"
import { MAX_LIST_LIMIT } from "./protocol.js"
import type { TestRunStatus } from "../core/functional-test-types.js"

/**
 * The view of a system version.
 *
 * The view shows what a version has — its audit reports, its test reports and its
 * release notes — and what it does not have. What is missing is never shown as good:
 * a requirement without an audit report and a requirement without a test are named.
 */

/** Latest recorded test report for each test kind on one system version (SRQ-REQ-057). */
export interface LatestVersionTestReports {
  readonly unit?: RecordsTestReportRecord
  readonly deployment?: RecordsTestReportRecord
}

/** What the view of a system version holds. */
export interface RecordsVersionView {
  /** The version itself. */
  readonly systemVersion: RecordsSystemVersionRecord
  /** Human-readable name of this configuration of repository versions (SRQ-REQ-038). */
  readonly configurationName: string
  /** The audit reports of the version — they never change. */
  readonly auditReports: readonly RecordsAuditReportRecord[]
  /** The parallel session-audit stand-ins attached to the version (SRQ-REQ-095). */
  readonly sessionAudits: readonly RecordsSessionAuditRecord[]
  /** The test reports of the version — they never change. */
  readonly testReports: readonly RecordsTestReportRecord[]
  /** The latest unit and latest deployment test report bound to this version (SRQ-REQ-057). */
  readonly latestTests: LatestVersionTestReports
  /** The release notes of the version — every correction is its own entry. */
  readonly releaseNotes: readonly RecordsReleaseNotesRecord[]
  /** What is missing — never shown as good. */
  readonly missing: readonly string[]
}

/**
 * Format a concise, deterministic configuration label for a system version (SRQ-REQ-038).
 *
 * Names the system, its canonical release name when stamped, and every repository commit
 * that belongs to this configuration.
 */
export function formatVersionConfigurationName(
  version: Pick<RecordsSystemVersionRecord, "system" | "name" | "commits">,
): string {
  const commitParts = version.commits.map(
    (entry) => `${entry.repository}@${entry.commit.slice(0, 7)}`,
  )
  const commitsLabel = commitParts.length > 0 ? ` (${commitParts.join(", ")})` : ""
  if (version.name) return `${version.system}@${version.name}${commitsLabel}`
  return `${version.system}${commitsLabel}`
}

/** Derive the overall status of one test report from its recorded results. */
export function summarizeTestReportStatus(report: RecordsTestReportRecord): TestRunStatus {
  if (report.results.length === 0) return "error"
  if (report.results.some((result) => result.status === "error")) return "error"
  if (report.results.some((result) => result.status === "failed")) return "failed"
  return "passed"
}

/** Pick the latest test report per kind (`unit` and `deployment`) by newest `ranAt`. */
export function latestTestsByKind(
  testReports: readonly RecordsTestReportRecord[],
): LatestVersionTestReports {
  let unit: RecordsTestReportRecord | undefined
  let deployment: RecordsTestReportRecord | undefined
  for (const report of testReports) {
    if (report.kindOfTest === "unit") {
      if (!unit || report.ranAt >= unit.ranAt) unit = report
    } else if (report.kindOfTest === "deployment") {
      if (!deployment || report.ranAt >= deployment.ranAt) deployment = report
    }
  }
  return {
    ...(unit ? { unit } : {}),
    ...(deployment ? { deployment } : {}),
  }
}

/** Paginate every record bound to one `systemVersionId` from any records reader (SRQ-REQ-065). */
export async function listAllRecordsForVersion(
  listPage: (request: {
    readonly systemVersionId: string
    readonly limit: number
    readonly cursor?: string
  }) => Promise<RecordsPage>,
  versionId: string,
): Promise<readonly RecordsRecord[]> {
  const all: RecordsRecord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await listPage({
      systemVersionId: versionId,
      limit: MAX_LIST_LIMIT,
      ...(cursor ? { cursor } : {}),
    })
    all.push(...page.records)
    if (!page.hasMore || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return all
}

/** The nodes of a snapshot that are requirements. */
function requirementNodes(version: RecordsSystemVersionRecord): readonly RecordsSnapshotNode[] {
  return (version.snapshot?.nodes ?? []).filter((node) => node.kind === "requirement")
}

/** Whether a record belongs to the version. */
function belongsToVersion(record: RecordsRecord, versionId: string): boolean {
  return "systemVersionId" in record && record.systemVersionId === versionId
}

/**
 * Build the view of a system version.
 *
 * The records are the ones of the service that belong to the version; the view does not
 * read anything else, so it cannot show a record of another version by accident.
 */
export function buildVersionView(options: {
  /** The version the view is about. */
  readonly systemVersion: RecordsSystemVersionRecord
  /** The records of the service. */
  readonly records: readonly RecordsRecord[]
}): RecordsVersionView {
  const versionId = options.systemVersion.id
  const own = options.records.filter((record) => belongsToVersion(record, versionId))

  const auditReports = own
    .filter((record): record is RecordsAuditReportRecord => record.kind === "audit-report")
    .sort((left, right) => left.auditedAt.localeCompare(right.auditedAt))
  const sessionAudits = own
    .filter((record): record is RecordsSessionAuditRecord => record.kind === "session-audit")
    .sort((left, right) => left.auditedAt.localeCompare(right.auditedAt))
  const testReports = own
    .filter((record): record is RecordsTestReportRecord => record.kind === "test-report")
    .sort((left, right) => left.ranAt.localeCompare(right.ranAt))
  const releaseNotes = own
    .filter((record): record is RecordsReleaseNotesRecord => record.kind === "release-notes")
    .sort((left, right) => left.writtenAt.localeCompare(right.writtenAt))

  const missing: string[] = []
  // Without its snapshot nobody can tell which requirements have no report.
  if (!options.systemVersion.snapshot) missing.push("the version has no snapshot, or it could not be read")
  if (!options.systemVersion.name) missing.push("the version has no name")
  if (releaseNotes.length === 0) missing.push("the version has no release notes")
  if (testReports.length === 0) missing.push("the version has no test report")

  const audited = new Set<string>()
  for (const report of [...auditReports, ...sessionAudits]) {
    audited.add(report.startNode)
    for (const node of report.nodes) {
      if (node.kind === "requirement") audited.add(node.id)
    }
  }
  const tested = new Set(
    testReports.flatMap((report) => report.results.map((result) => result.name)),
  )

  for (const node of requirementNodes(options.systemVersion)) {
    if (!audited.has(node.id)) missing.push(`no audit report for ${node.id}`)
    if (testReports.length > 0 && !tested.has(node.id)) missing.push(`no test result for ${node.id}`)
  }

  return {
    systemVersion: options.systemVersion,
    configurationName: formatVersionConfigurationName(options.systemVersion),
    auditReports,
    sessionAudits,
    testReports,
    latestTests: latestTestsByKind(testReports),
    releaseNotes,
    missing,
  }
}

function formatLatestTestLine(
  label: "unit" | "deployment",
  report: RecordsTestReportRecord | undefined,
): string {
  if (!report) return `  latest ${label} test: (none)`
  const status = summarizeTestReportStatus(report)
  const failed = report.results.filter((result) => result.status !== "passed").length
  return `  latest ${label} test: ${status} (${report.results.length} results, ${failed} not passed) at ${report.ranAt}`
}

/** The view as text, for the command line. */
export function renderVersionView(view: RecordsVersionView): string {
  const version = view.systemVersion
  const lines: string[] = []
  lines.push(`system version ${version.id}`)
  lines.push(`  system: ${version.system}`)
  lines.push(`  name: ${version.name ?? "(none)"}`)
  lines.push(`  configuration: ${view.configurationName}`)
  if (version.packageName || version.packageVersion) {
    lines.push(`  package: ${version.packageName ?? "(unknown)"}@${version.packageVersion ?? "(unknown)"}`)
  }
  if (version.releaseTag) {
    lines.push(`  release tag: ${version.releaseTag}`)
  }
  for (const commit of version.commits) {
    lines.push(`  commit: ${commit.repository} ${commit.commit}`)
  }
  const nodes = version.snapshot?.nodes ?? []
  lines.push(`  nodes: ${nodes.length}`)

  lines.push("")
  lines.push(`audit reports (${view.auditReports.length}):`)
  for (const report of view.auditReports) {
    lines.push(`  ${report.startNode} — ${report.result} (${report.confidence}%) by ${report.auditor} at ${report.auditedAt}`)
  }

  if (view.sessionAudits.length > 0) {
    lines.push("")
    lines.push(`session audits (${view.sessionAudits.length}):`)
    for (const report of view.sessionAudits) {
      lines.push(`  ${report.startNode} — ${report.result} (${report.confidence}%) by ${report.auditor} at ${report.auditedAt}`)
    }
  }

  lines.push("")
  lines.push(`test reports (${view.testReports.length}):`)
  lines.push(formatLatestTestLine("unit", view.latestTests.unit))
  lines.push(formatLatestTestLine("deployment", view.latestTests.deployment))
  for (const report of view.testReports) {
    const failed = report.results.filter((result) => result.status !== "passed").length
    lines.push(`  ${report.kindOfTest} — ${report.results.length} results, ${failed} not passed, at ${report.ranAt}`)
  }

  lines.push("")
  lines.push(`release notes (${view.releaseNotes.length}):`)
  for (const notes of view.releaseNotes) {
    lines.push(`  ${notes.writtenAt} by ${notes.author}${notes.supersedes ? ` (corrects ${notes.supersedes})` : ""}`)
    const summaryLine = notes.text.trim().split(/\r?\n/)[0]?.trim()
    if (summaryLine) lines.push(`    ${summaryLine}`)
  }

  lines.push("")
  if (view.missing.length === 0) {
    lines.push("missing: nothing")
  } else {
    lines.push(`missing (${view.missing.length}):`)
    for (const entry of view.missing) lines.push(`  ${entry}`)
  }

  return lines.join("\n")
}
