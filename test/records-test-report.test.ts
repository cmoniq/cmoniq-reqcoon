import test from "node:test"
import assert from "node:assert/strict"
import { buildTestReport, runTestsForVersion } from "../src/records/version-test-report.js"
import { SAMPLE_SYSTEM_VERSION_ID } from "./records-samples.js"

/** The folder the invented commands run in. */
const CWD = process.cwd()

/** A command that succeeds. */
const PASSES = "node -e \"process.stdout.write('ok')\""

/** A command that fails. */
const FAILS = "node -e \"process.exit(3)\""

test("the report holds the run of the system and the run of every test of a requirement", async () => {
  const report = await runTestsForVersion({
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    kindOfTest: "unit",
    command: PASSES,
    cwd: CWD,
    timeoutSeconds: 30,
    cases: [{ srq: "SRQ-REQ-001", command: PASSES }],
  })
  assert.equal(report.kindOfTest, "unit")
  assert.equal(report.systemVersionId, SAMPLE_SYSTEM_VERSION_ID)
  assert.equal(report.results.length, 2)
  assert.equal(report.results[0]?.name, "the tests of the system")
  assert.equal(report.results[0]?.status, "passed")
  assert.equal(report.results[1]?.name, "SRQ-REQ-001")
  assert.equal(report.results[1]?.status, "passed")
})

test("a failing test is not a pass", async () => {
  const report = await runTestsForVersion({
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    kindOfTest: "unit",
    command: FAILS,
    cwd: CWD,
    timeoutSeconds: 30,
    cases: [{ srq: "SRQ-REQ-001", command: PASSES }],
  })
  assert.equal(report.results[0]?.status, "failed")
  assert.equal(report.results[1]?.status, "passed")
})

test("a run that was stopped is an error and never a pass", async () => {
  const report = await runTestsForVersion({
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    kindOfTest: "deployment",
    command: "sleep 2",
    cwd: CWD,
    timeoutSeconds: 1,
    cases: [],
  })
  assert.equal(report.results[0]?.status, "error")
  assert.notEqual(report.results[0]?.status, "passed")
})

test("a command that cannot run is not a pass", async () => {
  const report = await runTestsForVersion({
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    kindOfTest: "unit",
    command: "this-command-does-not-exist-reqcoon-records",
    cwd: CWD,
    timeoutSeconds: 30,
    cases: [],
  })
  assert.notEqual(report.results[0]?.status, "passed")
})

test("the report of a run has its own id, and the same run has the same id", () => {
  const options = {
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    kindOfTest: "unit" as const,
    results: [{ name: "the tests of the system", status: "passed" as const }],
    ranAt: "2026-11-30T11:00:00Z",
  }
  const first = buildTestReport(options)
  const second = buildTestReport(options)
  assert.equal(first.id, second.id)
  const other = buildTestReport({ ...options, ranAt: "2026-11-30T12:00:00Z" })
  assert.notEqual(first.id, other.id)
})
