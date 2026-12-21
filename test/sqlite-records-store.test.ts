import assert from "node:assert/strict"
import { test } from "node:test"
import { RecordsConflictError } from "../src/records/errors.js"
import type { RecordsSystemVersionRecord } from "../src/records/model.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"

function sampleVersion(id: string, system: string, commit: string): RecordsSystemVersionRecord {
  return {
    id,
    kind: "system-version",
    schemaVersion: 1,
    system,
    name: "v0.1.0",
    commits: [{ repository: system, commit }],
  }
}

test("SqliteRecordsStore persists, guards optimistic revisions, and paginates list filters", async () => {
  const store = new SqliteRecordsStore(":memory:")
  await store.init()

  const health = await store.health()
  assert.equal(health.ok, true)
  assert.equal(health.backend, "sqlite")

  const v1 = sampleVersion("sv:a:1", "alpha", "aaa111")
  const stored = await store.put(v1)
  assert.equal(stored.rev, "1")

  await assert.rejects(() => store.put(v1), RecordsConflictError)
  await assert.rejects(() => store.put(v1, "99"), RecordsConflictError)

  const updated = await store.put({ ...v1, name: "v0.1.1" }, stored.rev)
  assert.equal(updated.rev, "2")

  const loaded = await store.get("sv:a:1")
  assert.equal(loaded?.rev, "2")
  assert.equal(loaded?.value.kind, "system-version")

  await store.put(sampleVersion("sv:a:2", "alpha", "aaa222"))
  await store.put(sampleVersion("sv:b:1", "beta", "bbb111"))

  const page1 = await store.list({ kind: "system-version", system: "alpha", limit: 1 })
  assert.equal(page1.records.length, 1)
  assert.equal(page1.hasMore, true)
  assert.ok(page1.nextCursor)

  const page2 = await store.list({ kind: "system-version", system: "alpha", limit: 1, cursor: page1.nextCursor })
  assert.equal(page2.records.length, 1)
  assert.equal(page2.hasMore, false)

  store.close()
})
