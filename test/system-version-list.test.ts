import assert from "node:assert/strict"
import test from "node:test"
import type { RecordsListRequest } from "../src/records/list-request.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION, type RecordsSystemVersionRecord } from "../src/records/model.js"
import { RecordsService } from "../src/records/service.js"
import type { RecordsListFilter, RecordsPage } from "../src/records/store.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS } from "./records-samples.js"

/** The list of the system versions without their snapshots, out of the memory of the service (SRQ-REQ-101). */

function version(system: string, commit: string): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    commits: [{ repository: "my-workspace", commit: commit.repeat(40) }],
    snapshot: { nodes: [{ id: "SRQ-REQ-001", kind: "requirement", hash: "h", text: "reqcoon shall answer." }] },
    committedAt: "2026-12-20T10:00:00.000Z",
  }
  return { ...base, id: expectedRecordId(base) }
}

/** The project of the scoped reader, and a project it may not read. */
const [OWN = ""] = SAMPLE_ACCESS.reader.projects ?? []
const FOREIGN = "a project of somebody else"
const STORED = [version(OWN, "1"), version(OWN, "2"), version(OWN, "3"), version(FOREIGN, "4"), version(FOREIGN, "5")]

/** A store that counts the lists, and that can fail or wait before it answers one. */
class WatchedStore extends MemoryRecordsStore {
  lists = 0
  beforeList: () => Promise<void> = async () => undefined

  override async list(filter: RecordsListFilter): Promise<RecordsPage> {
    this.lists += 1
    const page = await super.list(filter)
    await this.beforeList()
    return page
  }
}

async function startService() {
  const store = new WatchedStore()
  for (const record of STORED) await store.put(record)
  return { store, service: new RecordsService({ store }) }
}

/** Every record of a list, page by page. */
async function listAll(service: RecordsService, access: typeof SAMPLE_ACCESS.agents, request: RecordsListRequest) {
  const records: RecordsSystemVersionRecord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await service.listRecords(access, { kind: "system-version", limit: 2, ...request, ...(cursor ? { cursor } : {}) })
    records.push(...(page.records as RecordsSystemVersionRecord[]))
    if (!page.hasMore) return records
    cursor = page.nextCursor
  }
}

const LISTED = { withoutSnapshots: true }

test("the list holds the system versions of the store, page by page, without the snapshots", async () => {
  const { service } = await startService()
  const whole = await listAll(service, SAMPLE_ACCESS.agents, {})
  assert.equal(whole.length, STORED.length)
  assert.deepEqual(
    await listAll(service, SAMPLE_ACCESS.agents, LISTED),
    whole.map(({ snapshot: _snapshot, ...rest }) => rest),
  )
  const own = await listAll(service, SAMPLE_ACCESS.agents, { ...LISTED, system: OWN })
  assert.deepEqual(new Set(own.map((entry) => entry.system)), new Set([OWN]))
  assert.equal(own.length, 3)
})

test("a scoped reader gets only the system versions of its own projects", async () => {
  const { service } = await startService()
  const own = await listAll(service, SAMPLE_ACCESS.reader, LISTED)
  assert.equal(own.length, 3)
  assert.ok(own.every((entry) => entry.system === OWN))
  await assert.rejects(service.listRecords(SAMPLE_ACCESS.reader, { kind: "system-version", system: FOREIGN, ...LISTED }), {
    kind: "forbidden",
  })
})

test("the list reads the store once and takes in what the service writes", async () => {
  const { service, store } = await startService()
  await listAll(service, SAMPLE_ACCESS.agents, LISTED)
  const lists = store.lists
  const landed = version(OWN, "6")
  await service.putRecord(SAMPLE_ACCESS.recorder, landed)
  await service.putRecord(SAMPLE_ACCESS.recorder, { ...landed, packageVersion: "1.2.3" })
  const found = (await listAll(service, SAMPLE_ACCESS.agents, LISTED)).find((entry) => entry.id === landed.id)
  assert.equal(found?.packageVersion, "1.2.3", "what is added to a system version later is in the list")
  assert.equal(found?.snapshot, undefined)
  assert.equal(store.lists, lists, "no page of the store is read again")
})

test("a system version that is written while the list is being read is not lost", async () => {
  const { service, store } = await startService()
  const [first] = STORED
  store.beforeList = async () => {
    store.beforeList = async () => undefined
    await service.putRecord(SAMPLE_ACCESS.recorder, { ...first!, packageVersion: "1.2.3" })
    await service.putRecord(SAMPLE_ACCESS.recorder, version(OWN, "7"))
  }
  const listed = await listAll(service, SAMPLE_ACCESS.agents, LISTED)
  assert.equal(listed.length, STORED.length + 1)
  assert.equal(listed.find((entry) => entry.id === first!.id)?.packageVersion, "1.2.3")
})

test("a list that could not be read is read again for the next client", async () => {
  const { service, store } = await startService()
  store.beforeList = async () => {
    store.beforeList = async () => undefined
    throw new Error("the database is away")
  }
  await assert.rejects(service.prepareVersionList(), /the database is away/)
  assert.equal((await listAll(service, SAMPLE_ACCESS.agents, LISTED)).length, STORED.length)
})

test("a list without snapshots of anything but system versions is refused", async () => {
  const { service } = await startService()
  for (const request of [LISTED, { kind: "test-report" as const, ...LISTED }]) {
    await assert.rejects(service.listRecords(SAMPLE_ACCESS.agents, request), { kind: "invalid_request" })
  }
})
