import assert from "node:assert/strict"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { runCli } from "../src/cli.js"
import type { HumanReviewRecord, ReqoncileAuditRecord } from "../src/core/types.js"
import { CachedReqcoonStore, REQCOON_CACHE_DIR_ENV, REQCOON_SERVICE_URL_ENV, sweepOrphanTempFiles, writeJsonAtomic, type ReqoncileTaskEntry } from "../src/store/index.js"

/**
 * Proves TST-REQ-064 — the system requirements whose proof this suite carries.
 */
function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

function sampleAudit(srq: string, verdict: "aligned" | "drifted" = "aligned"): ReqoncileAuditRecord {
  return {
    srq,
    verdict,
    confidence: 95,
    differences: [],
    auditedAt: "2026-12-03T00:00:00.000Z",
    agent: "reqoncile-dry",
    reasoning: "checked against linked files",
    srqHash: "h-srq-1",
    implHash: "h-impl-1",
    testHash: "h-test-1",
    docHash: "h-doc-1",
  }
}

function sampleTask(id: string, srqId: string): ReqoncileTaskEntry {
  return {
    id,
    srqId,
    kind: "add-test",
    status: "queued",
    scheduledAt: "2026-12-03T00:00:00.000Z",
    summary: `Add test for ${srqId}`,
  }
}

interface MockServerState {
  records: Map<string, Map<string, { id: string; rev: string; value: unknown }>>
  revCounter: number
}

function startMockReqcoonService(): Promise<{
  url: string
  state: MockServerState
  close: () => Promise<void>
}> {
  const state: MockServerState = {
    records: new Map(),
    revCounter: 1,
  }

  const getCol = (col: string) => {
    let map = state.records.get(col)
    if (!map) {
      map = new Map()
      state.records.set(col, map)
    }
    return map
  }

  const readBody = (req: IncomingMessage): Promise<string> =>
    new Promise((resolveBody, rejectBody) => {
      let data = ""
      req.on("data", (chunk: Buffer) => {
        data += chunk.toString("utf8")
      })
      req.on("end", () => resolveBody(data))
      req.on("error", rejectBody)
    })

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1")
    if (req.method === "GET" && url.pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ ok: true }))
      return
    }
    const listMatch = /^\/api\/records\/([^/]+)$/.exec(url.pathname)
    if (req.method === "GET" && listMatch) {
      const col = decodeURIComponent(listMatch[1]!)
      const records = [...getCol(col).values()]
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ records }))
      return
    }
    const putMatch = /^\/api\/records\/([^/]+)\/([^/]+)$/.exec(url.pathname)
    if (req.method === "PUT" && putMatch) {
      const col = decodeURIComponent(putMatch[1]!)
      const id = decodeURIComponent(putMatch[2]!)
      const body = JSON.parse(await readBody(req)) as { value: unknown }
      const map = getCol(col)
      const existing = map.get(id)
      const ifMatch = req.headers["if-match"]
      if (typeof ifMatch === "string" && existing && existing.rev !== ifMatch) {
        res.writeHead(409, { "Content-Type": "application/json" })
        res.end(
          JSON.stringify({
            reason: `revision mismatch: expected ${ifMatch}, board holds ${existing.rev}`,
            boardRev: existing.rev,
            boardValue: existing.value,
          }),
        )
        return
      }
      const rev = `${state.revCounter++}-mock`
      const saved = { id, rev, value: body.value }
      map.set(id, saved)
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify(saved))
      return
    }
    res.writeHead(404)
    res.end()
  })

  return new Promise((resolveServer) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo
      resolveServer({
        url: `http://127.0.0.1:${addr.port}`,
        state,
        close: () => new Promise<void>((resolveClose) => server.close(() => resolveClose())),
      })
    })
  })
}

describe("Reqcoon offline cache, outbox, and auto-sync (SRQ-REQ-064) (WF-REQ-12)", () => {
  it("queues audits and tasks offline and overlays them in reqoncile-bridge without .reqoncile/ files", async () => {
    const workspace = makeTempDir("reqcoon-ws-")
    const cacheRoot = makeTempDir("reqcoon-cache-")
    const prevCacheDir = process.env[REQCOON_CACHE_DIR_ENV]
    const prevServiceUrl = process.env[REQCOON_SERVICE_URL_ENV]
    process.env[REQCOON_CACHE_DIR_ENV] = cacheRoot
    delete process.env[REQCOON_SERVICE_URL_ENV]

    try {
      const store = new CachedReqcoonStore({ workspaceRoot: workspace, cacheRoot })
      const auditRes = await store.recordAudits("reqoncile", [sampleAudit("SRQ-RCL-001", "aligned")])
      const taskRes = await store.recordTasks("reqoncile", [sampleTask("task-1", "SRQ-RCL-001")])

      assert.equal(auditRes.mode, "offline")
      assert.equal(auditRes.written, 1)
      assert.equal(taskRes.mode, "offline")
      assert.equal(taskRes.written, 1)

      const status = store.status()
      assert.equal(status.pending, 2)
      assert.equal(status.parked, 0)
      assert.equal(status.collections.audits.pendingOutbox, 1)
      assert.equal(status.collections.tasks.pendingOutbox, 1)

      // Store reads the offline cache + outbox overlay directly.
      const cachedAudits = store.readSystemAudits("reqoncile")
      const cachedTasks = store.readSystemTasks("reqoncile")
      assert.equal(cachedAudits.audits.length, 1)
      assert.equal(cachedAudits.audits[0]?.srq, "SRQ-RCL-001")
      assert.equal(cachedTasks.tasks.length, 1)
      assert.equal(cachedTasks.tasks[0]?.id, "task-1")
    } finally {
      if (prevCacheDir === undefined) delete process.env[REQCOON_CACHE_DIR_ENV]
      else process.env[REQCOON_CACHE_DIR_ENV] = prevCacheDir
      if (prevServiceUrl === undefined) delete process.env[REQCOON_SERVICE_URL_ENV]
      else process.env[REQCOON_SERVICE_URL_ENV] = prevServiceUrl
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("replays pending outbox automatically on reconnect and populates the local snapshot", async () => {
    const workspace = makeTempDir("reqcoon-ws-sync-")
    const cacheRoot = makeTempDir("reqcoon-cache-sync-")
    const mock = await startMockReqcoonService()

    try {
      // 1. Write while board is unreachable (closed port).
      const offlineStore = new CachedReqcoonStore({
        workspaceRoot: workspace,
        cacheRoot,
        serviceUrl: "http://127.0.0.1:1",
        timeoutMs: 300,
      })
      const rec = await offlineStore.recordAudits("reqcoon", [
        sampleAudit("SRQ-REQ-001", "aligned"),
        sampleAudit("SRQ-REQ-004", "drifted"),
      ])
      assert.equal(rec.mode, "offline")
      assert.equal(offlineStore.status().pending, 2)

      // 2. Reconnect to the live mock service using the same checkout outbox.
      const onlineStore = new CachedReqcoonStore({
        workspaceRoot: workspace,
        cacheRoot,
        serviceUrl: mock.url,
      })
      const syncReport = await onlineStore.tryAutoSync()
      assert.ok(syncReport, "expected auto-sync to succeed when board is reachable")
      assert.equal(syncReport.reachable, true)
      assert.equal(syncReport.pending, 0)
      assert.equal(syncReport.parked, 0)
      assert.equal(syncReport.outcomes.filter((o) => o.state === "written").length, 2)

      // Board now holds both audits.
      assert.equal(mock.state.records.get("audits")?.size, 2)

      // Snapshot now holds both audits locally too.
      const cached = onlineStore.readSystemAudits("reqcoon")
      assert.equal(cached.pendingCount, 0)
      assert.equal(cached.audits.length, 2)
    } finally {
      await mock.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("parks a mutable review conflict instead of overwriting silently on reconnect", async () => {
    const workspace = makeTempDir("reqcoon-ws-conflict-")
    const cacheRoot = makeTempDir("reqcoon-cache-conflict-")
    const mock = await startMockReqcoonService()

    try {
      const store = new CachedReqcoonStore({
        workspaceRoot: workspace,
        cacheRoot,
        serviceUrl: mock.url,
      })

      // Seed rev 1 on board and pull into snapshot.
      const reviewV1: HumanReviewRecord = {
        srq: "SRQ-REQ-020",
        status: "fulfilled",
        reviewedAt: "2026-12-01T10:00:00.000Z",
        reviewer: "operator",
        srqHash: "a",
        implHash: "b",
        testHash: "c",
        docHash: "d",
      }
      await store.recordReview("reqcoon", reviewV1)
      const firstSync = await store.sync()
      assert.equal(firstSync.reachable, true)

      // Simulate another session updating the review on the remote server to rev 2.
      const boardReviewV2: HumanReviewRecord = { ...reviewV1, status: "violated", note: "board update" }
      mock.state.records.get("reviews")?.set("reqcoon::SRQ-REQ-020", {
        id: "reqcoon::SRQ-REQ-020",
        rev: "99-board",
        value: { systemId: "reqcoon", review: boardReviewV2 },
      })

      // Offline edit based on rev 1.
      const offlineStore = new CachedReqcoonStore({
        workspaceRoot: workspace,
        cacheRoot,
        serviceUrl: "http://127.0.0.1:1",
        timeoutMs: 300,
      })
      // Copy snapshot rev 1 into the offline store's snapshot so the outbox records base = rev 1.
      const rev1 = store.snapshot.readDocs("reviews").get("reqcoon::SRQ-REQ-020")?.rev
      assert.ok(rev1)
      offlineStore.snapshot.putDoc("reviews", "reqcoon::SRQ-REQ-020", { systemId: "reqcoon", review: reviewV1 }, rev1)

      const offlineEdit: HumanReviewRecord = { ...reviewV1, note: "offline edit" }
      const queued = await offlineStore.recordReview("reqcoon", offlineEdit)
      assert.equal(queued.mode, "offline")

      // Reconnect and sync: conflict must be parked with both versions.
      const syncReport = await store.sync()
      assert.equal(syncReport.parked, 1)
      assert.equal(syncReport.outcomes[0]?.state, "parked")
      const parked = store.outbox.parked()
      assert.equal(parked.length, 1)
      assert.equal(parked[0]?.conflict?.boardRev, "99-board")
      assert.ok(parked[0]?.conflict?.boardValue)
      assert.ok(parked[0]?.conflict?.refusedValue)
    } finally {
      await mock.close()
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("supports CLI record-audit, cache-status, and sync --dry-run offline", async () => {
    const workspace = makeTempDir("reqcoon-ws-cli-")
    const cacheRoot = makeTempDir("reqcoon-cache-cli-")
    const auditsFile = join(workspace, "audits.json")
    writeFileSync(
      auditsFile,
      JSON.stringify({ system: "demo", audits: [sampleAudit("SRQ-DEM-001", "aligned")] }),
      "utf8",
    )

    const prevCacheDir = process.env[REQCOON_CACHE_DIR_ENV]
    const prevServiceUrl = process.env[REQCOON_SERVICE_URL_ENV]
    process.env[REQCOON_CACHE_DIR_ENV] = cacheRoot
    delete process.env[REQCOON_SERVICE_URL_ENV]

    try {
      const code1 = await runCli([
        "record-audit",
        "--root",
        workspace,
        "--system",
        "demo",
        "--audits-file",
        auditsFile,
        "--json",
      ])
      assert.equal(code1, 0)

      const code2 = await runCli(["cache-status", "--root", workspace, "--json"])
      assert.equal(code2, 0)

      const code3 = await runCli(["sync", "--root", workspace, "--dry-run", "--json"])
      assert.equal(code3, 0)

      const store = new CachedReqcoonStore({ workspaceRoot: workspace, cacheRoot })
      const data = store.readSystemAudits("demo")
      assert.equal(data.audits.length, 1)
      assert.equal(data.audits[0]?.srq, "SRQ-DEM-001")
    } finally {
      if (prevCacheDir === undefined) delete process.env[REQCOON_CACHE_DIR_ENV]
      else process.env[REQCOON_CACHE_DIR_ENV] = prevCacheDir
      if (prevServiceUrl === undefined) delete process.env[REQCOON_SERVICE_URL_ENV]
      else process.env[REQCOON_SERVICE_URL_ENV] = prevServiceUrl
      rmSync(workspace, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("drains outboxes left behind by deleted worktrees when syncing from primary", async () => {
    const primary = makeTempDir("reqcoon-primary-")
    const worktree = makeTempDir("reqcoon-worktree-")
    const cacheRoot = makeTempDir("reqcoon-cache-multi-")
    const srv = await startMockReqcoonService()
    try {
      // Queue an audit in a separate worktree checkout while offline, then delete the worktree.
      const wtStore = new CachedReqcoonStore({ workspaceRoot: worktree, cacheRoot })
      await wtStore.recordAudits("demo", [sampleAudit("SRQ-DEM-099", "aligned")])
      rmSync(worktree, { recursive: true, force: true })

      // Primary checkout sees the pending write in status() and drains it on sync().
      const primaryStore = new CachedReqcoonStore({ workspaceRoot: primary, cacheRoot, serviceUrl: srv.url })
      assert.equal(primaryStore.status().pending, 1)
      const report = await primaryStore.sync()
      assert.equal(report.reachable, true)
      assert.equal(report.pending, 0)
      assert.equal(report.outcomes.filter((o) => o.state === "written").length, 1)
      assert.equal(srv.state.records.get("audits")?.size, 1)
      assert.equal(primaryStore.status().pending, 0)
    } finally {
      await srv.close()
      rmSync(primary, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("sweeps dead-PID orphan .tmp-* files on writeJsonAtomic while sparing live PIDs", () => {
    const dir = makeTempDir("reqcoon-orphan-tmp-")
    try {
      const target = join(dir, "records.json")
      const deadOrphan = `${target}.tmp-9999999-1700000000-dead01`
      const liveOrphan = `${target}.tmp-${process.pid}-1700000000-live01`
      writeFileSync(deadOrphan, '{"partial":true}')
      writeFileSync(liveOrphan, '{"inProgress":true}')

      writeJsonAtomic(target, { ok: true })
      assert.equal(existsSync(target), true)
      assert.equal(existsSync(deadOrphan), false)
      assert.equal(existsSync(liveOrphan), true)

      const removed = sweepOrphanTempFiles(target, { isAlive: () => false })
      assert.equal(removed, 1)
      assert.equal(existsSync(liveOrphan), false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
