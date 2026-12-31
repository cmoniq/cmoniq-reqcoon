import test from "node:test"
import assert from "node:assert/strict"
import { buildVersionView, renderVersionView } from "../src/records/version-view.js"
import { buildTestReport } from "../src/records/version-test-report.js"
import {
  SAMPLE_SYSTEM_VERSION_ID,
  sampleAuditReport,
  sampleReleaseNotes,
  sampleSystemVersion,
  sampleSystemVersionOf,
} from "./records-samples.js"

/** A test report that covers the requirement of the sample version.
 * Proves TST-REQ-038, TST-REQ-065 — the system requirements whose proof this suite carries.
 */
function sampleTestReportOf(versionId: string) {
  return buildTestReport({
    systemVersionId: versionId,
    kindOfTest: "unit",
    results: [{ name: "SRQ-REQ-001", status: "passed" }],
    ranAt: "2026-11-30T11:00:00Z",
  })
}

test("the view shows what the version has (WF-REQ-10)", () => {
  const version = sampleSystemVersion("the first version")
  const view = buildVersionView({
    systemVersion: version,
    records: [
      sampleAuditReport(),
      sampleTestReportOf(version.id),
      sampleReleaseNotes(),
    ],
  })
  assert.equal(view.auditReports.length, 1)
  assert.equal(view.testReports.length, 1)
  assert.equal(view.releaseNotes.length, 1)
  assert.deepEqual(view.missing, [])
})

test("what is missing is named, and it is never shown as good", () => {
  const version = sampleSystemVersion()
  const view = buildVersionView({ systemVersion: version, records: [] })
  assert.ok(view.missing.includes("the version has no name"))
  assert.ok(view.missing.includes("the version has no release notes"))
  assert.ok(view.missing.includes("the version has no test report"))
  assert.ok(view.missing.includes("no audit report for SRQ-REQ-001"))

  const text = renderVersionView(view)
  assert.match(text, /missing/)
  assert.match(text, /no audit report for SRQ-REQ-001/)
  assert.match(text, /the version has no release notes/)
})

test("a requirement without a test result is named", () => {
  const version = sampleSystemVersion("the first version")
  const report = buildTestReport({
    systemVersionId: version.id,
    kindOfTest: "unit",
    results: [{ name: "another test", status: "passed" }],
    ranAt: "2026-11-30T11:00:00Z",
  })
  const view = buildVersionView({ systemVersion: version, records: [report] })
  assert.ok(view.missing.includes("no test result for SRQ-REQ-001"))
})

test("a record of another version is not shown", () => {
  const version = sampleSystemVersion("the first version")
  const other = sampleSystemVersionOf({ commit: "2222222222222222222222222222222222222222" })
  const view = buildVersionView({
    systemVersion: version,
    records: [
      sampleTestReportOf(other.id),
      {
        ...sampleAuditReport(),
        systemVersionId: other.id,
      },
    ],
  })
  assert.equal(view.auditReports.length, 0)
  assert.equal(view.testReports.length, 0)
})

test("the id of the version of the samples is the one the service computes", () => {
  assert.equal(SAMPLE_SYSTEM_VERSION_ID, sampleSystemVersion().id)
})
