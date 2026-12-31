import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { writeConfig } from "./write-config.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS, sampleSystemVersion, sampleSystemVersionOf } from "./records-samples.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import { RecordsService } from "../src/records/service.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { RecordsClient } from "../src/records/client.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { RecordsConflictError } from "../src/records/errors.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../src/records/model.js"
import type { RecordsSystemVersionRecord } from "../src/records/model.js"
import { openBenchmarkRecords } from "../src/records/benchmark-connection.js"
import { buildVersionView, renderVersionView } from "../src/records/version-view.js"
import { runVersionCommand } from "../src/records/version-cli.js"

/**
 * Tests for real tool versions on `system-version` (SRQ-REQ-089 / TST-REQ-089).
 */

function makeToolRepo(packageVersion = "0.4.0"): { readonly path: string; readonly commit: string } {
  const path = mkdtempSync(join(tmpdir(), "reqcoon-tool-version-"))
  const git = (args: string[]): string =>
    execFileSync("git", ["-C", path, "-c", "user.name=test", "-c", "user.email=test-fixture", ...args], {
      encoding: "utf8",
    })
  mkdirSync(join(path, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(path, "tools/demo/.specify/system-requirements"), { recursive: true })
  mkdirSync(join(path, "tools/demo/src"), { recursive: true })
  writeConfig(join(path, ".reqcoon/projects/demo.json"), {
    system: { id: "demo", name: "Demo", prefix: "DEM", root: "../../tools/demo", tracked_impl: ["src"] },
    links: [{ srq: "SRQ-DEM-001", impl: ["src/index.ts"] }],
  })
  writeFileSync(
    join(path, "tools/demo/package.json"),
    JSON.stringify({ name: "@cmoniq/cmoniq-demo", version: packageVersion }, null, 2),
  )
  writeFileSync(
    join(path, "tools/demo/.specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | Test | UC-DEM-001 | verified |\n",
  )
  writeFileSync(join(path, "tools/demo/src/index.ts"), "export const ok = true\n")
  git(["init", "-q"])
  mkdirSync(join(path, ".no-hooks"), { recursive: true })
  git(["config", "core.hooksPath", join(path, ".no-hooks")])
  git(["add", "-A"])
  git(["commit", "-q", "-m", "initial release"])
  const commit = git(["rev-parse", "HEAD"]).trim()
  return { path, commit }
}

test("buildSystemVersionSnapshot captures committed packageName and packageVersion without changing identity (WF-REQ-10)", () => {
  const repo = makeToolRepo("0.4.0")
  try {
    const first = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "the project", path: repo.path }],
      manifestPath: ".reqcoon/projects/demo.json",
    })
    assert.equal(first.packageName, "@cmoniq/cmoniq-demo")
    assert.equal(first.packageVersion, "0.4.0")

    // Identity stays strictly commit-based (matches record without package metadata).
    const plainId = expectedRecordId({
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "system-version",
      system: "demo",
      commits: [{ repository: "the project", commit: repo.commit }],
    })
    assert.equal(first.id, plainId)

    // Uncommitted edits to package.json must never leak into the snapshot.
    writeFileSync(
      join(repo.path, "tools/demo/package.json"),
      JSON.stringify({ name: "@cmoniq/cmoniq-demo", version: "9.9.9" }, null, 2),
    )
    const second = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "the project", path: repo.path }],
      manifestPath: ".reqcoon/projects/demo.json",
    })
    assert.equal(second.packageVersion, "0.4.0")
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("service stamps name and releaseTag once and enforces unique (system, name) across commits", async () => {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const base = {
    ...sampleSystemVersion(),
    packageName: "@cmoniq/cmoniq-reqcoon",
    packageVersion: "0.5.0",
  }
  await service.putRecord(SAMPLE_ACCESS.recorder, base)

  // Developer stamps name and releaseTag once onto an already-stored system-version.
  const stamped = await service.putRecord(SAMPLE_ACCESS.developer, {
    ...sampleSystemVersion("0.5.0"),
    releaseTag: "release/reqcoon-v0.5.0",
  })
  assert.equal(stamped.outcome, "stored")
  const stored = stamped.record as RecordsSystemVersionRecord
  assert.equal(stored.name, "0.5.0")
  assert.equal(stored.releaseTag, "release/reqcoon-v0.5.0")
  assert.equal(stored.packageName, "@cmoniq/cmoniq-reqcoon")
  assert.equal(stored.packageVersion, "0.5.0")

  // Identical redelivery is unchanged.
  const redelivered = await service.putRecord(SAMPLE_ACCESS.developer, {
    ...sampleSystemVersion("0.5.0"),
    releaseTag: "release/reqcoon-v0.5.0",
  })
  assert.equal(redelivered.outcome, "unchanged")

  // Changing releaseTag on the same commit is refused with conflict.
  await assert.rejects(
    () =>
      service.putRecord(SAMPLE_ACCESS.developer, {
        ...sampleSystemVersion("0.5.0"),
        releaseTag: "release/reqcoon-v0.5.1",
      }),
    (error: unknown) => error instanceof RecordsConflictError,
  )

  // Another commit of the same system claiming the same name is refused with conflict.
  const otherCommit = sampleSystemVersionOf({ commit: "2".repeat(40) })
  await service.putRecord(SAMPLE_ACCESS.recorder, otherCommit)
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, { ...otherCommit, name: "0.5.0" }),
    (error: unknown) => error instanceof RecordsConflictError,
  )

  // Another system claiming the same SemVer name is allowed.
  const otherSystem = {
    ...sampleSystemVersionOf({ system: "benchhound", commit: "3".repeat(40) }),
    name: "0.5.0",
    releaseTag: "release/benchhound-v0.5.0",
  }
  const otherResult = await service.putRecord(SAMPLE_ACCESS.recorder, otherSystem)
  assert.equal(otherResult.outcome, "stored")
})

test("SQLite migration backfills version_name and direct (system, name) lookup works across SQLite, HTTP, and BenchmarkRecordsBoundary", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-version-sqlite-"))
  const dbPath = join(dir, ".reqcoon/records.db")
  mkdirSync(join(dir, ".reqcoon"), { recursive: true })
  try {
    // Seed a legacy SQLite schema without the version_name column.
    const legacy = new DatabaseSync(dbPath)
    const namedVersion = {
      ...sampleSystemVersion("0.4.0"),
      packageName: "@cmoniq/cmoniq-reqcoon",
      packageVersion: "0.4.0",
      releaseTag: "release/reqcoon-v0.4.0",
    }
    legacy.exec(`
      CREATE TABLE records (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        system TEXT,
        system_version_id TEXT,
        setup_id TEXT,
        run_id TEXT,
        rev INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
    `)
    legacy
      .prepare(
        "INSERT INTO records (id, kind, system, system_version_id, setup_id, run_id, rev, payload) VALUES (?, ?, ?, NULL, NULL, NULL, 1, ?)",
      )
      .run(namedVersion.id, "system-version", "reqcoon", JSON.stringify(namedVersion))
    legacy.close()

    const store = new SqliteRecordsStore(dbPath)
    await store.init()
    const service = new RecordsService({ store })

    // Direct lookup finds the backfilled pre-existing named version.
    const page = await service.listRecords(SAMPLE_ACCESS.cli, {
      kind: "system-version",
      system: "reqcoon",
      name: "0.4.0",
    })
    assert.equal(page.records.length, 1)
    assert.equal(page.records[0]?.id, namedVersion.id)

    // Store a second version and query via HTTP client and BenchmarkRecordsBoundary.
    const v5 = {
      ...sampleSystemVersionOf({ commit: "5".repeat(40) }),
      name: "0.5.0",
      releaseTag: "release/reqcoon-v0.5.0",
    }
    await service.putRecord(SAMPLE_ACCESS.recorder, v5)

    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
    })
    try {
      const client = new RecordsClient({ endpoint: http.url, access: SAMPLE_ACCESS.cli.token })
      const httpPage = await client.listRecords({
        kind: "system-version",
        system: "reqcoon",
        name: "0.5.0",
      })
      assert.equal(httpPage.records.length, 1)
      assert.equal(httpPage.records[0]?.id, v5.id)

      const boundary = await openBenchmarkRecords("benchhound", {
        endpoint: http.url,
        access: SAMPLE_ACCESS.benchhound.token,
      })
      try {
        const resolved = await boundary.read({
          kind: "system-version",
          system: "reqcoon",
          name: "0.4.0",
        })
        assert.equal(resolved.length, 1)
        assert.equal(resolved[0]?.record.id, namedVersion.id)
      } finally {
        boundary.close()
      }
    } finally {
      await http.close()
      store.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("renderVersionView prints package metadata and releaseTag when present", () => {
  const version: RecordsSystemVersionRecord = {
    ...sampleSystemVersion("0.5.0"),
    packageName: "@cmoniq/cmoniq-reqcoon",
    packageVersion: "0.5.0",
    releaseTag: "release/reqcoon-v0.5.0",
  }
  const text = renderVersionView(buildVersionView({ systemVersion: version, records: [] }))
  assert.match(text, /name: 0\.5\.0/)
  assert.match(text, /package: @cmoniq\/cmoniq-reqcoon@0\.5\.0/)
  assert.match(text, /release tag: release\/reqcoon-v0\.5\.0/)
})

test("version CLI set, resolve, and list work against the local workspace store", async () => {
  const repo = makeToolRepo("0.5.0")
  try {
    const setOutput: string[] = []
    await runVersionCommand(
      "set",
      {
        system: "demo",
        name: "0.5.0",
        "release-tag": "release/demo-v0.5.0",
        workspace: repo.path,
        json: true,
      },
      (line) => setOutput.push(line),
    )
    const setResult = JSON.parse(setOutput.join("\n")) as { outcome: string; record: RecordsSystemVersionRecord }
    assert.equal(setResult.outcome, "stored")
    assert.equal(setResult.record.name, "0.5.0")
    assert.equal(setResult.record.releaseTag, "release/demo-v0.5.0")
    assert.equal(setResult.record.packageName, "@cmoniq/cmoniq-demo")
    assert.equal(setResult.record.packageVersion, "0.5.0")

    const resolveOutput: string[] = []
    await runVersionCommand(
      "resolve",
      { system: "demo", name: "0.5.0", workspace: repo.path, json: true },
      (line) => resolveOutput.push(line),
    )
    const resolved = JSON.parse(resolveOutput.join("\n")) as RecordsSystemVersionRecord
    assert.equal(resolved.id, setResult.record.id)

    const listOutput: string[] = []
    await runVersionCommand(
      "list",
      { system: "demo", "named-only": true, workspace: repo.path, json: true },
      (line) => listOutput.push(line),
    )
    const listed = JSON.parse(listOutput.join("\n")) as RecordsSystemVersionRecord[]
    assert.equal(listed.length, 1)
    assert.equal(listed[0]?.name, "0.5.0")
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("RecordsClient retries once on stale keep-alive socket reset without queueing", async () => {
  let calls = 0
  const client = new RecordsClient({
    endpoint: "http://127.0.0.1:1",
    access: SAMPLE_ACCESS.cli.token,
    fetchImpl: async () => {
      calls += 1
      if (calls === 1) {
        const err = new TypeError("fetch failed")
        ;(err as { cause?: unknown }).cause = { code: "UND_ERR_SOCKET" }
        throw err
      }
      return new Response(
        JSON.stringify({ ok: true, value: { ok: true, backend: "sqlite" } }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    },
  })
  const health = await client.health()
  assert.equal(health.ok, true)
  assert.equal(calls, 2)
})
