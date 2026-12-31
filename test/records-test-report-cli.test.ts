import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { readLandingRecordsRules } from "../src/records/landing-records.js"
import { openLocalRecords } from "../src/records/local-records.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import { resolveTestVersionId } from "../src/records/records-test-report-cli.js"

/**
 * Proves `reqcoon-records test --status <passed|failed|error>`, cross-repo version ID
 * parity with `buildSystemVersionSnapshot`, local `.reqcoon/records.db` delivery, and
 * explicit `record_test_reports` parsing in `.reqcoon/records.json`.
 */

const RECORDS_CLI = new URL("../src/records/records-cli.js", import.meta.url).pathname

function gitIn(cwd: string, args: string[]): string {
  return execFileSync("git", ["-c", "core.hooksPath=", ...args], {
    cwd,
    encoding: "utf8",
  }).trim()
}

function makeLocalWorkspace(): { root: string; commit: string } {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-test-report-cli-"))
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(root, ".specify", "system-requirements"), { recursive: true })
  writeFileSync(
    join(root, ".reqcoon", "projects", "demo.json"),
    JSON.stringify(
      {
        system: { id: "demo", name: "demo", prefix: "DMO", mode: "internal", root: "../.." },
        tests: { command: "exit 1" },
      },
      null,
      2,
    ),
  )
  writeFileSync(
    join(root, ".specify", "system-requirements", "demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DMO-001 | Demo works. | Test | UC-DMO-001 | verified |\n",
  )
  gitIn(root, ["init", "-q", "-b", "main"])
  gitIn(root, ["config", "user.name", "Test Author"])
  gitIn(root, ["config", "user.email", "test-fixture"])
  gitIn(root, ["add", "-A"])
  gitIn(root, ["commit", "-q", "-m", "initial commit"])
  const commit = gitIn(root, ["rev-parse", "HEAD"])
  return { root, commit }
}

describe("reqcoon-records test --status and landing record_test_reports (WF-REQ-10)", () => {
  it("records a pre-computed test verdict locally without re-running manifest.tests.command", async () => {
    const { root, commit } = makeLocalWorkspace()
    try {
      const env = { ...process.env }
      delete env.REQCOON_RECORDS_URL

      execFileSync(
        process.execPath,
        [RECORDS_CLI, "snapshot", "--system", "demo", "--workspace", root, "--commit", commit],
        { cwd: root, env, encoding: "utf8" },
      )
      const out = execFileSync(
        process.execPath,
        [
          RECORDS_CLI,
          "test",
          "--system",
          "demo",
          "--workspace",
          root,
          "--commit",
          commit,
          "--status",
          "passed",
          "--command",
          "npm --workspace demo test",
        ],
        { cwd: root, env, encoding: "utf8" },
      )
      assert.match(out, /the test report is stored/)

      const local = await openLocalRecords({ workspaceRoot: root, clientId: "developer" })
      try {
        const versions = await local.service.listRecords(local.access, { kind: "system-version" })
        const reports = await local.service.listRecords(local.access, { kind: "test-report" })
        assert.equal(versions.records.length, 1)
        assert.equal(reports.records.length, 1)
        const tr = reports.records[0]!
        assert.equal(tr.kind, "test-report")
        if (tr.kind === "test-report") {
          assert.equal(tr.systemVersionId, versions.records[0]!.id)
          assert.equal(tr.kindOfTest, "unit")
          assert.equal(tr.command, "npm --workspace demo test")
          assert.equal(tr.results[0]?.status, "passed")
        }
      } finally {
        local.close()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("refuses invalid --status loudly with exit code 2", () => {
    const { root, commit } = makeLocalWorkspace()
    try {
      const env = { ...process.env }
      delete env.REQCOON_RECORDS_URL
      assert.throws(
        () =>
          execFileSync(
            process.execPath,
            [
              RECORDS_CLI,
              "test",
              "--system",
              "demo",
              "--workspace",
              root,
              "--commit",
              commit,
              "--status",
              "bogus",
            ],
            { cwd: root, env, stdio: "pipe" },
          ),
        (err: unknown) => {
          const e = err as { status?: number; stderr?: Buffer }
          assert.equal(e.status, 2)
          assert.match(String(e.stderr ?? ""), /invalid --status "bogus"/i)
          return true
        },
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("computes identical cross-repo systemVersionId as buildSystemVersionSnapshot", () => {
    const ws = makeLocalWorkspace()
    const ext = mkdtempSync(join(tmpdir(), "reqcoon-ext-repo-"))
    try {
      mkdirSync(join(ext, ".specify", "system-requirements"), { recursive: true })
      writeFileSync(
        join(ext, ".specify", "system-requirements", "ext.md"),
        "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-EXT-001 | Ext works. | Test | UC-EXT-001 | verified |\n",
      )
      gitIn(ext, ["init", "-q", "-b", "main"])
      gitIn(ext, ["config", "user.name", "Test Author"])
      gitIn(ext, ["config", "user.email", "test-fixture"])
      gitIn(ext, ["add", "-A"])
      gitIn(ext, ["commit", "-q", "-m", "ext init"])

      writeFileSync(
        join(ws.root, ".reqcoon", "projects", "ext.json"),
        JSON.stringify({ system: { id: "ext", name: "ext", prefix: "EXT", root: ext } }, null, 2),
      )
      gitIn(ws.root, ["add", "-A"])
      gitIn(ws.root, ["commit", "-q", "-m", "register ext"])

      const snap = buildSystemVersionSnapshot({
        system: "ext",
        repositories: [{ name: "the project", path: ext }],
        manifestRepository: { name: "workspace", path: ws.root },
        manifestPath: ".reqcoon/projects/ext.json",
        projectRootInRepo: ".",
      })
      const resolved = resolveTestVersionId(
        "ext",
        [{ name: "the project", path: ext }],
        { name: "workspace", path: ws.root },
      )
      assert.equal(resolved, snap.id)
    } finally {
      rmSync(ws.root, { recursive: true, force: true })
      rmSync(ext, { recursive: true, force: true })
    }
  })

  it("parses explicit record_test_reports in .reqcoon/records.json and defaults to false", () => {
    const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-rules-"))
    try {
      mkdirSync(join(dir, ".reqcoon"), { recursive: true })
      writeFileSync(
        join(dir, ".reqcoon", "records.json"),
        JSON.stringify({
          system: "demo",
          workspace: ".",
          projects: ["demo"],
          automatic_audits: "on",
          auditor: "reqoncile.js",
        }),
      )
      assert.equal(readLandingRecordsRules(dir)?.recordTestReports, false)

      writeFileSync(
        join(dir, ".reqcoon", "records.json"),
        JSON.stringify({
          system: "demo",
          workspace: ".",
          projects: ["demo"],
          automatic_audits: "on",
          record_test_reports: "on",
          auditor: "reqoncile.js",
        }),
      )
      assert.equal(readLandingRecordsRules(dir)?.recordTestReports, true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
