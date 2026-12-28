import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { RecordsService } from "../src/records/service.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { closeLogger, createReqcoonLogger, setLogger } from "../src/logging/logger.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { startTestCockpit } from "./cockpit-fixture.js"
import { SAMPLE_ACCESS } from "./records-samples.js"
import type { RecordsHealth } from "../src/records/store.js"

/**
 * The archives of the runs of reqcoon.
 *
 * The archive tells what happened: the start of the run, one line per command, one line per
 * call that a server served, and the end of the run with its exit code. The console of the
 * command line stays what it was — the result on the normal output, a refusal on the error
 * output.
 */

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js")

/**
 * Runs the command line and reads the archive of the run.
 *
 * Every run writes into a folder of its own, so the archive of this run is the only file of
 * the folder and the test reads it without guessing.
 */
async function archiveOfRun(args: readonly string[], input?: string): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), "reqcoon-archive-"))
  try {
    await runCli(folder, args, input)
    return readArchive(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

/** The archive of a run: the one file of the folder that is not the summary. */
function readArchive(folder: string): string {
  const archives = readdirSync(folder).filter(
    (name) => name.endsWith(".log") && !name.endsWith("_csummary.log"),
  )
  assert.equal(archives.length, 1, `the run wrote ${archives.length} archives: ${archives.join(", ")}`)
  return readFileSync(join(folder, archives[0]), "utf8")
}

/** Runs the command line of reqcoon with its archive in the given folder. */
function runCli(folder: string, args: readonly string[], input?: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      env: { ...process.env, CMON_LOG_DIR: folder },
      stdio: [input === undefined ? "ignore" : "pipe", "ignore", "ignore"],
    })
    if (input !== undefined && child.stdin !== null) {
      child.stdin.end(`${input}\n`)
    }
    child.on("error", reject)
    child.on("close", () => resolve())
  })
}

/** The line of the archive that carries the given event. */
function lineOf(archive: string, event: string): string {
  const line = archive.split("\n").find((candidate) => candidate.includes(event))
  assert.ok(line !== undefined, `the archive has no line with ${event}:\n${archive}`)
  return line
}

/** A store whose health breaks: the call of the service fails in a way it did not expect. */
class BrokenStore extends MemoryRecordsStore {
  async health(): Promise<RecordsHealth> {
    throw new Error("the store of the test is broken")
  }
}

test("the refusal of the command line is one line with its event in the archive", async () => {
  const archive = await archiveOfRun(["bogus"])
  const refusal = lineOf(archive, "event=reqcoon.cli.refused")
  assert.match(refusal, /REFUSED: the command line of reqcoon did not run "bogus"/)
  assert.match(refusal, /unknown command: bogus/)
  const outcome = lineOf(archive, "event=reqcoon.command.refused")
  assert.match(outcome, /command=bogus/)
  assert.match(outcome, /exit_code=2/)
  assert.doesNotMatch(outcome, /=missing/)
  const end = lineOf(archive, "event=reqcoon.run.finished")
  assert.match(end, /exit_code=2/)
  assert.doesNotMatch(end, /exit_code=missing/)
})

test("the archive of a run that worked tells the start, the command and the end", async () => {
  const archive = await archiveOfRun(["--help"])
  assert.match(archive, /event=reqcoon\.run\.started/)
  assert.match(archive, /event=reqcoon\.command\.done/)
  assert.match(archive, /event=reqcoon\.run\.finished/)
  assert.match(archive, /exit_code=0/)
})

test("the archive of a refused command names the refusal and its exit code", async () => {
  const archive = await archiveOfRun(["a-command-that-does-not-exist"])
  assert.match(archive, /event=reqcoon\.command\.refused/)
  assert.match(archive, /exit_code=2/)
})

test("the bridge writes one line for every call it serves", async () => {
  const archive = await archiveOfRun(
    ["mcp", "--readonly"],
    '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}',
  )
  assert.match(archive, /event=reqcoon\.call\.answered/)
  assert.match(archive, /method=initialize/)
})

test("the bridge logs known protocol probes at INFO and unknown methods or tools at ERROR", async () => {
  const archive = await archiveOfRun(
    ["mcp", "--readonly"],
    [
      '{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{}}',
      '{"jsonrpc":"2.0","id":2,"method":"tools/cal","params":{}}',
      '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"unknown_tool"}}',
    ].join("\n"),
  )
  const unsupported = lineOf(archive, "event=reqcoon.call.unsupported")
  assert.match(unsupported, /\| INFO\s+\|/)
  assert.match(unsupported, /method=server\/discover/)
  assert.doesNotMatch(unsupported, /\| ERROR\s+\|/)

  const refusedLines = archive.split("\n").filter((line) => line.includes("event=reqcoon.call.refused"))
  assert.equal(refusedLines.length, 2, `expected 2 refused lines (unknown method + unknown tool):\n${archive}`)
  assert.ok(refusedLines.some((line) => line.includes("| ERROR") && line.includes("method=tools/cal")))
  assert.ok(
    refusedLines.some(
      (line) => line.includes("| ERROR") && line.includes("method=tools/call") && line.includes("tool=unknown_tool"),
    ),
  )
})

test("the service of the records writes one line for every call it serves", async () => {
  const folder = mkdtempSync(join(tmpdir(), "reqcoon-archive-"))
  try {
    setLogger(createReqcoonLogger("reqcoon-records", { logDir: folder, console: false }))
    const service = new RecordsService({ store: new MemoryRecordsStore() })
    const server = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
    })
    try {
      const health = await fetch(`${server.url}/health`)
      assert.equal(health.status, 200)
      const refused = await fetch(`${server.url}/records/system-version`)
      assert.equal(refused.status, 401)
    } finally {
      await server.close()
      closeLogger(0)
    }
    const archive = readArchive(folder)
    assert.match(archive, /event=reqcoon_records\.request\.answered/)
    assert.match(archive, /event=reqcoon_records\.request\.refused/)
    assert.match(archive, /status=401/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("the Cockpit writes one line for every request it serves", async () => {
  const folder = mkdtempSync(join(tmpdir(), "reqcoon-archive-"))
  const workspace = mkdtempSync(join(tmpdir(), "reqcoon-cockpit-"))
  try {
    setLogger(createReqcoonLogger("reqcoon", { logDir: folder, console: false }))
    const server = await startTestCockpit(workspace)
    try {
      const answered = await fetch(`${server.url}/healthz`)
      assert.equal(answered.status, 200)
      const refused = await fetch(`${server.url}/there-is-nothing`)
      assert.equal(refused.status, 404)
    } finally {
      await server.close()
      closeLogger(0)
    }
    const archive = readArchive(folder)
    const answeredLine = lineOf(archive, "event=reqcoon.request.answered")
    assert.match(answeredLine, /method=GET/)
    assert.match(answeredLine, /path=\/healthz/)
    assert.match(answeredLine, /status=200/)
    assert.doesNotMatch(answeredLine, /=missing/)
    const refusedLine = lineOf(archive, "event=reqcoon.request.refused")
    assert.match(refusedLine, /method=GET/)
    assert.match(refusedLine, /path=\/there-is-nothing/)
    assert.match(refusedLine, /status=404/)
    assert.doesNotMatch(refusedLine, /=missing/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the line of a call that broke carries the cause of the failure", async () => {
  const folder = mkdtempSync(join(tmpdir(), "reqcoon-archive-"))
  try {
    setLogger(createReqcoonLogger("reqcoon-records", { logDir: folder, console: false }))
    const service = new RecordsService({ store: new BrokenStore() })
    const server = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
    })
    try {
      const broken = await fetch(`${server.url}/health/store`, {
        headers: { authorization: `Bearer ${SAMPLE_ACCESS.developer.token}` },
      })
      assert.equal(broken.status, 500)
    } finally {
      await server.close()
      closeLogger(0)
    }
    const archive = readArchive(folder)
    const failedLine = lineOf(archive, "event=reqcoon_records.request.failed")
    assert.match(failedLine, /status=500/)
    assert.match(failedLine, /err\.message="the store of the test is broken"/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
