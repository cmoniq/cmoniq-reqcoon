import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { type TestContext } from "node:test"
import { evaluateWorkspace } from "../src/core/report.js"
import { shownSystemVersions } from "../src/core/shown-versions.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { openLocalRecords, readLocalRecords } from "../src/records/local-records.js"
import {
  expectedRecordId,
  RECORDS_SCHEMA_VERSION,
  type RecordsSnapshotNode,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import { cacheRecords, offlineStore, readCachedRecords } from "../src/records/offline-cache.js"
import { addShownVersions, readNeededRecords } from "../src/records/needed-records.js"
import { readRecordsAs } from "../src/records/records-connection.js"
import { RecordsService } from "../src/records/service.js"
import { resolveMatchingSystemVersionId } from "../src/records/session-audit.js"
import { createCockpitRecordsCache } from "../src/ui/records-cache.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS } from "./records-samples.js"
import { startCockpitWithRecords } from "./records-service-fixture.js"
import { writeConfig } from "./write-config.js"

/**
 * The reading of the command line and the UI: it brings the snapshots of the newest system
 * versions and of the ones the reader shows, and the local cache holds what the last reading
 * brought. The other system versions come without their snapshot.
 */

const NODES: readonly RecordsSnapshotNode[] = [
  { id: "SRQ-ALP-001", kind: "requirement", hash: "h1", text: "Alpha exports v." },
  { id: "SRQ-ALP-002", kind: "requirement", hash: "h2", text: "Alpha exports w." },
]

function version(commit: string, day: string): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system: "alpha",
    commits: [{ repository: "the project", commit }],
    snapshot: { nodes: NODES },
    committedAt: `2026-12-${day}T10:00:00.000Z`,
  }
  return { ...base, id: expectedRecordId(base) }
}

/** A workspace whose checkout is not at the newest system version, and a service with its versions. */
async function startWorkspace(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-shown-versions-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const requirements = join(root, ".specify", "system-requirements")
  mkdirSync(requirements, { recursive: true })
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  writeFileSync(
    join(requirements, "alpha.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-ALP-001 | Alpha exports v. | Test | UC-ALP-001 | open |\n",
  )
  writeConfig(join(root, ".reqcoon", "projects", "alpha.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", mode: "internal", root: "../.." },
  })
  writeConfig(join(root, ".reqcoon", "workspace.json"), { workspace: { projects: ["alpha"] } })
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "core.hooksPath=", "-c", "user.name=Test", "-c", "user.email=test", ...args], {
      cwd: root,
      encoding: "utf8",
    }).trim()
  git("init", "-q", "-b", "main")
  git("add", "-A")
  git("commit", "-q", "-m", "the state of the checkout")

  const older = version("1".repeat(40), "19")
  const checkedOut = version(git("rev-parse", "HEAD"), "20")
  const newest = version("3".repeat(40), "22")
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  for (const record of [older, checkedOut, newest]) await service.putRecord(SAMPLE_ACCESS.recorder, record)
  const server = await startRecordsHttpService({ service, accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)) })
  t.after(() => server.close())

  const env = { REQCOON_CACHE_DIR: join(root, "cache") }
  const accessFile = join(root, "access.json")
  writeFileSync(accessFile, JSON.stringify(SAMPLE_ACCESS.cli), { mode: 0o600 })
  const way = { workspaceRoot: root, env, endpoint: server.url, accessFile }
  return { root, env, way, server, older, checkedOut, newest }
}

/** The ids of the system versions that came with their snapshot. */
function whole(records: readonly { readonly id: string; readonly snapshot?: unknown }[]): string[] {
  return records.filter((record) => record.snapshot).map((record) => record.id).sort()
}

test("the version of the checkout comes with its snapshot, so that an audit is bound to it", async (t) => {
  const { root, way, checkedOut, newest } = await startWorkspace(t)
  const nodes = [{ id: "SRQ-ALP-001", kind: "requirement", hash: "h1" }] as const

  const records = await readRecordsAs("cli", { ...way, shownVersions: shownSystemVersions(root) })
  assert.deepEqual(whole(records.systemVersions), [checkedOut.id, newest.id].sort())
  const [system] = evaluateWorkspace(root, undefined, undefined, records).systems
  assert.equal(system?.systemVersion?.id, checkedOut.id)
  assert.equal(system?.systemVersion?.requirementCount, 2)
  assert.equal(resolveMatchingSystemVersionId(records, system!, nodes), checkedOut.id)
})

test("a selected version comes with its snapshot, and one that was not read counts nothing", async (t) => {
  const { root, way, older, newest } = await startWorkspace(t)
  const selections = [{ selectedVersion: older.id }, { selectedVersions: { alpha: older.id } }]
  for (const selection of selections) {
    const records = await readRecordsAs("cli", { ...way, shownVersions: shownSystemVersions(root, selection) })
    assert.deepEqual(whole(records.systemVersions), [older.id, newest.id].sort())
    const [system] = evaluateWorkspace(root, undefined, undefined, records, selection).systems
    assert.equal(system?.systemVersion?.requirementCount, 2)
  }

  const records = await readRecordsAs("cli", way)
  const [system] = evaluateWorkspace(root, undefined, undefined, records, selections[0]).systems
  assert.equal(system?.systemVersion?.id, older.id)
  assert.ok(!("requirementCount" in system!.systemVersion!), "an unread snapshot is not a snapshot without requirements")
})

test("the local cache holds what the last reading brought and answers with it while the service is away", async (t) => {
  const { root, env, way, server, older, checkedOut, newest } = await startWorkspace(t)
  const store = offlineStore({ workspaceRoot: root, env })
  // The cache of an earlier reqcoon holds every snapshot.
  cacheRecords(store, [older, checkedOut, newest])

  const shownVersions = shownSystemVersions(root)
  const online = await readRecordsAs("cli", { ...way, shownVersions })
  const cached = readCachedRecords(store).filter((record) => record.kind === "system-version")
  assert.equal(cached.length, 3, "every system version stays in the cache")
  assert.deepEqual(whole(cached), [checkedOut.id, newest.id].sort())

  await server.close()
  const offline = await readRecordsAs("cli", { ...way, shownVersions })
  assert.match(offline.reason ?? "", /local cache/)
  const byId = (left: { readonly id: string }, right: { readonly id: string }) => (left.id < right.id ? -1 : 1)
  assert.deepEqual([...offline.systemVersions].sort(byId), [...online.systemVersions].sort(byId))
})

test("a system version of the cache without its snapshot does not hide the whole one of the local store", async (t) => {
  const { root, env, older } = await startWorkspace(t)
  const local = await openLocalRecords({ workspaceRoot: root, clientId: "recorder" })
  await local.service.putRecord(local.access, older)
  local.close()
  const { snapshot: _snapshot, ...listed } = older
  cacheRecords(offlineStore({ workspaceRoot: root, env }), [{ ...listed, name: "1.0.0" }])

  const [read] = (await readLocalRecords("cli", { workspaceRoot: root, env })).systemVersions
  assert.deepEqual(read, { ...older, name: "1.0.0" })
})

test("the UI names what a selected version misses, although its reading brought only the newest snapshots", async (t) => {
  const { root, older, checkedOut, newest } = await startWorkspace(t)
  const cockpit = await startCockpitWithRecords(root)
  t.after(() => cockpit.close())
  for (const record of [older, checkedOut, newest]) await cockpit.service.putRecord(SAMPLE_ACCESS.recorder, record)

  const reportOf = async (query: string) => {
    const response = await fetch(`${cockpit.url}/api/report${query}`, {
      headers: { cookie: await cockpit.login(), "x-csrf-token": cockpit.csrfToken },
    })
    assert.equal(response.status, 200)
    const { systems } = (await response.json()) as ReturnType<typeof evaluateWorkspace>
    return systems[0]!
  }
  for (const [query, shown] of [["", checkedOut], [`?project=alpha&systemVersion=${older.id}`, older]] as const) {
    const system = await reportOf(query)
    assert.equal(system.systemVersion?.id, shown.id)
    assert.equal(system.systemVersion?.requirementCount, 2)
    assert.ok(system.versionBindings?.missing.includes("no audit report for SRQ-ALP-002"))
  }
})

test("the UI fetches the snapshot of a selected version once and names it as missing without the service", async (t) => {
  const { root, env, server, older, newest } = await startWorkspace(t)
  let singleReads = 0
  const way = {
    endpoint: server.url,
    access: SAMPLE_ACCESS.cli.token,
    fetchImpl: (async (input, init) => {
      if (String(input).endsWith("/getRecord")) singleReads += 1
      return await fetch(input, init)
    }) as typeof fetch,
  }
  const cache = createCockpitRecordsCache({
    endpoint: "https://records.example",
    workspaceRoot: root,
    env,
    readRecords: () => readNeededRecords(way),
    addVersions: (records, shown) => addShownVersions(() => way, records, shown),
  })
  const selected = shownSystemVersions(root, { selectedVersion: older.id })
  assert.deepEqual(whole((await cache.read(false)).systemVersions), [newest.id])
  singleReads = 0
  for (let request = 0; request < 3; request += 1) {
    assert.deepEqual(whole((await cache.read(false, selected)).systemVersions), [older.id, newest.id].sort())
  }
  assert.equal(singleReads, 1)

  const records = await readNeededRecords(way)
  await server.close()
  const ways = [() => way, () => undefined, () => { throw new Error("the access file is broken") }]
  for (const connect of ways) {
    const away = await addShownVersions(connect, records, selected)
    assert.equal(away.available, true)
    const [system] = evaluateWorkspace(root, undefined, undefined, away, { selectedVersion: older.id }).systems
    assert.ok(system?.versionBindings?.missing.includes("the version has no snapshot, or it could not be read"))
  }
})
