import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createWriteStream } from "node:fs"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { runCli, type CliResult } from "./cli-helpers.js"

/**
 * The CLI is what the developer types. These tests drive the real binary in a real pipe:
 * a report of a real workspace is bigger than one pipe buffer, and a truncated
 * report is a report nobody can trust.
 * Proves TST-REQ-009, TST-REQ-011, TST-REQ-020, TST-REQ-057 — the system requirements whose proof this suite carries.
 */

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js")
const SRQ_COUNT = 120

export type { CliResult }

/** A workspace with enough requirements to make the report bigger than one pipe buffer. */
function setupWorkspace(): string {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-cli-"))
  const project = join(ws, "alpha-repo")
  mkdirSync(join(ws, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(project, "docs/requirements/epics"), { recursive: true })
  mkdirSync(join(project, "docs/requirements/use-cases"), { recursive: true })
  mkdirSync(join(project, "docs/requirements/system-requirements"), { recursive: true })
  mkdirSync(join(project, "src"), { recursive: true })
  mkdirSync(join(project, "test"), { recursive: true })

  writeFileSync(join(project, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(project, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(project, "docs/requirements/intent.md"), "# PRQ-ALP-001 — Keep the core reliable\n")
  writeFileSync(
    join(project, "docs/requirements/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(project, "docs/requirements/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )

  const rows = ["| ID | Requirement | Verification | Serves | State |", "|---|---|---|---|---|"]
  for (let i = 1; i <= SRQ_COUNT; i++) {
    const id = `SRQ-ALP-${String(i).padStart(3, "0")}`
    rows.push(
      `| ${id} | Requirement number ${i} says that the core of the system keeps a promise that is long enough to make the report of the whole workspace bigger than a single pipe buffer can hold without truncation. | Test — test/a.test.ts | UC-ALP-001 | verified |`,
    )
  }
  writeFileSync(join(project, "docs/requirements/system-requirements/core.md"), `${rows.join("\n")}\n`)

  writeConfig(join(ws, ".reqcoon/projects/alpha.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal",
      root: "../../alpha-repo"
    },
    paths: {
      base: "docs/requirements"
    },
    coverage: {
      tracked_impl: ["src"]
    },
    tests: {
      command: "node -e \"process.exit(0)\""
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"]
      }
    ]
  })
  writeConfig(join(ws, ".reqcoon/workspace.json"), {
    workspace: {
      projects: ["alpha"]
    }
  })
  return ws
}

test("reqcoon report --json writes the whole report through a pipe", async () => {
  const ws = setupWorkspace()
  const outPath = join(ws, "report.json")
  try {
    const stream = createWriteStream(outPath)
    const finished = new Promise<void>((resolve, reject) => {
      stream.on("finish", () => resolve())
      stream.on("error", reject)
    })

    const child = spawn(process.execPath, [CLI, "report", "--json", "--root", ws], {
      stdio: ["ignore", "pipe", "pipe"],
    })
    child.stdout.pipe(stream)
    let stderr = ""
    child.stderr.on("data", (c: Buffer) => {
      stderr += c.toString("utf8")
    })
    const code = await new Promise<number>((resolve, reject) => {
      child.on("error", reject)
      child.on("close", (c) => resolve(c ?? -1))
    })
    await finished

    assert.equal(code, 0, stderr)
    const bytes = statSync(outPath).size
    assert.ok(bytes > 64 * 1024, `the report must be larger than 64 KB (it is ${bytes} bytes)`)

    const parsed = JSON.parse(readFileSync(outPath, "utf8")) as {
      systems: Array<{ id: string; srqs: Array<{ id: string }> }>
    }
    assert.equal(parsed.systems.length, 1)
    assert.equal(parsed.systems[0]!.srqs.length, SRQ_COUNT)
    assert.equal(parsed.systems[0]!.srqs[SRQ_COUNT - 1]!.id, `SRQ-ALP-${String(SRQ_COUNT).padStart(3, "0")}`)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reqcoon attest and reqcoon review are refused and name the place of the reviews now", async () => {
  const ws = setupWorkspace()
  try {
    for (const command of ["attest", "review"]) {
      const result = await runCli([command, "--root", ws, "--system", "alpha"])
      assert.notEqual(result.code, 0, `reqcoon ${command} must be refused`)
      assert.match(result.stderr, /service of the records/)
      assert.match(result.stderr, /Cockpit/)
    }

    // The old files stay empty: nothing writes a review into a file any more.
    assert.equal(existsSync(join(ws, ".reqcoon/reviews/alpha.json")), false)
    assert.equal(existsSync(join(ws, ".reqcoon/attestations/alpha.json")), false)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reqcoon cockpit writes a static Topology Cockpit", async () => {
  const ws = setupWorkspace()
  try {
    const outPath = join(ws, "out/cockpit.html")
    const result = await runCli(["cockpit", "--root", ws, "--out", outPath])
    assert.equal(result.code, 0, result.stderr)
    assert.ok(existsSync(outPath), "the cockpit must be written")
    const html = readFileSync(outPath, "utf8")
    assert.match(html, /Reqcoon/)
    assert.match(html, /SRQ-ALP-001/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reqcoon test runs the configured command and records the result", async () => {
  const ws = setupWorkspace()
  try {
    const result = await runCli(["test", "--root", ws])
    assert.equal(result.code, 0, result.stderr)
    assert.match(result.stdout, /alpha/)

    const resultPath = join(ws, ".reqcoon/test-results/alpha.json")
    assert.ok(existsSync(resultPath), "the test result must be recorded")
    const recorded = JSON.parse(readFileSync(resultPath, "utf8")) as { status: string; system: string }
    assert.equal(recorded.status, "passed")
    assert.equal(recorded.system, "alpha")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reqcoon test reports a failing suite and never calls it a pass", async () => {
  const ws = setupWorkspace()
  try {
    const manifestPath = join(ws, ".reqcoon/projects/alpha.json")
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      tests: { command: string }
    }
    manifest.tests.command = 'node -e "process.exit(3)"'
    writeConfig(manifestPath, manifest)

    const result = await runCli(["test", "--root", ws])
    assert.equal(result.code, 1, "a failing suite must not report success")
    assert.match(result.stdout, /failed/)

    const recorded = JSON.parse(readFileSync(join(ws, ".reqcoon/test-results/alpha.json"), "utf8")) as {
      status: string
      exitCode: number
    }
    assert.equal(recorded.status, "failed")
    assert.equal(recorded.exitCode, 3)

    // The report follows the recorded result: the requirement can no longer be aligned.
    const report = JSON.parse(
      await runCli(["report", "--json", "--root", ws]).then((r) => r.stdout),
    ) as {
      systems: Array<{
        testStatus: string
        srqs: Array<{ id: string; alignmentState: string; testStatus: string }>
      }>
    }
    assert.equal(report.systems[0]!.testStatus, "failed")
    const srq = report.systems[0]!.srqs.find((s) => s.id === "SRQ-ALP-001")!
    assert.equal(srq.testStatus, "failed")
    assert.equal(srq.alignmentState, "drifted")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reqcoon test --project runs one project and refuses an unknown one", async () => {
  const ws = setupWorkspace()
  try {
    const one = await runCli(["test", "--root", ws, "--project", "alpha"])
    assert.equal(one.code, 0, one.stderr)

    const unknown = await runCli(["test", "--root", ws, "--project", "nope"])
    assert.equal(unknown.code, 1)
    assert.match(unknown.stderr, /nope/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reqcoon help names the commands and states that it blocks no commit", async () => {
  const result = await runCli(["help"])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /reqcoon test/)
  assert.match(result.stdout, /never block|no git hook/)
})

test("reqcoon review records the verdict of a human in the service of the records", async () => {
  const ws = setupWorkspace()
  try {
    // The command line writes no review: the review goes into the service, and the
    // Cockpit is the place where a human writes one.
    const result = await runCli([
      "review",
      "--root",
      ws,
      "--system",
      "alpha",
      "--status",
      "fulfilled",
      "--srq",
      "SRQ-ALP-001",
    ])
    assert.notEqual(result.code, 0)
    assert.match(result.stderr, /Cockpit/)
    assert.equal(existsSync(join(ws, ".reqcoon/reviews/alpha.json")), false)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the decision of the developer is written in the Cockpit, never on the command line", async () => {
  const ws = setupWorkspace()
  try {
    // The evidence against a fulfilment — a failing test, a missing file — is shown next
    // to the review in the Cockpit, and it never refuses the decision. The command line
    // writes no review at all.
    const result = await runCli([
      "review",
      "--root",
      ws,
      "--system",
      "alpha",
      "--status",
      "fulfilled",
      "--srq",
      "SRQ-ALP-001",
    ])
    assert.notEqual(result.code, 0)
    assert.match(result.stderr, /Cockpit/)
    assert.equal(existsSync(join(ws, ".reqcoon/reviews/alpha.json")), false)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
