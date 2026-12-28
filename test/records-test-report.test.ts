import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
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

/** Whether a PID is still live (treating Linux zombies unreaped by a namespace PID 1 as terminated). */
function isProcessLive(pid: number): boolean {
  try {
    process.kill(pid, 0)
  } catch {
    return false
  }
  if (process.platform === "linux") {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8")
      const state = stat.slice(stat.lastIndexOf(")") + 2, stat.lastIndexOf(")") + 3)
      if (state === "Z" || state === "X") return false
    } catch {
      return false
    }
  }
  return true
}

test("a timed-out run kills its descendant process group instead of hanging on open stdio", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-timeout-pgid-"))
  const pidFile = join(dir, "grandchild.pid")
  let grandchildPid: number | undefined
  try {
    const childCode = [
      `const fs = require("node:fs");`,
      `fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`,
      `setInterval(() => {}, 1000);`,
    ].join(" ")
    const command = `${JSON.stringify(process.execPath)} -e ${JSON.stringify(childCode)} && echo never`
    const startedAt = Date.now()
    const report = await runTestsForVersion({
      systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
      kindOfTest: "unit",
      command,
      cwd: dir,
      timeoutSeconds: 1,
      cases: [],
    })
    const elapsedMs = Date.now() - startedAt
    assert.equal(report.results[0]?.status, "error")
    assert.ok(elapsedMs < 5000, `expected timeout to settle quickly, took ${elapsedMs}ms`)
    grandchildPid = Number.parseInt(readFileSync(pidFile, "utf8").trim(), 10)
    assert.ok(Number.isInteger(grandchildPid) && grandchildPid > 0)
    let alive = true
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (!isProcessLive(grandchildPid)) {
        alive = false
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    assert.equal(alive, false, `expected grandchild PID ${grandchildPid} to be killed on timeout`)
  } finally {
    if (grandchildPid !== undefined) {
      try {
        process.kill(grandchildPid, "SIGKILL")
      } catch {
        // Already terminated.
      }
    }
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a run that exits cleanly settles even if a detached descendant keeps stdio open", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-detached-stdio-"))
  const pidFile = join(dir, "daemon.pid")
  let daemonPid: number | undefined
  try {
    const launcherCode = [
      `const fs = require("node:fs");`,
      `const { spawn } = require("node:child_process");`,
      `const c = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "inherit" });`,
      `fs.writeFileSync(${JSON.stringify(pidFile)}, String(c.pid));`,
      `c.unref();`,
      `process.stdout.write("done\\n");`,
    ].join(" ")
    const command = `${JSON.stringify(process.execPath)} -e ${JSON.stringify(launcherCode)}`
    const startedAt = Date.now()
    const report = await runTestsForVersion({
      systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
      kindOfTest: "unit",
      command,
      cwd: dir,
      timeoutSeconds: 15,
      cases: [],
    })
    const elapsedMs = Date.now() - startedAt
    daemonPid = Number.parseInt(readFileSync(pidFile, "utf8").trim(), 10)
    assert.equal(report.results[0]?.status, "passed")
    assert.match(report.results[0]?.detail ?? "", /done/)
    assert.ok(elapsedMs < 5000, `expected exit to settle despite open detached stdio, took ${elapsedMs}ms`)
  } finally {
    if (daemonPid !== undefined) {
      try {
        process.kill(daemonPid, "SIGKILL")
      } catch {
        // Already terminated.
      }
    }
    rmSync(dir, { recursive: true, force: true })
  }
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
