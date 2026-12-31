/**
 * Version-bound test-result summaries and record bindings for a displayed system version (SRQ-REQ-057, SRQ-REQ-065).
 *
 * Kept separate from `system-version.ts` so version selection/naming and bound record
 * projections stay small and focused.
 */

import type {
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "../records/model.js"
import {
  buildVersionView,
  latestTestsByKind,
  summarizeTestReportStatus,
} from "../records/version-view.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { SrqTestStatus, TestResultFile, TestRunStatus } from "./functional-test-types.js"
import { getRecordsLookupIndex } from "./records-index.js"

/** Summary of the latest test run of one kind (`unit` or `deployment`) on a version (SRQ-REQ-057). */
export interface VersionTestKindSummary {
  readonly status: TestRunStatus | "unknown"
  readonly reportId?: string
  readonly ranAt?: string
  readonly command?: string
  readonly total: number
  readonly passed: number
  readonly failed: number
}

/** Latest unit and deployment test results for the displayed system version (SRQ-REQ-057). */
export interface SystemVersionTestResults {
  readonly systemVersionId?: string
  readonly unit: VersionTestKindSummary
  readonly deployment: VersionTestKindSummary
}

/** Audit reports, test reports, and release notes strictly bound to the active system version (SRQ-REQ-065). */
export interface SystemVersionBindings {
  readonly systemVersionId: string
  readonly auditReports: readonly {
    readonly id: string
    readonly startNode: string
    readonly result: "aligned" | "drifted"
    readonly confidence: number
    readonly auditor: string
    readonly auditedAt: string
  }[]
  readonly testReports: readonly {
    readonly id: string
    readonly kindOfTest: "unit" | "deployment"
    readonly status: TestRunStatus
    readonly ranAt: string
    readonly command?: string
    readonly total: number
    readonly failed: number
  }[]
  readonly releaseNotes: readonly {
    readonly id: string
    readonly text: string
    readonly author: string
    readonly writtenAt: string
    readonly supersedes?: string
  }[]
  readonly missing: readonly string[]
}

/** Whole-system result label used by `reqcoon-records test`. */
const WHOLE_SYSTEM_TEST_RESULT_NAME = "the tests of the system"

const UNKNOWN_TEST_KIND_SUMMARY: VersionTestKindSummary = {
  status: "unknown",
  total: 0,
  passed: 0,
  failed: 0,
}

function summarizeReportKind(report: RecordsTestReportRecord | undefined): VersionTestKindSummary {
  if (!report) return UNKNOWN_TEST_KIND_SUMMARY
  const passed = report.results.filter((r) => r.status === "passed").length
  const failed = report.results.length - passed
  return {
    status: summarizeTestReportStatus(report),
    reportId: report.id,
    ranAt: report.ranAt,
    ...(report.command ? { command: report.command } : {}),
    total: report.results.length,
    passed,
    failed,
  }
}

function summarizeLocalTestFile(file: TestResultFile): VersionTestKindSummary {
  const total = file.cases.length > 0 ? file.cases.length : 1
  const passed =
    file.cases.length > 0
      ? file.cases.filter((c) => c.status === "passed").length
      : file.status === "passed"
        ? 1
        : 0
  return {
    status: file.status,
    ...(file.generatedAt ? { ranAt: file.generatedAt } : {}),
    ...(file.command ? { command: file.command } : {}),
    total,
    passed,
    failed: total - passed,
  }
}

/**
 * Latest unit and deployment test summaries for one chosen system version (SRQ-REQ-057).
 *
 * Reads records bound to `versionId` when present; when no version-bound records exist and
 * no explicit different version was selected, falls back to the local test result file.
 */
export function buildSystemVersionTestResults(options: {
  readonly records?: WorkspaceRecords
  readonly versionId?: string
  readonly localTestResults?: TestResultFile
  readonly explicitVersionSelected?: boolean
}): SystemVersionTestResults {
  const { records, versionId, localTestResults, explicitVersionSelected } = options
  if (records?.available && versionId) {
    const versionReports = getRecordsLookupIndex(records).testReportsByVersion.get(versionId) ?? []
    if (versionReports.length > 0 || explicitVersionSelected) {
      const latest = latestTestsByKind(versionReports)
      return {
        systemVersionId: versionId,
        unit: summarizeReportKind(latest.unit),
        deployment: summarizeReportKind(latest.deployment),
      }
    }
  }
  if (localTestResults) {
    const summary = summarizeLocalTestFile(localTestResults)
    const isDeployment = localTestResults.class === "deployment_test"
    return {
      ...(versionId ? { systemVersionId: versionId } : {}),
      unit: isDeployment ? UNKNOWN_TEST_KIND_SUMMARY : summary,
      deployment: isDeployment ? summary : UNKNOWN_TEST_KIND_SUMMARY,
    }
  }
  return {
    ...(versionId ? { systemVersionId: versionId } : {}),
    unit: UNKNOWN_TEST_KIND_SUMMARY,
    deployment: UNKNOWN_TEST_KIND_SUMMARY,
  }
}

/** Derive one SRQ's test status from one version-bound test report (per-SRQ case beats whole-system run). */
export function srqStatusFromTestReport(
  report: RecordsTestReportRecord | undefined,
  srqId: string,
  hasMatchingLinkedTests: boolean,
): SrqTestStatus {
  if (!report) return "unknown"
  const direct = report.results.find((result) => result.name === srqId)
  if (direct) return direct.status === "passed" ? "passed" : "failed"
  const whole = report.results.find((result) => result.name === WHOLE_SYSTEM_TEST_RESULT_NAME)
  if (whole && hasMatchingLinkedTests) return whole.status === "passed" ? "passed" : "failed"
  return "unknown"
}

/** Build the bound audit reports, test reports, release notes, and missing list for a system version (SRQ-REQ-065). */
export function buildSystemVersionBindings(
  records: WorkspaceRecords | undefined,
  version: RecordsSystemVersionRecord | undefined,
): SystemVersionBindings | undefined {
  if (!records?.available || !version) return undefined
  const view = buildVersionView({
    systemVersion: version,
    records: [
      ...records.auditReports,
      ...(records.sessionAudits ?? []),
      ...records.testReports,
      ...records.releaseNotes,
    ],
  })
  return {
    systemVersionId: version.id,
    auditReports: view.auditReports.map((report) => ({
      id: report.id,
      startNode: report.startNode,
      result: report.result,
      confidence: report.confidence,
      auditor: report.auditor,
      auditedAt: report.auditedAt,
    })),
    testReports: view.testReports.map((report) => ({
      id: report.id,
      kindOfTest: report.kindOfTest,
      status: summarizeTestReportStatus(report),
      ranAt: report.ranAt,
      ...(report.command ? { command: report.command } : {}),
      total: report.results.length,
      failed: report.results.filter((r) => r.status !== "passed").length,
    })),
    releaseNotes: view.releaseNotes.map((note) => ({
      id: note.id,
      text: note.text,
      author: note.author,
      writtenAt: note.writtenAt,
      ...(note.supersedes ? { supersedes: note.supersedes } : {}),
    })),
    missing: view.missing,
  }
}
