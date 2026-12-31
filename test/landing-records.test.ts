import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { after, beforeEach, describe } from "node:test"
import { useTestCache } from "./cache-env.js"
import {
  LandingRecordsError,
  readLandingRecordsRules,
  scheduleLandingAudits,
  startLandingAudits,
  storeLandingSnapshot,
  storeLandingSnapshots,
} from "../src/records/landing-records.js"
import type { LandingRecordsRules } from "../src/records/landing-records.js"
import {
  makeRecordsToken,
  recordsAccessRegistry,
  writeRecordsAccessFile,
  RECORDS_ACCESS_DIRECTORY_ENV,
  RECORDS_ACCESS_FILE_ENV,
} from "../src/records/access-config.js"
import type { RecordsAccess } from "../src/records/access.js"
import { readRecordsAs } from "../src/records/records-connection.js"
import { runCli } from "./bridge-fixture.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { RecordsService } from "../src/records/service.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import { MemoryRecordsStore } from "./records-memory-store.js"

/**
 * Proves the rules of the records of a landing (SRQ-HRN-111).
 *
 * The rules live in the repository that is landed, so every repository names its own
 * system, its own projects and its own auditor.
 *
 * The cases of the bash helper that the step replaced (the snapshot of exactly the landed
 * commit, the audits of the changed nodes, the audits that are off by default and the
 * failures that are warnings) live here.
 */

beforeEach(() => {
  useTestCache()
})

const tempDirs: string[] = []
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

/** A repository of its own, with the rules of the records of a landing. */
function makeRepo(rules: unknown): string {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-landing-records-"))
  tempDirs.push(root)
  mkdirSync(join(root, ".reqcoon"), { recursive: true })
  if (rules !== undefined) {
    writeFileSync(join(root, ".reqcoon", "records.json"), JSON.stringify(rules, null, 2))
  }
  return root
}

/** A repository with a commit, a manifest of a system and the rules of the records. */
function makeLandedRepo(system: string, rules: Record<string, unknown>): { root: string; commit: string } {
  const root = makeRepo(rules)
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  writeFileSync(
    join(root, ".reqcoon", "projects", `${system}.json`),
    JSON.stringify({ system: { id: system, root: "." } }, null, 2),
  )
  mkdirSync(join(root, ".specify", "system-requirements"), { recursive: true })
  writeFileSync(
    join(root, ".specify", "system-requirements", "harness.md"),
    "| SRQ-HRN-001 | The system keeps its promise. | UC-HRN-001 | verified |\n",
  )
  // The hooks of the machine are not run in the fixture: the gate of the commits belongs
  // to the repository of the machine, not to a repository of a test.
  const git = (args: string[]): string =>
    execFileSync("git", ["-c", "core.hooksPath=", ...args], { cwd: root, encoding: "utf8" })
  git(["init", "-q", "-b", "main"])
  git(["config", "user.name", "Fixture Author"])
  git(["config", "user.email", "fixture@example.invalid"])
  git(["add", "-A"])
  git(["commit", "-q", "-m", "the first commit"])
  const commit = git(["rev-parse", "HEAD"]).trim()
  return { root, commit }
}

/** The rules of a repository that asks for the audits. */
function rulesOf(root: string, system: string, auditor: string, projects: string[]): LandingRecordsRules {
  const rules = readLandingRecordsRules(root)
  assert.ok(rules, "the rules of the records are read")
  return { ...rules, system, auditor, projects, automaticAudits: true }
}

/** A stand-in for the auditor of the rules: it writes what it was called with. */
function makeAuditor(root: string, log: string): void {
  writeFileSync(
    join(root, "auditor.mjs"),
    [
      "import { appendFileSync } from 'node:fs'",
      `appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n')`,
      "",
    ].join("\n"),
  )
}

/**
 * Wait for the file of the stand-in for the auditor, and read what it was called with.
 *
 * The audits start in the background, so the file grows while it is read: the wait ends
 * when the file holds the expected number of calls, and the order of the calls is the
 * order in which the children wrote them — not the order of the projects.
 */
async function waitForAudits(log: string, expectedCalls: number): Promise<string[][]> {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    if (existsSync(log)) {
      const text = readFileSync(log, "utf8").trim()
      if (text !== "") {
        const calls = text.split("\n").map((line) => JSON.parse(line) as string[])
        if (calls.length >= expectedCalls) return calls
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
  throw new Error("the auditor did not run")
}

test("a repository without the rules makes no records of its landings (WF-REQ-10)", () => {
  assert.equal(readLandingRecordsRules(makeRepo(undefined)), undefined)
})

test("the command line knows the command of the records of a landing", async () => {
  const root = makeRepo(undefined)
  const result = await runCli(["landing-records", "--root", root, "--base", "the-base", "--commit", "the-commit"])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /makes no records of its landings/)
  assert.doesNotMatch(result.stderr, /unknown command/)
})

test("the rules name the system, the workspace, the projects and the auditor", () => {
  const repo = makeRepo({
    system: "my-workspace",
    workspace: ".",
    projects: ["my-workspace", "reqcoon"],
    automatic_audits: "on",
    auditor: "08_devOps_projects/reqoncile/dist/src/cli.js",
  })
  const rules = readLandingRecordsRules(repo)
  assert.ok(rules)
  assert.equal(rules.system, "my-workspace")
  assert.equal(rules.workspace, ".")
  assert.deepEqual([...rules.projects], ["my-workspace", "reqcoon"])
  assert.equal(rules.automaticAudits, true)
  assert.equal(rules.auditor, "08_devOps_projects/reqoncile/dist/src/cli.js")
})

test("the audits are off unless the rules say on", () => {
  const repo = makeRepo({
    system: "my-workspace",
    workspace: ".",
    projects: [],
    automatic_audits: "off",
    auditor: "auditor.js",
  })
  assert.equal(readLandingRecordsRules(repo)?.automaticAudits, false)
})

test("rules without a system are a refusal that names the file", () => {
  const repo = makeRepo({ workspace: ".", projects: [], auditor: "auditor.js" })
  assert.throws(() => readLandingRecordsRules(repo), (err: unknown) => {
    assert.ok(err instanceof LandingRecordsError)
    assert.match(err.message, /\.reqcoon\/records\.json/)
    assert.match(err.message, /system/)
    return true
  })
})

test("rules with projects that are no list are a refusal that names the file", () => {
  const repo = makeRepo({ system: "s", workspace: ".", projects: "reqcoon", auditor: "auditor.js" })
  assert.throws(() => readLandingRecordsRules(repo), /needs "projects"/)
})

describe("the records of a landing (SRQ-HRN-111)", () => {
  test("SRQ-REQ-080 keeps a snapshot in the workspace when no service is configured", async t => {
    const { root, commit } = makeLandedRepo("my-workspace", {
      system: "my-workspace", workspace: ".", projects: [], automatic_audits: "off", auditor: "auditor.mjs",
    })
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const before = process.env.REQCOON_RECORDS_URL
    delete process.env.REQCOON_RECORDS_URL
    try {
      const rules = readLandingRecordsRules(root)
      assert.ok(rules)
      const delivery = await storeLandingSnapshot(rules, root, commit, {})
      assert.equal(delivery.outcome, "stored")
      const records = await readRecordsAs("cli", { workspaceRoot: root })
      assert.equal(records.systemVersions.length, 1)
      assert.equal(records.systemVersions[0]?.commits[0]?.commit, commit)
    } finally {
      if (before !== undefined) process.env.REQCOON_RECORDS_URL = before
    }
  })

  test("a landing stores the snapshot of exactly the landed commit", async () => {
    const { root, commit } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: [],
      automatic_audits: "off",
      auditor: "auditor.mjs",
    })
    const access: RecordsAccess = { clientId: "recorder", token: makeRecordsToken() }
    const service = new RecordsService({ store: new MemoryRecordsStore() })
    const records = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([access]),
    })
    const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-records-access-"))
    tempDirs.push(accessDirectory)
    writeRecordsAccessFile(accessDirectory, access)
    const before = process.env[RECORDS_ACCESS_DIRECTORY_ENV]
    process.env[RECORDS_ACCESS_DIRECTORY_ENV] = accessDirectory
    try {
      const rules = readLandingRecordsRules(root)
      assert.ok(rules)
      const delivery = await storeLandingSnapshot(rules, root, commit, { url: records.url })
      assert.equal(delivery.outcome, "stored")
      const record = delivery.record as unknown as { kind: string; system: string; commits: { commit: string }[] }
      assert.equal(record.kind, "system-version")
      assert.equal(record.system, "my-workspace")
      assert.equal(record.commits[0]?.commit, commit)
    } finally {
      if (before === undefined) delete process.env[RECORDS_ACCESS_DIRECTORY_ENV]
      else process.env[RECORDS_ACCESS_DIRECTORY_ENV] = before
      await records.close()
    }
  })

  test("SRQ-HRN-111: the audits run in one serialized workspace-wide pass regardless of project count", async () => {
    const { root } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: ["my-workspace", "reqcoon", "rattorney"],
      automatic_audits: "on",
      auditor: "auditor.mjs",
    })
    const log = join(root, "the-audits.log")
    makeAuditor(root, log)
    const rules = rulesOf(root, "my-workspace", "auditor.mjs", ["my-workspace", "reqcoon", "rattorney"])
    const started = startLandingAudits(rules, root, "the-base", "the-commit")
    assert.equal(started, 1)
    const calls = await waitForAudits(log, 1)
    await new Promise((resolve) => setTimeout(resolve, 80))
    const afterWait = readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line) as string[])
    assert.equal(calls.length, 1)
    assert.equal(afterWait.length, 1)
    assert.deepEqual(calls[0], [
      "plan-audits",
      "--from",
      "the-base",
      "--to",
      "the-commit",
      "--root",
      root,
      "--plan-batch",
    ])
  })

  test("SRQ-HRN-111: overlapping landings coalesce into one serialized follow-up pass", async () => {
    const { root } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: ["my-workspace", "reqcoon"],
      automatic_audits: "on",
      auditor: "auditor-slow.mjs",
    })
    const log = join(root, "coalesce.log")
    writeFileSync(
      join(root, "auditor-slow.mjs"),
      [
        "import { appendFileSync } from 'node:fs'",
        "const args = process.argv.slice(2)",
        "const from = args[args.indexOf('--from') + 1]",
        "const to = args[args.indexOf('--to') + 1]",
        "appendFileSync(process.env.COALESCE_LOG, JSON.stringify({ ev: 'start', from, to }) + '\\n')",
        "setTimeout(() => {",
        "  appendFileSync(process.env.COALESCE_LOG, JSON.stringify({ ev: 'end', from, to }) + '\\n')",
        "}, 100)",
        "",
      ].join("\n"),
    )
    const prevLog = process.env.COALESCE_LOG
    process.env.COALESCE_LOG = log
    try {
      const rules = rulesOf(root, "my-workspace", "auditor-slow.mjs", ["my-workspace", "reqcoon"])
      const first = scheduleLandingAudits(rules, root, "sha-0", "sha-1")
      assert.deepEqual(first, { status: "started", spawned: 1 })
      // Wait until pass 1 has actually started running so pass 2 & 3 queue behind it.
      await waitForAudits(log, 1)
      const second = scheduleLandingAudits(rules, root, "sha-1", "sha-2")
      const third = scheduleLandingAudits(rules, root, "sha-2", "sha-3")
      assert.deepEqual(second, { status: "coalesced", spawned: 0 })
      assert.deepEqual(third, { status: "coalesced", spawned: 0 })

      const events = (await waitForAudits(log, 4)) as unknown as Array<{ ev: string; from: string; to: string }>
      await new Promise((resolve) => setTimeout(resolve, 80))
      const finalEvents = readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { ev: string; from: string; to: string })
      assert.equal(events.length, 4)
      assert.deepEqual(finalEvents, [
        { ev: "start", from: "sha-0", to: "sha-1" },
        { ev: "end", from: "sha-0", to: "sha-1" },
        { ev: "start", from: "sha-1", to: "sha-3" },
        { ev: "end", from: "sha-1", to: "sha-3" },
      ])
    } finally {
      if (prevLog === undefined) delete process.env.COALESCE_LOG
      else process.env.COALESCE_LOG = prevLog
    }
  })

  test("storeLandingSnapshots reads existing snapshots as recorder when only a single-client recorder access file is configured", async (t) => {
    const { root, commit: initialCommit } = makeLandedRepo("my-workspace", {
      system: "my-workspace", workspace: ".", projects: ["my-workspace", "alpha", "beta"],
      automatic_audits: "off", auditor: "auditor.mjs",
    })
    t.after(() => rmSync(root, { recursive: true, force: true }))
    for (const [id, code] of [["alpha", "ALP"], ["beta", "BET"]] as const) {
      mkdirSync(join(root, id, ".specify", "system-requirements"), { recursive: true })
      writeFileSync(join(root, ".reqcoon", "projects", `${id}.json`), JSON.stringify({ system: { id, root: `../../${id}` } }))
      writeFileSync(join(root, id, ".specify", "system-requirements", `${id}.md`), `| SRQ-${code}-001 | ${id} works. | UC-${code}-001 | verified |\n`)
    }
    const git = (args: string[]): string => execFileSync("git", ["-c", "core.hooksPath=", ...args], { cwd: root, encoding: "utf8" }).trim()
    git(["add", "-A"])
    git(["commit", "-q", "-m", "add alpha and beta"])
    const baseCommit = git(["rev-parse", "HEAD"])
    writeFileSync(join(root, "alpha", "changed.txt"), "updated\n")
    git(["add", "-A"])
    git(["commit", "-q", "-m", "change only alpha"])
    const landedCommit = git(["rev-parse", "HEAD"])

    const access: RecordsAccess = { clientId: "recorder", token: makeRecordsToken() }
    const records = await startRecordsHttpService({ service: new RecordsService({ store: new MemoryRecordsStore() }), accesses: recordsAccessRegistry([access]) })
    const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-recorder-only-"))
    t.after(() => rmSync(accessDirectory, { recursive: true, force: true }))
    const recorderFile = writeRecordsAccessFile(accessDirectory, access)
    const prevDir = process.env[RECORDS_ACCESS_DIRECTORY_ENV]
    const prevFile = process.env[RECORDS_ACCESS_FILE_ENV]
    delete process.env[RECORDS_ACCESS_DIRECTORY_ENV]
    process.env[RECORDS_ACCESS_FILE_ENV] = recorderFile
    try {
      const rules = readLandingRecordsRules(root)
      assert.ok(rules)
      const seed = await storeLandingSnapshots(rules, root, initialCommit, baseCommit, { url: records.url })
      assert.deepEqual([...seed.projects], ["my-workspace", "alpha", "beta"])
      const next = await storeLandingSnapshots(rules, root, baseCommit, landedCommit, { url: records.url })
      assert.deepEqual([...next.projects], ["my-workspace", "alpha"])
    } finally {
      if (prevDir === undefined) delete process.env[RECORDS_ACCESS_DIRECTORY_ENV]
      else process.env[RECORDS_ACCESS_DIRECTORY_ENV] = prevDir
      if (prevFile === undefined) delete process.env[RECORDS_ACCESS_FILE_ENV]
      else process.env[RECORDS_ACCESS_FILE_ENV] = prevFile
      await records.close()
    }
  })

  test("re-sending an already stored system version with termsHash does not break a landing", async (t) => {
    const { root, commit } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: [],
      automatic_audits: "off",
      auditor: "auditor.mjs",
    })
    t.after(() => rmSync(root, { recursive: true, force: true }))
    // Point manifest root to repository root so buildSystemVersionSnapshot reads .specify/system-requirements/harness.md.
    writeFileSync(
      join(root, ".reqcoon", "projects", "my-workspace.json"),
      JSON.stringify({ system: { id: "my-workspace", root: "../.." } }, null, 2),
    )
    writeFileSync(
      join(root, ".specify", "system-requirements", "harness.md"),
      [
        "## Terms",
        "",
        "| Term | Meaning |",
        "|---|---|",
        "| **landing** | merging a session branch onto main |",
        "",
        "| ID | Requirement | Verification | Serves | State |",
        "|---|---|---|---|---|",
        "| SRQ-HRN-001 | The system keeps its promise. | Test — test/a.test.ts | UC-HRN-001 | verified |",
        "",
      ].join("\n"),
    )
    const git = (args: string[]): string =>
      execFileSync("git", ["-c", "core.hooksPath=", ...args], { cwd: root, encoding: "utf8" }).trim()
    git(["add", "-A"])
    git(["commit", "-q", "-m", "add terms and srq table"])
    const landedCommit = git(["rev-parse", "HEAD"])
    assert.notEqual(landedCommit, commit)

    // Pre-populate the service with the legacy snapshot (same commit, without termsHash on its nodes).
    const fresh = buildSystemVersionSnapshot({
      system: "my-workspace",
      repositories: [{ name: "the project", path: root, commit: landedCommit }],
      manifestPath: ".reqcoon/projects/my-workspace.json",
    })
    const freshReq = fresh.snapshot?.nodes.find((node) => node.id === "SRQ-HRN-001")
    assert.ok(freshReq && typeof freshReq.termsHash === "string", "fresh snapshot must include termsHash on requirement node")
    const legacy = {
      ...fresh,
      snapshot: {
        nodes: (fresh.snapshot?.nodes ?? []).map(({ termsHash: _drop, ...rest }) => rest),
      },
    }
    const access: RecordsAccess = { clientId: "recorder", token: makeRecordsToken() }
    const service = new RecordsService({ store: new MemoryRecordsStore() })
    await service.putRecord(access, legacy)

    const records = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([access]),
    })
    const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-records-resend-"))
    t.after(() => rmSync(accessDirectory, { recursive: true, force: true }))
    writeRecordsAccessFile(accessDirectory, access)
    const before = process.env[RECORDS_ACCESS_DIRECTORY_ENV]
    process.env[RECORDS_ACCESS_DIRECTORY_ENV] = accessDirectory
    try {
      const rules = readLandingRecordsRules(root)
      assert.ok(rules)
      const delivery = await storeLandingSnapshot(rules, root, landedCommit, { url: records.url })
      assert.equal(delivery.outcome, "unchanged")
      const stored = await service.getRecord(access, legacy.id)
      assert.equal(stored.kind, "system-version")
      if (stored.kind === "system-version") {
        assert.equal(stored.snapshot?.nodes.find((n) => n.id === "SRQ-HRN-001")?.termsHash, undefined)
      }
    } finally {
      if (before === undefined) delete process.env[RECORDS_ACCESS_DIRECTORY_ENV]
      else process.env[RECORDS_ACCESS_DIRECTORY_ENV] = before
      await records.close()
    }
  })

  test("the audits do not run when the rules keep them off", async () => {
    const { root } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: ["my-workspace"],
      automatic_audits: "off",
      auditor: "auditor.mjs",
    })
    const log = join(root, "the-audits.log")
    makeAuditor(root, log)
    const rules = readLandingRecordsRules(root)
    assert.ok(rules)
    assert.equal(startLandingAudits(rules, root, "the-base", "the-commit"), 0)
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.equal(existsSync(log), false)
  })

  test("storeLandingSnapshots queries filtered system-version existence instead of listing the entire store", async (t) => {
    const { root, commit: initialCommit } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: ["my-workspace", "alpha", "beta"],
      automatic_audits: "off",
      auditor: "auditor.mjs",
    })
    t.after(() => rmSync(root, { recursive: true, force: true }))
    for (const [id, code] of [["alpha", "ALP"], ["beta", "BET"]] as const) {
      mkdirSync(join(root, id, ".specify", "system-requirements"), { recursive: true })
      writeFileSync(join(root, ".reqcoon", "projects", `${id}.json`), JSON.stringify({ system: { id, root: `../../${id}` } }))
      writeFileSync(join(root, id, ".specify", "system-requirements", `${id}.md`), `| SRQ-${code}-001 | ${id} works. | UC-${code}-001 | verified |\n`)
    }
    const git = (args: string[]): string => execFileSync("git", ["-c", "core.hooksPath=", ...args], { cwd: root, encoding: "utf8" }).trim()
    git(["add", "-A"])
    git(["commit", "-q", "-m", "add alpha and beta"])
    const baseCommit = git(["rev-parse", "HEAD"])
    writeFileSync(join(root, "alpha", "changed.txt"), "updated\n")
    git(["add", "-A"])
    git(["commit", "-q", "-m", "change only alpha"])
    const landedCommit = git(["rev-parse", "HEAD"])

    const listCalls: Array<{ kind?: string; system?: string; limit?: number }> = []
    const store = new MemoryRecordsStore()
    const baseList = store.list.bind(store)
    store.list = async (query) => {
      listCalls.push({ kind: query.kind, system: query.system, limit: query.limit })
      return baseList(query)
    }

    const access: RecordsAccess = { clientId: "recorder", token: makeRecordsToken() }
    const records = await startRecordsHttpService({
      service: new RecordsService({ store }),
      accesses: recordsAccessRegistry([access]),
    })
    const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-filtered-landing-"))
    t.after(() => rmSync(accessDirectory, { recursive: true, force: true }))
    const recorderFile = writeRecordsAccessFile(accessDirectory, access)
    const prevDir = process.env[RECORDS_ACCESS_DIRECTORY_ENV]
    const prevFile = process.env[RECORDS_ACCESS_FILE_ENV]
    delete process.env[RECORDS_ACCESS_DIRECTORY_ENV]
    process.env[RECORDS_ACCESS_FILE_ENV] = recorderFile
    try {
      const rules = readLandingRecordsRules(root)!
      await storeLandingSnapshots(rules, root, initialCommit, baseCommit, { url: records.url })
      listCalls.length = 0

      const next = await storeLandingSnapshots(rules, root, baseCommit, landedCommit, { url: records.url })
      assert.deepEqual([...next.projects], ["my-workspace", "alpha"])
      assert.deepEqual(listCalls, [{ kind: "system-version", system: "beta", limit: 1 }])
    } finally {
      if (prevDir === undefined) delete process.env[RECORDS_ACCESS_DIRECTORY_ENV]
      else process.env[RECORDS_ACCESS_DIRECTORY_ENV] = prevDir
      if (prevFile === undefined) delete process.env[RECORDS_ACCESS_FILE_ENV]
      else process.env[RECORDS_ACCESS_FILE_ENV] = prevFile
      await records.close()
    }
  })

  test("landing-records --snapshots-only stores snapshots without spawning background audits or test runs", async (t) => {
    const { root, commit } = makeLandedRepo("my-workspace", {
      system: "my-workspace",
      workspace: ".",
      projects: ["my-workspace"],
      automatic_audits: "on",
      record_test_reports: "on",
      auditor: "auditor.mjs",
    })
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const log = join(root, "snapshots-only-audits.log")
    makeAuditor(root, log)
    const beforeUrl = process.env.REQCOON_RECORDS_URL
    delete process.env.REQCOON_RECORDS_URL
    try {
      const result = await runCli([
        "landing-records",
        "--root",
        root,
        "--base",
        commit,
        "--commit",
        commit,
        "--snapshots-only",
      ])
      assert.equal(result.code, 0, result.stderr)
      assert.match(result.stdout, /--snapshots-only/)
      await new Promise((resolve) => setTimeout(resolve, 120))
      assert.equal(existsSync(log), false)
      const stored = await readRecordsAs("cli", { workspaceRoot: root })
      assert.equal(stored.systemVersions.length, 1)
      assert.equal(stored.systemVersions[0]?.commits[0]?.commit, commit)
    } finally {
      if (beforeUrl !== undefined) process.env.REQCOON_RECORDS_URL = beforeUrl
    }
  })
})
