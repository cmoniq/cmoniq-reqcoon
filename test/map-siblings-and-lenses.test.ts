import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type Server } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, it } from "node:test"
import { createPublicMap, mountMap, type LayerSnapshot } from "@cmoniq/cmoniq-map"
import { parseHTML } from "linkedom"
import { buildWorkflowMapLayer, startCockpitServer } from "../src/index.js"
import type { WorkspaceAlignmentReport } from "../src/core/report-types.js"
import {
  ACTIVITY_LAYER_ENDPOINT,
  ACTIVITY_LAYER_ID,
  fetchTracehoundActivityLayer,
  fetchWotterHealthLayer,
  HEALTH_LAYER_ENDPOINT,
  HEALTH_LAYER_ID,
  resolveTracehoundActivitySource,
  resolveWotterUiUrl,
} from "../src/ui/map-siblings.js"

const tempDirs: string[] = []
function makeTempDir(prefix = "reqcoon-siblings-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function writeToolsRegistry(homeDir: string, tools: Record<string, unknown>): NodeJS.ProcessEnv {
  const cfgDir = join(homeDir, ".config", "cmoniq")
  mkdirSync(cfgDir, { recursive: true })
  const toolsPath = join(cfgDir, "cmoniq-tools.json")
  writeFileSync(toolsPath, JSON.stringify({ version: 1, tools }), "utf8")
  return {
    ...process.env,
    HOME: homeDir,
    XDG_CONFIG_HOME: join(homeDir, ".config"),
    XDG_STATE_HOME: join(homeDir, ".local", "state"),
    CMONIQ_TOOLS_FILE: toolsPath,
  }
}

async function startStubServer(handler: (url: string) => { status: number; body: string }) {
  const server: Server = createServer((req, res) => {
    const out = handler(req.url ?? "/")
    res.writeHead(out.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" })
    res.end(out.body)
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => resolve())
  })
  const addr = server.address()
  const port = typeof addr === "object" && addr ? addr.port : 0
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}

describe("reqcoon Workflows edge-lens emission and symmetric sibling map layers (t-e49c18) (WF-REQ-04)", () => {
  it("emits LayerDetail.lens for workflows with Connections and top-level lenses for cross-tool workspace projects", () => {
    const report = {
      generatedAt: "2026-12-30T23:00:00.000Z",
      systems: [
        {
          id: "wotter",
          workflows: [
            {
              id: "WF-WOT-03",
              prefix: "WOT",
              title: "Explore shared System Map",
              kind: "ui",
              file: "WORKFLOWS.md",
              startLine: 1,
              endLine: 15,
              workflowHash: "aaa",
              tracesTo: ["UC-WOT-001"],
              actorSurfaces: "Operator",
              trigger: "Open /",
              interactionBudget: "1 click",
              successCriterion: "Map opens",
              proofs: [{ path: "test/shared-map.test.ts", exists: true, tagged: true }],
              connections: [
                { from: "user", to: "wotter", type: "http" },
                { from: "wotter", to: "reqcoon", type: "http" },
              ],
              steps: [],
              moments: [],
              recoveryBranches: [],
              hasStatechart: false,
              valid: true,
            },
            {
              id: "WF-WOT-04",
              prefix: "WOT",
              title: "Local-only check without map connections",
              kind: "cli",
              file: "WORKFLOWS.md",
              startLine: 20,
              endLine: 30,
              workflowHash: "bbb",
              tracesTo: [],
              actorSurfaces: "Operator",
              trigger: "Run",
              interactionBudget: "1 command",
              successCriterion: "Exit 0",
              proofs: [{ path: "test/shared-map.test.ts", exists: true, tagged: true }],
              connections: [],
              steps: [],
              moments: [],
              recoveryBranches: [],
              hasStatechart: false,
              valid: true,
            },
          ],
        },
        {
          id: "demo-workspace",
          workflows: [
            {
              id: "WF-WRK-01",
              prefix: "WRK",
              title: "End-to-end turn governance",
              kind: "agent",
              file: "WORKFLOWS.md",
              startLine: 1,
              endLine: 15,
              workflowHash: "ccc",
              tracesTo: [],
              actorSurfaces: "Agent",
              trigger: "User prompt",
              interactionBudget: "1 turn",
              successCriterion: "Validated",
              proofs: [{ path: "test/turn.test.ts", exists: true, tagged: true }],
              connections: [
                { from: "agents", to: "ide-adapter", type: "hook" },
                { from: "ide-adapter", to: "rattorney", type: "hook" },
              ],
              steps: [],
              moments: [],
              recoveryBranches: [],
              hasStatechart: false,
              valid: true,
            },
          ],
        },
      ],
    } as unknown as WorkspaceAlignmentReport

    const layer = buildWorkflowMapLayer(report, { reqcoonUiUrl: "http://127.0.0.1:4173" })
    const wotterEntry = layer.entries.find((e) => e.part === "wotter")
    assert.ok(wotterEntry)
    assert.deepEqual(wotterEntry.details?.[0]?.lens, {
      id: "wotter:WF-WOT-03",
      title: "WF-WOT-03 — Explore shared System Map",
      note: "ui workflow · 2 connections",
      edges: [
        { from: "user", to: "wotter", type: "http", step: "1" },
        { from: "wotter", to: "reqcoon", type: "http", step: "2" },
      ],
    })
    assert.equal(wotterEntry.details?.[1]?.lens, undefined, "workflow without Connections omits lens")
    assert.deepEqual(
      layer.lenses?.map((l) => l.id),
      ["demo-workspace:WF-WRK-01"],
      "non-part workspace project workflows are surfaced in top-level lenses[]",
    )

    // Mount into @cmoniq/cmoniq-map DOM and verify focusing WF-WOT-03 works alongside live Health badges
    const { window } = parseHTML("<!doctype html><html><body><div id='mount'></div></body></html>")
    const prevDoc = globalThis.document
    const prevWin = globalThis.window
    ;(globalThis as { document?: unknown }).document = window.document
    ;(globalThis as { window?: unknown }).window = window
    try {
      const mountEl = window.document.getElementById("mount")!
      const healthLayer: LayerSnapshot = {
        id: "wotter",
        name: "Health",
        status: "ready",
        entries: [{ part: "reqcoon", state: "attention", text: "Needs restart" }],
      }
      const ctrl = mountMap(mountEl, createPublicMap(), {
        initialLevel: "tools",
        initialLayers: [healthLayer, layer],
        activeLayers: ["wotter", "reqcoon-workflows"],
      })
      const wotterNode = mountEl.querySelector('.lc-map-node[data-part-id="wotter"]')!
      wotterNode.dispatchEvent(new window.Event("click", { bubbles: true }))
      const focusBtn = mountEl.querySelector('.lc-map-panel-layers button[data-lens="wotter:WF-WOT-03"]')!
      assert.ok(focusBtn, "Focus button for WF-WOT-03 must appear in side panel")
      focusBtn.dispatchEvent(new window.Event("click", { bubbles: true }))
      assert.equal(ctrl.getState().lens?.id, "wotter:WF-WOT-03")
      const reqBadge = mountEl.querySelector('.lc-map-node[data-part-id="reqcoon"] .lc-map-badge')!
      assert.equal(reqBadge.classList.contains("is-attention"), true, "Health badge remains live during workflow focus")
      ctrl.destroy()
    } finally {
      ;(globalThis as { document?: unknown }).document = prevDoc
      ;(globalThis as { window?: unknown }).window = prevWin
    }
  })

  it("resolves wotter Health and tracehound Activity (HTTP or CLI fallback) and fails closed on missing/disabled/stopped/timeout", async () => {
    const home = makeTempDir()
    assert.equal(resolveWotterUiUrl({ HOME: home, CMONIQ_TOOLS_FILE: join(home, "absent.json") }).ok, false)
    assert.equal(
      resolveWotterUiUrl(writeToolsRegistry(home, { wotter: { enabled: true, uiUrl: "http://192.0.2.5:4176" } })).ok,
      false,
    )
    assert.deepEqual(
      resolveWotterUiUrl(writeToolsRegistry(home, { wotter: { enabled: true, uiUrl: "http://127.0.0.1:4176/" } })),
      { ok: true, baseUrl: "http://127.0.0.1:4176" },
    )

    assert.equal(
      resolveTracehoundActivitySource(writeToolsRegistry(home, { wotter: { enabled: true } })).kind,
      "unavailable",
    )
    assert.equal(
      resolveTracehoundActivitySource(writeToolsRegistry(home, { tracehound: { enabled: false } })).kind,
      "unavailable",
    )
    assert.deepEqual(
      resolveTracehoundActivitySource(writeToolsRegistry(home, { tracehound: { enabled: true } })),
      { kind: "cli" },
    )
    assert.deepEqual(
      resolveTracehoundActivitySource(
        writeToolsRegistry(home, { "tracehound-pro": { enabled: true, uiUrl: "http://127.0.0.1:4178/" } }),
      ),
      { kind: "http", baseUrl: "http://127.0.0.1:4178" },
    )
    assert.equal(
      resolveTracehoundActivitySource(
        writeToolsRegistry(home, { "tracehound-pro": { enabled: true, uiUrl: "http://192.0.2.9:4178" } }),
      ).kind,
      "unavailable",
    )

    // Free tracehound CLI fallback succeeds cleanly
    const cliEnv = writeToolsRegistry(home, { tracehound: { enabled: true } })
    const cliSnap = await fetchTracehoundActivityLayer({
      env: cliEnv,
      runTracehoundCli: async () => ({
        ok: true,
        stdout: JSON.stringify({
          id: "tracehound",
          name: "Activity",
          status: "ready",
          entries: [{ part: "reqcoon", state: "ok", text: "2 runs, 0 errors in 24h" }],
          connections: [{ from: "reqcoon", to: "rattorney", type: "http", state: "ok", text: "Recorded in 24h" }],
        }),
      }),
    })
    assert.equal(cliSnap.status, "ready")
    assert.equal(cliSnap.entries[0]?.part, "reqcoon")
    assert.equal(cliSnap.connections?.length, 1)

    // CLI timeout fails closed to unavailable
    const cliTimedOut = await fetchTracehoundActivityLayer({
      env: cliEnv,
      timeoutMs: 50,
      runTracehoundCli: async () => ({ ok: false, stdout: "", timedOut: true }),
    })
    assert.equal(cliTimedOut.status, "unavailable")
    assert.deepEqual(cliTimedOut.entries, [])
    assert.match(cliTimedOut.reason ?? "", /timed out after 50 ms/i)

    // wotter HTTP timeout fails closed to unavailable
    const wotterEnv = writeToolsRegistry(home, { wotter: { enabled: true, uiUrl: "http://127.0.0.1:4176" } })
    const healthTimeout = await fetchWotterHealthLayer({
      env: wotterEnv,
      timeoutMs: 30,
      fetchImpl: ((_url: string | URL, init?: RequestInit) =>
        new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted")
            err.name = "AbortError"
            rej(err)
          })
        })) as unknown as typeof fetch,
    })
    assert.equal(healthTimeout.status, "unavailable")
    assert.deepEqual(healthTimeout.entries, [])
  })

  it("proxies /api/map/layers/health and /api/map/layers/activity in reqcoon server and transitions to 503 when siblings stop", async () => {
    const stubWotter = await startStubServer(() => ({
      status: 200,
      body: JSON.stringify({
        id: HEALTH_LAYER_ID,
        name: "Health",
        status: "ready",
        entries: [{ part: "reqcoon", state: "ok", text: "current", link: "#target=reqcoon" }],
      }),
    }))
    const stubTracehound = await startStubServer(() => ({
      status: 200,
      body: JSON.stringify({
        id: ACTIVITY_LAYER_ID,
        name: "Activity",
        status: "ready",
        entries: [{ part: "reqcoon", state: "attention", text: "3 runs, 1 error (from older build)", link: "#view=inbox&program=reqcoon" }],
        connections: [{ from: "reqcoon", to: "wotter", type: "http", state: "ok", text: "Recorded in 24h" }],
      }),
    }))

    const root = makeTempDir("reqcoon-sym-ws-")
    const home = makeTempDir("reqcoon-sym-home-")
    const env = writeToolsRegistry(home, {
      reqcoon: { enabled: true },
      wotter: { enabled: true, uiUrl: stubWotter.url },
      "tracehound-pro": { enabled: true, uiUrl: stubTracehound.url },
    })

    const server = await startCockpitServer({
      workspaceRoot: root,
      manifestPaths: [],
      port: 0,
      accessDirectory: join(home, "no-access"),
      recordsEndpoint: "",
      env,
    })
    try {
      const healthRes = await fetch(`${server.url}${HEALTH_LAYER_ENDPOINT}`)
      assert.equal(healthRes.status, 200)
      const health = (await healthRes.json()) as LayerSnapshot
      assert.equal(health.status, "ready")
      assert.equal(health.entries[0]?.link, `${stubWotter.url}/#target=reqcoon`)

      const actRes = await fetch(`${server.url}${ACTIVITY_LAYER_ENDPOINT}`)
      assert.equal(actRes.status, 200)
      const act = (await actRes.json()) as LayerSnapshot
      assert.equal(act.status, "ready")
      assert.equal(act.entries[0]?.link, `${stubTracehound.url}/#view=inbox&program=reqcoon`)
      assert.equal(act.connections?.length, 1)

      for (const route of [HEALTH_LAYER_ENDPOINT, ACTIVITY_LAYER_ENDPOINT]) {
        const bad = await fetch(`${server.url}${route}`, { method: "POST" })
        assert.equal(bad.status, 405)
      }

      // Stop both sibling servers -> reqcoon honestly returns 503 unavailable with empty entries
      await Promise.all([stubWotter.close(), stubTracehound.close()])
      const downHealth = await fetch(`${server.url}${HEALTH_LAYER_ENDPOINT}`)
      assert.equal(downHealth.status, 503)
      const downHealthSnap = (await downHealth.json()) as LayerSnapshot
      assert.equal(downHealthSnap.status, "unavailable")
      assert.deepEqual(downHealthSnap.entries, [])

      const downAct = await fetch(`${server.url}${ACTIVITY_LAYER_ENDPOINT}`)
      assert.equal(downAct.status, 503)
      const downActSnap = (await downAct.json()) as LayerSnapshot
      assert.equal(downActSnap.status, "unavailable")
      assert.deepEqual(downActSnap.entries, [])
    } finally {
      await stubWotter.close()
      await stubTracehound.close()
      await server.close()
    }
  })
})
