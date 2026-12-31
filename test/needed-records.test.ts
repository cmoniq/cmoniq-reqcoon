import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { type TestContext } from "node:test"
import { projectState } from "../src/bridge/records-project.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import {
  expectedRecordId,
  RECORDS_SCHEMA_VERSION,
  type RecordsAuditReportRecord,
  type RecordsSnapshotNode,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import { readNeededRecords, type HeldSystemVersions } from "../src/records/needed-records.js"
import { readRecordsAs } from "../src/records/records-connection.js"
import { RecordsService } from "../src/records/service.js"
import { readWorkspaceRecords } from "../src/records/workspace-records.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS } from "./records-samples.js"

/**
 * The reading of the MCP server (SRQ-REQ-101): the answers of a full reading, without the
 * snapshots that no answer looks into.
 */

const WORDING = "reqcoon shall answer."

function version(system: string, commit: string, day: string, nodes: readonly RecordsSnapshotNode[]): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    commits: [{ repository: "my-workspace", commit: commit.repeat(40) }],
    snapshot: { nodes },
    committedAt: `2026-12-${day}T10:00:00.000Z`,
  }
  return { ...base, id: expectedRecordId(base) }
}

/** A requirement whose hash changed while its wording stayed: only the old snapshot shows that. */
function requirement(hash: string): RecordsSnapshotNode {
  return { id: "SRQ-REQ-001", kind: "requirement", hash, text: WORDING }
}

const AUDITED = version("reqcoon", "1", "20", [requirement("hash of the old formula")])
const BETWEEN = version("reqcoon", "2", "21", [requirement("hash in between")])
const NEWEST = version("reqcoon", "3", "22", [requirement("hash of today")])
const OTHER_PROJECT = version("wotter", "4", "22", [{ id: "SRQ-WOT-001", kind: "requirement", hash: "h", text: "wotter shall update." }])

function auditOf(audited: RecordsSystemVersionRecord): RecordsAuditReportRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId: audited.id,
    startNode: "SRQ-REQ-001",
    nodes: [{ id: "SRQ-REQ-001", kind: "requirement", hash: audited.snapshot!.nodes[0]!.hash }],
    result: "aligned" as const,
    confidence: 90,
    evidence: "Aligned.",
    differences: [],
    auditor: "reqoncile",
    auditedAt: "2026-12-20T12:00:00.000Z",
  }
  return { ...base, id: expectedRecordId(base) }
}

/** A service with the versions and the audit, and a reader that counts what the service sends. */
async function startService(t: TestContext) {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const server = await startRecordsHttpService({ service, accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)) })
  t.after(() => server.close())
  const store = (record: RecordsSystemVersionRecord) => service.putRecord(SAMPLE_ACCESS.recorder, record)
  for (const record of [AUDITED, BETWEEN, NEWEST, OTHER_PROJECT]) await store(record)
  await service.putRecord(SAMPLE_ACCESS.reqoncile, auditOf(AUDITED))

  const sent = { snapshots: 0, singleReads: 0 }
  const countingFetch: typeof fetch = async (input, init) => {
    const response = await fetch(input, init)
    if (String(input).endsWith("/getRecord")) sent.singleReads += 1
    sent.snapshots += (await response.clone().text()).split('"snapshot":').length - 1
    return response
  }
  const way = { endpoint: server.url, access: SAMPLE_ACCESS.agents.token, fetchImpl: countingFetch }
  /** What one reading made the service send. */
  const costOf = async (read: () => Promise<unknown>) => {
    sent.snapshots = 0
    sent.singleReads = 0
    await read()
    return { ...sent }
  }
  return { service, store, way, server, costOf }
}

test("the needed records give the answers of a full reading (SRQ-REQ-101)", async (t) => {
  const { way } = await startService(t)
  const full = await readWorkspaceRecords(way)
  const needed = await readNeededRecords(way)

  for (const project of ["reqcoon", "wotter"]) {
    assert.deepEqual(projectState(needed, project), projectState(full, project))
  }
  const [state] = projectState(needed, "reqcoon").requirements
  assert.equal(state?.audit?.outdated, false, "the wording in the audited snapshot keeps the audit current")
  const between = needed.systemVersions.find((entry) => entry.id === BETWEEN.id)
  assert.ok(between, "a system version that no answer looks into is still listed")
  assert.equal(between.snapshot, undefined, "and it comes without its snapshot")
})

test("the service sends as many snapshots as there are needed ones, however many it stores (SRQ-REQ-101)", async (t) => {
  const { way, store, costOf } = await startService(t)
  const held: HeldSystemVersions = new Map()
  assert.deepEqual(await costOf(() => readNeededRecords(way, { held })), { snapshots: 3, singleReads: 3 })
  assert.deepEqual(await costOf(() => readNeededRecords(way, { held })), { snapshots: 0, singleReads: 0 })

  // Older landings that nobody audited: the list grows, the snapshots do not.
  for (const commit of ["a", "b", "c", "d"]) await store(version("reqcoon", commit, "19", [requirement(commit)]))
  assert.deepEqual(await costOf(() => readNeededRecords(way, { held })), { snapshots: 0, singleReads: 0 })

  const landed = version("reqcoon", "5", "23", [requirement("hash of tomorrow")])
  await store(landed)
  assert.deepEqual(await costOf(() => readNeededRecords(way, { held })), { snapshots: 1, singleReads: 1 })
  assert.deepEqual([...held.keys()].sort(), [AUDITED.id, OTHER_PROJECT.id, landed.id].sort())
})

test("a release name that was added later is read although the system version is held", async (t) => {
  const { way, store } = await startService(t)
  const held: HeldSystemVersions = new Map()
  await readNeededRecords(way, { held })
  await store({ ...NEWEST, name: "1.0.0" })
  assert.equal(projectState(await readNeededRecords(way, { held }), "reqcoon").version?.name, "1.0.0")
})

test("two readings that overlap both hold every needed snapshot", async (t) => {
  const { way } = await startService(t)
  const held: HeldSystemVersions = new Map()
  const [left, right] = await Promise.all([readNeededRecords(way, { held }), readNeededRecords(way, { held })])
  assert.deepEqual(projectState(left, "reqcoon"), projectState(right, "reqcoon"))
  assert.equal(projectState(right, "reqcoon").requirements.length, 1)
})

test("an older service that lists the system versions whole gives the same answers", async (t) => {
  const { way, costOf } = await startService(t)
  const olderService: typeof fetch = async (input, init) => {
    const { withoutSnapshots: _unknownToIt, ...known } = JSON.parse(String(init?.body)) as Record<string, unknown>
    return await way.fetchImpl(input, { ...init, body: JSON.stringify(known) })
  }
  let needed = await readNeededRecords(way)
  const expected = projectState(needed, "reqcoon")
  const cost = await costOf(async () => {
    needed = await readNeededRecords({ ...way, fetchImpl: olderService })
  })
  assert.deepEqual(projectState(needed, "reqcoon"), expected)
  assert.equal(cost.singleReads, 0, "what the list already gave is not read again")
})

test("a reader that holds its versions leaves the local cache alone and falls back to it", async (t) => {
  const { way, server } = await startService(t)
  const cache = mkdtempSync(join(tmpdir(), "reqcoon-needed-cache-"))
  t.after(() => rmSync(cache, { recursive: true, force: true }))
  const options = { ...way, workspaceRoot: cache, env: { REQCOON_CACHE_DIR: join(cache, "cache") } }
  const cachedFiles = () => readdirSync(cache, { recursive: true }).map(String).filter((file) => file.endsWith("records.json"))

  const online = await readRecordsAs("agents", { ...options, heldVersions: new Map() })
  assert.deepEqual(cachedFiles(), [], "a server that reads every few seconds does not rewrite the cache each time")

  // The command line fills the cache, and the MCP server answers from it.
  await readRecordsAs("agents", options)
  assert.equal(cachedFiles().length, 1)
  await server.close()
  const away = await readRecordsAs("agents", { ...options, heldVersions: new Map() })
  assert.match(away.reason ?? "", /local cache/)
  assert.deepEqual(projectState(away, "reqcoon").requirements, projectState(online, "reqcoon").requirements)
})
