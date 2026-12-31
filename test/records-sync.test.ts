import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { runCli } from "../src/cli.js"
import { makeRecordsToken, recordsAccessRegistry, writeRecordsAccessFile } from "../src/records/access-config.js"
import type { RecordsAccess } from "../src/records/access.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { offlineStore, queueRecord } from "../src/records/offline-cache.js"
import { readRecordsAs } from "../src/records/records-connection.js"
import { syncRecordsService } from "../src/records/records-sync.js"
import { RecordsService } from "../src/records/service.js"
import type { RecordsRecord } from "../src/records/model.js"
import { RECORDS_COLLECTION, REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { auditReportFor, requirementReviewRecord } from "./records-helper.js"

/**
 * The sync of the records with the service of the records.
 *
 * The records of the service of the records speak another protocol than the remote server of the
 * older plan, so the remote server client cannot deliver them: the client of the records does it.
 * `reqcoon sync` is that client on the command line — the queued human reviews of the
 * requirements reach the service with it (SRQ-REQ-064).
 *
 * The tests here run the real service in the process (no Docker, no CouchDB): the
 * transport is the one of the production, only the store is in the memory.
 */

/** A directory of its own, so that no test touches the cache of the machine. */
function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

/** The requirement a record of the service belongs to — nothing for the other kinds. */
function srqOf(record: RecordsRecord | undefined): string | undefined {
  return record && record.kind === "human-requirement-review" ? record.srq : undefined
}

/** The environment of a test that must not see the settings of the machine. */
function withEnvironment(values: Record<string, string | undefined>): () => void {  const previous = new Map<string, string | undefined>()
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key])
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

describe("the sync of the records with the service of the records (SRQ-REQ-064) (WF-REQ-12)", () => {
  it("delivers the queued human review of a requirement to the service", async () => {
    const workspace = makeTempDir("reqcoon-sync-ws-")
    const cacheRoot = makeTempDir("reqcoon-sync-cache-")
    const access: RecordsAccess = { clientId: "developer", token: makeRecordsToken() }
    const memory = new MemoryRecordsStore()
    const service = new RecordsService({ store: memory })
    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([access]),
    })
    try {
      const store = offlineStore({ workspaceRoot: workspace, env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot } })
      const review = requirementReviewRecord({
        system: "reqcoon",
        srq: "SRQ-REQ-064",
        status: "accepted",
        reviewedAt: "2026-12-13T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
      })
      queueRecord(store, review)
      assert.equal(store.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 1)

      const report = await syncRecordsService({
        workspaceRoot: workspace,
        store,
        endpoint: http.url,
        access: access.token,
      })

      assert.equal(report.configured, true)
      assert.equal(report.written, 1)
      assert.equal(report.pending, 0)
      assert.equal(report.parked, 0)
      assert.equal(store.outbox.get(RECORDS_COLLECTION, review.id), undefined)

      const page = await service.listRecords(access, { kind: "human-requirement-review" })
      assert.equal(page.records.length, 1)
      assert.equal(page.records[0]?.id, review.id)
      assert.equal(srqOf(page.records[0]), "SRQ-REQ-064")
    } finally {
      await http.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("keeps the queued records waiting when no service of the records is configured", async () => {
    const workspace = makeTempDir("reqcoon-sync-ws-")
    const cacheRoot = makeTempDir("reqcoon-sync-cache-")
    const restore = withEnvironment({
      REQCOON_RECORDS_URL: undefined,
      REQCOON_RECORDS_ACCESS_DIR: makeTempDir("reqcoon-sync-access-"),
      REQCOON_RECORDS_ACCESS_FILE: undefined,
    })
    try {
      const store = offlineStore({ workspaceRoot: workspace, env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot } })
      const review = requirementReviewRecord({
        system: "reqcoon",
        srq: "SRQ-REQ-065",
        status: "accepted",
        reviewedAt: "2026-12-13T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
      })
      queueRecord(store, review)

      const report = await syncRecordsService({ workspaceRoot: workspace, store })

      assert.equal(report.configured, false)
      assert.equal(report.written, 0)
      assert.equal(report.pending, 1)
      assert.match(report.reason ?? "", /no service of the records is configured/)
      assert.equal(store.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 1)
    } finally {
      restore()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("keeps the queued records waiting when the service cannot be reached", async () => {
    const workspace = makeTempDir("reqcoon-sync-ws-")
    const cacheRoot = makeTempDir("reqcoon-sync-cache-")
    try {
      const store = offlineStore({ workspaceRoot: workspace, env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot } })
      const review = requirementReviewRecord({
        system: "reqcoon",
        srq: "SRQ-REQ-066",
        status: "accepted",
        reviewedAt: "2026-12-13T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
      })
      queueRecord(store, review)

      const report = await syncRecordsService({
        workspaceRoot: workspace,
        store,
        endpoint: "http://127.0.0.1:1",
        access: makeRecordsToken(),
        timeoutMs: 500,
      })

      assert.equal(report.configured, true)
      assert.equal(report.written, 0)
      assert.equal(report.pending, 1)
      assert.equal(store.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 1)
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("delivers the queued records with the command line", async () => {
    const workspace = makeTempDir("reqcoon-sync-ws-")
    const cacheRoot = makeTempDir("reqcoon-sync-cache-")
    const accessDirectory = makeTempDir("reqcoon-sync-access-")
    const access: RecordsAccess = { clientId: "developer", token: makeRecordsToken() }
    writeRecordsAccessFile(accessDirectory, access)
    const memory = new MemoryRecordsStore()
    const service = new RecordsService({ store: memory })
    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([access]),
    })
    const restore = withEnvironment({
      REQCOON_RECORDS_URL: http.url,
      REQCOON_RECORDS_ACCESS_DIR: accessDirectory,
      REQCOON_RECORDS_ACCESS_FILE: undefined,
      [REQCOON_CACHE_DIR_ENV]: cacheRoot,
    })
    try {
      const store = offlineStore({ workspaceRoot: workspace })
      const review = requirementReviewRecord({
        system: "reqcoon",
        srq: "SRQ-REQ-067",
        status: "accepted",
        reviewedAt: "2026-12-13T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
      })
      queueRecord(store, review)

      const code = await runCli(["sync", "--root", workspace, "--json"])

      assert.equal(code, 0)
      const page = await service.listRecords(access, { kind: "human-requirement-review" })
      assert.equal(page.records.length, 1)
      assert.equal(srqOf(page.records[0]), "SRQ-REQ-067")
      assert.equal(store.status().collections[RECORDS_COLLECTION]?.pendingOutbox, 0)
    } finally {
      restore()
      await http.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
      rmSync(accessDirectory, { recursive: true, force: true })
    }
  })

  it("delivers queued human reviews as developer and queued audit reports as reqoncile", async () => {
    const workspace = makeTempDir("reqcoon-sync-ws-")
    const cacheRoot = makeTempDir("reqcoon-sync-cache-")
    const accessDirectory = makeTempDir("reqcoon-sync-access-")
    const developer: RecordsAccess = { clientId: "developer", token: makeRecordsToken() }
    const reqoncile: RecordsAccess = { clientId: "reqoncile", token: makeRecordsToken() }
    writeRecordsAccessFile(accessDirectory, developer)
    writeRecordsAccessFile(accessDirectory, reqoncile)
    const memory = new MemoryRecordsStore()
    const service = new RecordsService({ store: memory })
    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([developer, reqoncile]),
    })
    try {
      const store = offlineStore({ workspaceRoot: workspace, env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot } })
      const review = requirementReviewRecord({
        system: "reqcoon",
        srq: "SRQ-REQ-064",
        status: "accepted",
        reviewedAt: "2026-12-18T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "srq-hash",
      })
      const audit = auditReportFor(
        { id: "SRQ-REQ-064", srqHash: "srq-hash", impl: [], tests: [], docs: [] },
        { system: "reqcoon", result: "aligned", auditedAt: "2026-12-18T10:05:00.000Z" },
      )
      queueRecord(store, review)
      queueRecord(store, audit)

      const report = await syncRecordsService({
        workspaceRoot: workspace,
        store,
        endpoint: http.url,
        accessDirectory,
      })

      assert.equal(report.configured, true)
      assert.equal(report.written, 2)
      assert.equal(report.pending, 0)
      assert.equal(report.parked, 0)
      const audits = await service.listRecords(developer, { kind: "audit-report" })
      assert.equal(audits.records.length, 1)
      assert.equal(audits.records[0]?.id, audit.id)
    } finally {
      await http.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
      rmSync(accessDirectory, { recursive: true, force: true })
    }
  })

  it("readRecordsAs(developer) replays queued audit reports as reqoncile and never parks them under developer", async () => {
    const workspace = makeTempDir("reqcoon-read-ws-")
    const cacheRoot = makeTempDir("reqcoon-read-cache-")
    const fullAccessDir = makeTempDir("reqcoon-read-access-full-")
    const devOnlyAccessDir = makeTempDir("reqcoon-read-access-dev-")
    const developer: RecordsAccess = { clientId: "developer", token: makeRecordsToken() }
    const reqoncile: RecordsAccess = { clientId: "reqoncile", token: makeRecordsToken() }
    writeRecordsAccessFile(fullAccessDir, developer)
    writeRecordsAccessFile(fullAccessDir, reqoncile)
    writeRecordsAccessFile(devOnlyAccessDir, developer)
    const memory = new MemoryRecordsStore()
    const service = new RecordsService({ store: memory })
    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry([developer, reqoncile]),
    })
    try {
      const store = offlineStore({ workspaceRoot: workspace, env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot } })
      const audit = auditReportFor(
        { id: "SRQ-REQ-064", srqHash: "srq-hash", impl: [], tests: [], docs: [] },
        { system: "reqcoon", result: "aligned", auditedAt: "2026-12-22T10:00:00.000Z" },
      )
      queueRecord(store, audit)

      // 1. With only developer access available, reading as developer must leave the audit-report pending (never parked).
      await readRecordsAs("developer", {
        endpoint: http.url,
        directory: devOnlyAccessDir,
        workspaceRoot: workspace,
        env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot },
      })
      const afterDevOnly = store.outbox.get(RECORDS_COLLECTION, audit.id)
      assert.equal(afterDevOnly?.state, "pending", "developer read must never park a queued audit-report")

      // 2. With both developer and reqoncile accesses in the directory, reading as developer delivers the audit-report as reqoncile.
      const records = await readRecordsAs("developer", {
        endpoint: http.url,
        directory: fullAccessDir,
        workspaceRoot: workspace,
        env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot },
      })
      assert.equal(records.available, true)
      assert.equal(records.auditReports.length, 1)
      assert.equal(store.outbox.get(RECORDS_COLLECTION, audit.id), undefined)
    } finally {
      await http.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
      rmSync(fullAccessDir, { recursive: true, force: true })
      rmSync(devOnlyAccessDir, { recursive: true, force: true })
    }
  })
})
