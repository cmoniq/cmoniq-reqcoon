import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  readUsageState,
  resolveTelemetryConfig,
  telemetryUsageStatePath,
  type TelemetryFetch,
} from "@cmoniq/cmoniq-config"
import { pushReqcoonRizzplay, runReqcoonInit, runReqcoonUninstall } from "../src/cli-lifecycle.js"
import { runReqcoonDoctor, runReqcoonUpdate } from "../src/cli-lifecycle-doctor.js"
import {
  maybeDispatchReqcoonDailyPulse,
  maybeDispatchReqcoonUninstallPulse,
  recordReqcoonUsage,
  runReqcoonFeedbackCommand,
  runReqcoonTelemetryCommand,
} from "../src/cli-telemetry.js"

function captureStdout(fn: () => number | Promise<number>): Promise<{ code: number; stdout: string }> {
  let stdout = ""
  const orig = process.stdout.write.bind(process.stdout)
  process.stdout.write = ((chunk: string | Uint8Array) => {
    stdout += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8")
    return true
  }) as typeof process.stdout.write
  return Promise.resolve()
    .then(fn)
    .then((code) => ({ code, stdout }))
    .finally(() => {
      process.stdout.write = orig
    })
}

test("reqcoon pushFunction (SRQ-REQ-092) and telemetry/feedback CLI (SRQ-REQ-093) (WF-REQ-13)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-telemetry-"))
  const env: NodeJS.ProcessEnv = {
    HOME: dir,
    XDG_CONFIG_HOME: join(dir, ".config"),
    XDG_STATE_HOME: join(dir, ".local", "state"),
    XDG_CACHE_HOME: join(dir, ".cache"),
  }
  try {
    runReqcoonInit({ env, yes: true })
    const entryAfterInit = readCmoniqToolsRegistry(cmoniqToolsPath(env)).tools.reqcoon
    assert.equal(entryAfterInit?.pushFunction?.push, "pushReqcoonRizzplay")
    assert.ok(entryAfterInit?.pushFunction?.entry.endsWith("/dist/src/cli-lifecycle.js"))

    const pushed = pushReqcoonRizzplay({ env })
    assert.ok(pushed.files.length >= 1)

    runReqcoonUpdate({ env })
    assert.equal(readCmoniqToolsRegistry(cmoniqToolsPath(env)).tools.reqcoon?.pushFunction?.push, "pushReqcoonRizzplay")

    const docBefore = runReqcoonDoctor({ env })
    assert.deepEqual(docBefore.telemetry, { dailyPulse: false, checkIns: true })

    let hits = 0
    const fetchImpl: TelemetryFetch = async () => {
      hits += 1
      return new Response(JSON.stringify({ ok: true, recorded: true }), { status: 201 })
    }
    assert.equal((await maybeDispatchReqcoonDailyPulse({ env, fetchImpl })).sent, false)
    assert.equal((await maybeDispatchReqcoonUninstallPulse({ env, fetchImpl })).sent, false)
    assert.equal(hits, 0)

    const preview = await captureStdout(() => runReqcoonTelemetryCommand(["preview", "--json"], { env }))
    assert.equal(preview.code, 0)
    assert.ok(JSON.parse(preview.stdout).tools.reqcoon)

    assert.equal((await captureStdout(() => runReqcoonTelemetryCommand(["enable", "--json"], { env }))).code, 0)
    assert.equal(runReqcoonDoctor({ env }).telemetry.dailyPulse, true)

    assert.equal((await maybeDispatchReqcoonDailyPulse({ env, now: "2026-12-23T12:00:00Z", fetchImpl })).sent, true)
    assert.equal(hits, 1)

    recordReqcoonUsage({ env, now: "2026-12-23T12:00:00Z", runs: 3, errors: 0 })
    assert.equal(readUsageState(telemetryUsageStatePath(env)).days["2026-12-23"]?.runs, 3)

    const email = ["user", "example.com"].join("@")
    const dry = await captureStdout(() =>
      runReqcoonFeedbackCommand(
        ["--origin", "agent_assisted", "--category", "cli_error", "--summary", `Contact ${email}`, "--json"],
        { env, fetchImpl },
      ),
    )
    assert.equal(dry.code, 0)
    assert.equal(hits, 1)
    assert.equal(JSON.parse(dry.stdout).payload.summary.includes(email), false)

    const sent = await captureStdout(() =>
      runReqcoonFeedbackCommand(["--rating", "5", "--category", "praise", "--summary", "Great", "--send", "--json"], { env, fetchImpl }),
    )
    assert.equal(sent.code, 0)
    assert.equal(hits, 2)

    assert.equal((await maybeDispatchReqcoonUninstallPulse({ env, now: "2026-12-23T14:00:00Z", fetchImpl })).sent, true)
    assert.equal(hits, 3)

    runReqcoonUninstall({ env, purge: true })
    assert.equal(resolveTelemetryConfig(readCmoniqToolsRegistry(cmoniqToolsPath(env))).installId, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
