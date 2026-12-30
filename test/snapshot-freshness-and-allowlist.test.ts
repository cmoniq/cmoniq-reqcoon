import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import test, { beforeEach } from "node:test"
import { useTestCache } from "./cache-env.js"
import { reqcoonProjectSummary } from "../src/bridge/readonly-bridge.js"
import { systemVersionFor } from "../src/core/system-version.js"
import {
  expectedRecordId,
  mergeRecords,
  RECORDS_SCHEMA_VERSION,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import { readRecordsAs, writeRecordsRecord } from "../src/records/records-connection.js"
import { readLandingRecordsRules, storeLandingSnapshots } from "../src/records/landing-records.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import { emptyWorkspace, runCli } from "./bridge-fixture.js"

/** Proves chronological latestVersion, multi-project landing snapshots, cross-repo snapshots, and MCP allowlist separation. */

beforeEach(() => {
  useTestCache()
})

const SRQ_TABLE = (id: string, text: string) =>
  `| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| ${id} | ${text} | Test. | UC-001 | verified |\n`

function git(cwd: string, args: readonly string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync("git", ["-c", "core.hooksPath=", ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
  })
}

function initRepo(dir: string): void {
  mkdirSync(dir, { recursive: true })
  git(dir, ["init", "-q", "-b", "main"])
  git(dir, ["config", "user.name", "Test User"])
  git(dir, ["config", "user.email", "test@example.invalid"])
}

function commitAll(dir: string, message: string, isoDate: string): string {
  git(dir, ["add", "-A"])
  git(dir, ["commit", "-q", "-m", message], { GIT_AUTHOR_DATE: isoDate, GIT_COMMITTER_DATE: isoDate })
  return git(dir, ["rev-parse", "HEAD"]).trim()
}

function makeVersion(system: string, commitHex: string, committedAt?: string): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    commits: [{ repository: "the project", commit: commitHex }],
    snapshot: { nodes: [{ id: "SRQ-TST-001", kind: "requirement", hash: "h1", text: "Test req." }] },
    ...(committedAt ? { committedAt } : {}),
  }
  return { ...base, id: expectedRecordId(base) }
}

function recordsWithVersions(versions: readonly RecordsSystemVersionRecord[]): WorkspaceRecords {
  return {
    available: true,
    systemVersions: [...versions].sort((a, b) => a.id.localeCompare(b.id)),
    alignmentReviews: [],
    requirementReviews: [],
    auditReports: [],
    testReports: [],
    releaseNotes: [],
    proposals: [],
    proposalDecisions: [],
  }
}

test("latestVersion selects chronologically by committedAt even when an older commit has a higher SHA-256 id", () => {
  let older = makeVersion("my-workspace", "1".repeat(40), "2026-12-20T12:00:00.000Z")
  let newer = makeVersion("my-workspace", "2".repeat(40), "2026-12-21T20:00:00.000Z")
  for (let i = 0; i < 64 && older.id <= newer.id; i += 1) {
    const a = i.toString(16).padStart(40, "a")
    const b = (i + 100).toString(16).padStart(40, "b")
    const candA = makeVersion("my-workspace", a, "2026-12-20T12:00:00.000Z")
    const candB = makeVersion("my-workspace", b, "2026-12-21T20:00:00.000Z")
    if (candA.id > candB.id) {
      older = candA
      newer = candB
    } else if (candB.id > candA.id) {
      older = makeVersion("my-workspace", b, "2026-12-20T12:00:00.000Z")
      newer = makeVersion("my-workspace", a, "2026-12-21T20:00:00.000Z")
    }
  }
  assert.ok(older.id > newer.id)
  const ws = emptyWorkspace()
  try {
    const records = recordsWithVersions([newer, older])
    const project = reqcoonProjectSummary({ workspaceRoot: ws, records, allowProjects: ["my-workspace"] }, "my-workspace").projects[0]!
    assert.equal(project.state.systemVersion?.id, newer.id)
    assert.equal(project.state.systemVersion?.time, "2026-12-21T20:00:00.000Z")
    assert.equal(systemVersionFor(records, "my-workspace")?.id, newer.id)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a version with committedAt beats a legacy version without committedAt even with a higher id", () => {
  let legacy = makeVersion("my-workspace", "a".repeat(40))
  let fresh = makeVersion("my-workspace", "b".repeat(40), "2026-12-21T20:00:00.000Z")
  if (legacy.id <= fresh.id) {
    legacy = makeVersion("my-workspace", "b".repeat(40))
    fresh = makeVersion("my-workspace", "a".repeat(40), "2026-12-21T20:00:00.000Z")
  }
  assert.ok(legacy.id > fresh.id)
  const ws = emptyWorkspace()
  try {
    const summary = reqcoonProjectSummary({ workspaceRoot: ws, records: recordsWithVersions([fresh, legacy]), allowProjects: ["my-workspace"] }, "my-workspace")
    assert.equal(summary.projects[0]?.state.systemVersion?.id, fresh.id)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("mergeRecords allows backfilling committedAt onto an existing legacy system-version without conflict", () => {
  const legacy = makeVersion("my-workspace", "c".repeat(40))
  const withTime = makeVersion("my-workspace", "c".repeat(40), "2026-12-21T20:00:00.000Z")
  assert.equal(legacy.id, withTime.id)
  const merged = mergeRecords(legacy, withTime)
  assert.equal(merged.outcome, "store")
  assert.equal((merged.record as RecordsSystemVersionRecord).committedAt, "2026-12-21T20:00:00.000Z")
  assert.equal(mergeRecords(merged.record, withTime).outcome, "unchanged")
})

test("storeLandingSnapshots snapshots changed and missing monorepo projects while skipping external repos", async (t) => {
  const baseDir = mkdtempSync(join(tmpdir(), "reqcoon-landing-multi-"))
  t.after(() => rmSync(baseDir, { recursive: true, force: true }))
  const mono = join(baseDir, "mono")
  const external = join(baseDir, "external")
  initRepo(mono)
  initRepo(external)

  mkdirSync(join(external, ".specify", "system-requirements"), { recursive: true })
  writeFileSync(join(external, ".specify", "system-requirements", "ext.md"), SRQ_TABLE("SRQ-EXT-001", "Ext."))
  commitAll(external, "init external", "2026-12-20T10:00:00Z")

  mkdirSync(join(mono, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(mono, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(mono, "tools", "alpha", ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(mono, "tools", "beta", ".specify", "system-requirements"), { recursive: true })
  writeFileSync(
    join(mono, ".reqcoon", "records.json"),
    JSON.stringify({ system: "mono", workspace: ".", projects: ["mono", "alpha", "beta", "ext"], automatic_audits: "off", auditor: "auditor.js" }),
  )
  writeFileSync(join(mono, ".reqcoon", "projects", "mono.json"), JSON.stringify({ system: { id: "mono", root: "../.." } }))
  writeFileSync(join(mono, ".reqcoon", "projects", "alpha.json"), JSON.stringify({ system: { id: "alpha", root: "../../tools/alpha" } }))
  writeFileSync(join(mono, ".reqcoon", "projects", "beta.json"), JSON.stringify({ system: { id: "beta", root: "../../tools/beta" } }))
  writeFileSync(
    join(mono, ".reqcoon", "projects", "ext.json"),
    JSON.stringify({ system: { id: "ext", root: relative(join(mono, ".reqcoon", "projects"), external) } }),
  )
  writeFileSync(join(mono, ".specify", "system-requirements", "mono.md"), SRQ_TABLE("SRQ-MON-001", "Mono."))
  writeFileSync(join(mono, "tools", "alpha", ".specify", "system-requirements", "alpha.md"), SRQ_TABLE("SRQ-ALP-001", "Alpha."))
  writeFileSync(join(mono, "tools", "beta", ".specify", "system-requirements", "beta.md"), SRQ_TABLE("SRQ-BET-001", "Beta."))
  const c1 = commitAll(mono, "initial", "2026-12-20T12:00:00Z")

  const beforeUrl = process.env.REQCOON_RECORDS_URL
  delete process.env.REQCOON_RECORDS_URL
  try {
    const rules = readLandingRecordsRules(mono)!
    const first = await storeLandingSnapshots(rules, mono, c1, c1, {})
    assert.deepEqual([...first.projects].sort(), ["alpha", "beta", "mono"])

    writeFileSync(join(mono, "tools", "alpha", "changed.txt"), "hello\n")
    const c2 = commitAll(mono, "change alpha", "2026-12-21T12:00:00Z")
    const second = await storeLandingSnapshots(rules, mono, c1, c2, {})
    assert.deepEqual([...second.projects].sort(), ["alpha", "mono"])

    const stored = await readRecordsAs("cli", { workspaceRoot: mono })
    const betaVersions = stored.systemVersions.filter((v) => v.system === "beta")
    const alphaVersions = stored.systemVersions.filter((v) => v.system === "alpha")
    assert.equal(betaVersions.length, 1)
    assert.equal(betaVersions[0]?.commits[0]?.commit, c1)
    assert.equal(alphaVersions.length, 2)
    assert.ok(alphaVersions.some((v) => v.commits[0]?.commit === c2 && v.committedAt === "2026-12-21T12:00:00.000Z"))

    // A new same-repo project discovered in .reqcoon/projects/ is snapshotted even if omitted from .reqcoon/records.json.
    mkdirSync(join(mono, "tools", "gamma", ".specify", "system-requirements"), { recursive: true })
    writeFileSync(join(mono, ".reqcoon", "projects", "gamma.json"), JSON.stringify({ system: { id: "gamma", root: "../../tools/gamma" } }))
    writeFileSync(join(mono, "tools", "gamma", ".specify", "system-requirements", "gamma.md"), SRQ_TABLE("SRQ-GAM-001", "Gamma."))
    const c3 = commitAll(mono, "add gamma without updating records.json", "2026-12-22T12:00:00Z")
    const third = await storeLandingSnapshots(rules, mono, c2, c3, {})
    assert.deepEqual([...third.projects].sort(), ["gamma", "mono"])
    const storedAfterGamma = await readRecordsAs("cli", { workspaceRoot: mono })
    const gammaVersions = storedAfterGamma.systemVersions.filter((v) => v.system === "gamma")
    assert.equal(gammaVersions.length, 1)
    assert.equal(gammaVersions[0]?.commits[0]?.commit, c3)
  } finally {
    if (beforeUrl !== undefined) process.env.REQCOON_RECORDS_URL = beforeUrl
  }
})

test("cross-repo central manifest (including symlinked repo) snapshots cleanly into local records.db", async (t) => {
  const baseDir = mkdtempSync(join(tmpdir(), "reqcoon-cross-repo-"))
  t.after(() => rmSync(baseDir, { recursive: true, force: true }))
  const wsRepo = join(baseDir, "workspace")
  const boardRepo = join(baseDir, "board-repo")
  initRepo(wsRepo)
  initRepo(boardRepo)

  mkdirSync(join(boardRepo, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(boardRepo, "tools"), { recursive: true })
  writeFileSync(join(boardRepo, ".specify", "system-requirements", "ops.md"), SRQ_TABLE("SRQ-BRD-001", "Board runs."))
  writeFileSync(join(boardRepo, "tools", "check.sh"), "#!/bin/sh\nexit 0\n")
  const boardSha = commitAll(boardRepo, "board init", "2026-12-21T10:00:00Z")

  mkdirSync(join(wsRepo, ".reqcoon", "projects"), { recursive: true })
  writeFileSync(
    join(wsRepo, ".reqcoon", "projects", "board.json"),
    JSON.stringify({
      system: { id: "board", root: relative(join(wsRepo, ".reqcoon", "projects"), boardRepo) },
      links: [{ srq: "SRQ-BRD-001", impl: ["tools/check.sh"] }],
    }),
  )
  const wsSha1 = commitAll(wsRepo, "register board", "2026-12-21T11:00:00Z")

  const direct = buildSystemVersionSnapshot({
    system: "board",
    repositories: [{ name: "the project", path: boardRepo, commit: boardSha }],
    manifestRepository: { name: "workspace", path: wsRepo, commit: wsSha1 },
    manifestPath: ".reqcoon/projects/board.json",
    projectRootInRepo: ".",
  })
  assert.equal(direct.committedAt, "2026-12-21T10:00:00.000Z")
  assert.equal(direct.commits.length, 2)
  assert.ok(direct.snapshot?.nodes.some((n) => n.id === "SRQ-BRD-001" && n.kind === "requirement"))
  assert.ok(direct.snapshot?.nodes.some((n) => n.id === "tools/check.sh" && n.kind === "implementation"))

  const cliBin = join(process.cwd(), "dist/src/records/records-cli.js")
  const env = { ...process.env }
  delete env.REQCOON_RECORDS_URL
  const run1 = spawnSync(process.execPath, [cliBin, "snapshot", "--system", "board", "--workspace", wsRepo], { encoding: "utf8", env })
  assert.equal(run1.status, 0, run1.stderr)

  symlinkSync(boardRepo, join(wsRepo, "linked-board"))
  writeFileSync(
    join(wsRepo, ".reqcoon", "projects", "board.json"),
    JSON.stringify({ system: { id: "board", name: "Board v2", root: "../../linked-board" }, links: [{ srq: "SRQ-BRD-001", impl: ["tools/check.sh"] }] }),
  )
  commitAll(wsRepo, "update board via symlink", "2026-12-21T12:00:00Z")
  const run2 = spawnSync(process.execPath, [cliBin, "snapshot", "--system", "board", "--workspace", wsRepo], { encoding: "utf8", env })
  assert.equal(run2.status, 0, run2.stderr)

  const records = await readRecordsAs("cli", { workspaceRoot: wsRepo })
  assert.equal(records.systemVersions.filter((v) => v.system === "board").length, 2)
})

test("MCP --client agents reads workspace.json allowlist while --client reader stays strictly narrow", async (t) => {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-mcp-allowlist-"))
  t.after(() => rmSync(ws, { recursive: true, force: true }))
  mkdirSync(join(ws, ".reqcoon"), { recursive: true })
  writeFileSync(join(ws, ".reqcoon", "workspace.json"), JSON.stringify({ workspace: { projects: ["maple", "my-workspace", "wotter"] } }))
  await writeRecordsRecord("recorder", makeVersion("wotter", "d".repeat(40), "2026-12-21T15:00:00.000Z"), { workspaceRoot: ws })

  const payload =
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) + "\n" +
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } } }) + "\n"

  const agentsRun = await runCli(["mcp", "--readonly", "--root", ws], payload)
  assert.equal(agentsRun.code, 0, agentsRun.stderr)
  const agentsResp = JSON.parse(agentsRun.stdout.trim().split("\n")[1]!) as { result: { isError?: boolean; content: [{ text: string }] } }
  assert.notEqual(agentsResp.result.isError, true, agentsResp.result.content[0].text)
  const agentsBody = JSON.parse(agentsResp.result.content[0].text) as { allowlist: string[]; projects: Array<{ id: string; requirements: number }> }
  assert.ok(agentsBody.allowlist.includes("wotter"))
  assert.equal(agentsBody.projects[0]?.requirements, 1)

  const readerRun = await runCli(["mcp", "--readonly", "--client", "reader", "--root", ws], payload)
  assert.equal(readerRun.code, 0, readerRun.stderr)
  const readerResp = JSON.parse(readerRun.stdout.trim().split("\n")[1]!) as { result: { isError?: boolean; content: [{ text: string }] } }
  assert.equal(readerResp.result.isError, true)
  assert.match(readerResp.result.content[0].text, /PROJECT_NOT_ALLOWED/)

  const prevEnv = process.env.REQCOON_BRIDGE_ALLOW_PROJECTS
  process.env.REQCOON_BRIDGE_ALLOW_PROJECTS = "maple"
  try {
    const envRun = await runCli(["mcp", "--readonly", "--root", ws], payload)
    assert.equal(envRun.code, 0, envRun.stderr)
    const envResp = JSON.parse(envRun.stdout.trim().split("\n")[1]!) as { result: { isError?: boolean; content: [{ text: string }] } }
    assert.equal(envResp.result.isError, true)
    assert.match(envResp.result.content[0].text, /PROJECT_NOT_ALLOWED/)
  } finally {
    if (prevEnv === undefined) delete process.env.REQCOON_BRIDGE_ALLOW_PROJECTS
    else process.env.REQCOON_BRIDGE_ALLOW_PROJECTS = prevEnv
  }

  const bridgeRun = await runCli(["bridge", "summary", "--root", ws, "--project", "wotter"])
  assert.equal(bridgeRun.code, 0, bridgeRun.stderr)
  const bridgeBody = JSON.parse(bridgeRun.stdout) as { projects: Array<{ id: string; requirements: number }> }
  assert.equal(bridgeBody.projects[0]?.requirements, 1)
})
