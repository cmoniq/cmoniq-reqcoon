import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import type { ReqoncileAuditRecord } from "../src/core/types.js"
import { CachedReqcoonStore } from "../src/store/index.js"
import { tryAcquireSyncLock } from "../src/store/offline/sync-lock.js"

/** Create an isolated temporary directory for one parity test. */
function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

/** Minimal audit fixture for cross-worktree and auto-sync tests. */
function sampleAudit(srq: string, verdict: "aligned" | "drifted" = "aligned"): ReqoncileAuditRecord {
  return {
    srq,
    verdict,
    confidence: 95,
    differences: [],
    auditedAt: "2026-12-04T12:00:00.000Z",
    agent: "reqoncile-dry",
    reasoning: "verified",
    srqHash: "h1",
    implHash: "h2",
    testHash: "h3",
    docHash: "h4",
  }
}

/** Lightweight mock HTTP record service for verifying auto-sync replay. */
function startMockService(): Promise<{ url: string; stored: Map<string, unknown>; close: () => Promise<void> }> {
  const stored = new Map<string, unknown>()
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1")
    const parts = url.pathname.split("/").filter(Boolean)
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "records") {
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({ records: [] }))
      return
    }
    if (req.method === "PUT" && parts[0] === "api" && parts[1] === "records" && parts[2] && parts[3]) {
      const id = decodeURIComponent(parts[3])
      let raw = ""
      req.on("data", (chunk) => (raw += chunk))
      req.on("end", () => {
        const body = JSON.parse(raw) as { value: unknown }
        stored.set(id, body.value)
        res.writeHead(200, { "content-type": "application/json" })
        res.end(JSON.stringify({ id, rev: "1-abc", value: body.value }))
      })
      return
    }
    res.writeHead(404)
    res.end()
  })
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        stored,
        close: () => new Promise<void>((done) => server.close(() => done())),
      })
    })
  })
}

describe("Reqcoon offline parity with rattorney (shared outbox + sync lock) (WF-REQ-12)", () => {
  it("shares queued audits and tasks immediately across worktrees without duplicates", async () => {
    const wt1 = makeTempDir("reqcoon-wt1-")
    const wt2 = makeTempDir("reqcoon-wt2-")
    const cacheRoot = makeTempDir("reqcoon-shared-cache-")
    try {
      const store1 = new CachedReqcoonStore({ workspaceRoot: wt1, cacheRoot })
      const store2 = new CachedReqcoonStore({ workspaceRoot: wt2, cacheRoot })

      await store1.recordAudits("demo", [sampleAudit("SRQ-DEM-100", "drifted")])
      // Worktree 2 sees worktree 1's offline audit immediately through the shared outbox.
      const seenByWt2 = store2.readSystemAudits("demo")
      assert.equal(seenByWt2.audits.length, 1)
      assert.equal(seenByWt2.audits[0]?.verdict, "drifted")

      // Updating the same SRQ from worktree 2 replaces the single shared outbox file in place.
      await store2.recordAudits("demo", [sampleAudit("SRQ-DEM-100", "aligned")])
      assert.equal(store1.readSystemAudits("demo").audits[0]?.verdict, "aligned")
      assert.equal(store1.status().pending, 1)
    } finally {
      rmSync(wt1, { recursive: true, force: true })
      rmSync(wt2, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("honors .sync.lock in tryAutoSync to prevent concurrent double-replay", async () => {
    const wt = makeTempDir("reqcoon-lock-wt-")
    const cacheRoot = makeTempDir("reqcoon-lock-cache-")
    const srv = await startMockService()
    try {
      const offline = new CachedReqcoonStore({ workspaceRoot: wt, cacheRoot, serviceUrl: srv.url })
      // Queue directly into outbox as if written while offline.
      const disconnected = new CachedReqcoonStore({ workspaceRoot: wt, cacheRoot })
      await disconnected.recordAudits("demo", [sampleAudit("SRQ-DEM-200", "aligned")])

      const release = tryAcquireSyncLock(offline.layout.snapshotDir)
      assert.ok(release, "lock acquired")
      assert.equal(await offline.tryAutoSync(), undefined, "auto-sync skips while locked")
      assert.equal(srv.stored.size, 0)

      release()
      const report = await offline.tryAutoSync()
      assert.equal(report?.reachable, true)
      assert.equal(report?.pending, 0)
      assert.equal(srv.stored.size, 1)
    } finally {
      await srv.close()
      rmSync(wt, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })
})
