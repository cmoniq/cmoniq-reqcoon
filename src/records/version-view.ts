import type {
  RecordsAuditReportRecord,
  RecordsRecord,
  RecordsReleaseNotesRecord,
  RecordsSessionAuditRecord,
  RecordsSnapshotNode,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "./model.js"

/**
 * The view of a system version.
 *
 * The view shows what a version has — its audit reports, its test reports and its
 * release notes — and what it does not have. What is missing is never shown as good:
 * a requirement without an audit report and a requirement without a test are named.
 */

/** What the view of a system version holds. */
export interface RecordsVersionView {
  /** The version itself. */
  readonly systemVersion: RecordsSystemVersionRecord
  /** The audit reports of the version — they never change. */
  readonly auditReports: readonly RecordsAuditReportRecord[]
  /** The parallel session-audit stand-ins attached to the version (SRQ-REQ-095). */
  readonly sessionAudits: readonly RecordsSessionAuditRecord[]
  /** The test reports of the version — they never change. */
  readonly testReports: readonly RecordsTestReportRecord[]
  /** The release notes of the version — every correction is its own entry. */
  readonly releaseNotes: readonly RecordsReleaseNotesRecord[]
  /** What is missing — never shown as good. */
  readonly missing: readonly string[]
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

  const auditReports = own.filter((record): record is RecordsAuditReportRecord =>
    record.kind === "audit-report",
  )
  const sessionAudits = own.filter((record): record is RecordsSessionAuditRecord =>
    record.kind === "session-audit",
  )
  const testReports = own.filter((record): record is RecordsTestReportRecord =>
    record.kind === "test-report",
  )
  const releaseNotes = own.filter((record): record is RecordsReleaseNotesRecord =>
    record.kind === "release-notes",
  )

  const missing: string[] = []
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
    auditReports,
    sessionAudits,
    testReports,
    releaseNotes,
    missing,
  }
}

/** The view as text, for the command line. */
export function renderVersionView(view: RecordsVersionView): string {
  const version = view.systemVersion
  const lines: string[] = []
  lines.push(`system version ${version.id}`)
  lines.push(`  system: ${version.system}`)
  lines.push(`  name: ${version.name ?? "(none)"}`)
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
  for (const report of view.testReports) {
    const failed = report.results.filter((result) => result.status !== "passed").length
    lines.push(`  ${report.kindOfTest} — ${report.results.length} results, ${failed} not passed, at ${report.ranAt}`)
  }

  lines.push("")
  lines.push(`release notes (${view.releaseNotes.length}):`)
  for (const notes of view.releaseNotes) {
    lines.push(`  ${notes.writtenAt} by ${notes.author}${notes.supersedes ? ` (corrects ${notes.supersedes})` : ""}`)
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
