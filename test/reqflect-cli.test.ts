import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The pilot of reqflect in the command line of Reqcoon.
 *
 * The command of reqflect runs the command of Reqcoon unchanged and names the
 * requirements that govern it on the error output — the stdout stays the output of the
 * command. The feedback is handed over to the program of reqflect.
 * Proves TST-REQ-009, TST-REQ-041 — the system requirements whose proof this suite
 * carries.
 */

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js")
const FAKE_BIN = join(dirname(fileURLToPath(import.meta.url)), "fixture", "fake-reqflect-bin.js")

const directories: string[] = []

interface CliResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

/** Run the real binary of Reqcoon in a real pipe. */
function runCli(args: string[], options: { cwd?: string; env?: Readonly<Record<string, string>> }): Promise<CliResult> {
  return new Promise<CliResult>((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: options.cwd ?? process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...(options.env ?? {}) },
    })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8")
    })
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8")
    })
    child.on("error", reject)
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }))
  })
}

/** A workspace with one requirement, the way the tests of the command line build one. */
function newWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-reqflect-cli-"))
  directories.push(dir)
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-DEM-001 — Demo\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | Test | UC-DEM-001 | verified |\n",
  )
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-DEM-001",
        impl: ["src/a.ts"]
      }
    ]
  })
  return dir
}

/** A home of its own, so that nothing of the machine leaks into the test. */
function newHome(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-reqflect-home-"))
  directories.push(dir)
  return dir
}

test("TST-REQ-009 the command of reqflect runs the command of Reqcoon unchanged", async () => {
  const workspace = newWorkspace()
  const home = newHome()
  const result = await runCli(["reqflect", "report", "--json", "--root", workspace], { env: { HOME: home } })
  assert.equal(result.code, 0)

  const report = JSON.parse(result.stdout) as { systems: Array<{ id: string }> }
  assert.equal(report.systems[0]?.id, "demo", "the stdout is the report of Reqcoon, and nothing else")
  assert.match(result.stderr, /SRQ-REQ-009/, "the error output names the requirement that governs the command")
  assert.match(result.stderr, /SRQ-REQ-041/)
})

test("TST-REQ-009 the help names the pilot of reqflect", async () => {
  const home = newHome()
  const result = await runCli(["help"], { env: { HOME: home } })
  assert.equal(result.code, 0)
  assert.match(result.stdout, /reqcoon reqflect/)
})

test("TST-REQ-009 the pilot without a command names the way of it", async () => {
  const home = newHome()
  const result = await runCli(["reqflect"], { env: { HOME: home } })
  assert.equal(result.code, 2)
  assert.match(result.stderr, /reqcoon reqflect/)
})

test("TST-REQ-009 the feedback is handed over to the program of reqflect", async () => {
  const workspace = newWorkspace()
  const home = newHome()
  const argsFile = join(workspace, "the-arguments-of-reqflect.json")
  const result = await runCli(
    ["reqflect", "feedback", "SRQ-DEM-001", "--kind", "requirement", "--status", "accepted", "--root", workspace],
    { env: { HOME: home, REQCOON_REQFLECT_BIN: FAKE_BIN, REQFLECT_FAKE_ARGS: argsFile } },
  )
  assert.equal(result.code, 0)
  const recorded = JSON.parse(readFileSync(argsFile, "utf8")) as string[]
  assert.deepEqual(recorded, [
    "feedback",
    "SRQ-DEM-001",
    "--kind",
    "requirement",
    "--status",
    "accepted",
    "--root",
    workspace,
  ])
})

test("TST-REQ-009 a Reqcoon without reqflect says so and stops with a failure", async () => {
  const workspace = newWorkspace()
  const home = newHome()
  const result = await runCli(["reqflect", "feedback", "SRQ-DEM-001", "--kind", "requirement", "--root", workspace], {
    env: { HOME: home, REQCOON_REQFLECT_BIN: join(workspace, "there-is-no-reqflect-here") },
  })
  assert.equal(result.code, 1)
  assert.equal(result.stdout, "", "a Reqcoon without reqflect writes nothing into the output of the command")
  assert.match(result.stderr, /reqflect is not installed/)
})

test.after(() => {
  for (const dir of directories) rmSync(dir, { recursive: true, force: true })
})
