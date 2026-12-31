import assert from "node:assert/strict"
import { createServer } from "node:http"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import vm from "node:vm"
import { setCmoniqToolUi } from "@cmoniq/cmoniq-config"
import { loadWorkspaceRattorneyConfig } from "../src/core/rattorney-config.js"
import { SCRIPT_DEEP_LINK } from "../src/ui/page/script/deep-link.js"
import { SCRIPT_PANELS } from "../src/ui/page/script/panels.js"
import { startCockpitServer } from "../src/ui/server.js"

function makeDeepLinkSandbox(hash: string) {
  const opened: Array<{ kind: string; sysId: string; id: string }> = []
  const toasts: Array<{ msg: string; isError: boolean }> = []
  const framed: string[] = []
  let rendered = 0

  const report = {
    systems: [
      {
        id: "rattorney",
        visions: [{ id: "VIS-RAT-001", title: "Vision" }],
        prqs: [
          {
            id: "PRQ-RAT-002",
            title: "Task board",
            epics: [
              {
                id: "EPI-RAT-001",
                title: "UI",
                ucs: [{ id: "UC-RAT-002", title: "Overview" }],
              },
            ],
          },
        ],
        unattachedUcs: [],
        srqs: [{ id: "SRQ-RAT-014", requirement: "Compact task listings" }],
      },
      {
        id: "demo-workspace",
        visions: [],
        prqs: [],
        unattachedUcs: [],
        srqs: [{ id: "SRQ-HRN-136", requirement: "Shared UI components" }],
      },
    ],
  }

  const sandbox: Record<string, unknown> = {
    URLSearchParams,
    report,
    selectedSystemId: "rattorney",
    inspectedSystemId: "rattorney",
    selectedNode: null,
    camFocusKey: null,
    window: { location: { hash } },
    history: { replaceState: () => {} },
    renderAll: () => {
      rendered += 1
    },
    frameCameraOn: (key: string) => {
      framed.push(key)
    },
    openEntityWindow: (kind: string, sys: { id: string }, id: string) => {
      opened.push({ kind, sysId: sys.id, id })
    },
    toast: (msg: string, isError = false) => {
      toasts.push({ msg, isError })
    },
  }
  vm.runInNewContext(SCRIPT_DEEP_LINK, sandbox)
  return { sandbox, opened, toasts, framed, getRendered: () => rendered }
}

test("applyCockpitDeepLink resolves #project=&node= and cross-project #node= hashes (WF-REQ-01)", () => {
  const direct = makeDeepLinkSandbox("#project=rattorney&node=SRQ-RAT-014")
  assert.equal((direct.sandbox.applyCockpitDeepLink as () => boolean)(), true)
  assert.equal(direct.sandbox.selectedSystemId, "rattorney")
  assert.deepEqual(JSON.parse(JSON.stringify(direct.sandbox.selectedNode)), {
    kind: "SRQ",
    id: "SRQ-RAT-014",
    graphKey: "SRQ:SRQ-RAT-014",
  })
  assert.deepEqual(direct.opened, [{ kind: "SRQ", sysId: "rattorney", id: "SRQ-RAT-014" }])
  assert.deepEqual(direct.framed, ["SRQ:SRQ-RAT-014"])

  // Node owned by another project than the hinted project still resolves cleanly
  const cross = makeDeepLinkSandbox("#project=rattorney&node=SRQ-HRN-136")
  assert.equal((cross.sandbox.applyCockpitDeepLink as () => boolean)(), true)
  assert.equal(cross.sandbox.selectedSystemId, "demo-workspace")
  assert.deepEqual(cross.opened, [{ kind: "SRQ", sysId: "demo-workspace", id: "SRQ-HRN-136" }])

  // Unknown node shows an explicit error toast without throwing
  const missing = makeDeepLinkSandbox("#project=rattorney&node=SRQ-NOPE-999")
  assert.equal((missing.sandbox.applyCockpitDeepLink as () => boolean)(), false)
  assert.equal(missing.toasts.length, 1)
  assert.equal(missing.toasts[0]?.isError, true)
  assert.match(missing.toasts[0]?.msg ?? "", /SRQ-NOPE-999/)
})

test("rattorney panel links to project-filtered rattorney UI and rizzstructions session deep links", () => {
  const esc = (s: unknown) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  const sandbox: Record<string, unknown> = {
    URLSearchParams,
    esc,
    extVisible: { rattorney: true, reqoncile: true },
    report: { workspaceInstructions: { uiUrl: "http://127.0.0.1:4174" } },
    curSystem: () => ({ id: "rattorney", rattorney: { uiUrl: "http://127.0.0.1:4175" } }),
  }
  vm.runInNewContext(SCRIPT_PANELS, sandbox)
  const renderRattorneyPanel = sandbox.renderRattorneyPanel as (sys: unknown) => string
  const html = renderRattorneyPanel({
    id: "rattorney",
    rattorney: {
      uiUrl: "http://127.0.0.1:4175",
      activeCount: 1,
      requests: [
        {
          requestId: "req-1",
          session: "ses-abc",
          title: "Wire cockpit links",
          state: "working",
          prqs: [],
          ucs: [],
          srqs: ["SRQ-RAT-014"],
        },
      ],
    },
  })
  assert.ok(html.includes('href="http://127.0.0.1:4175/?project=rattorney"'))
  assert.ok(html.includes('href="http://127.0.0.1:4175/?q=ses-abc"'))
  assert.ok(html.includes('href="http://127.0.0.1:4174/#session=ses-abc"'))
})

test("loadWorkspaceRattorneyConfig falls back to cmoniq-tools.json uiUrl when workspace config omits it", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-tools-url-"))
  const toolsFile = join(dir, "cmoniq-tools.json")
  writeFileSync(
    toolsFile,
    JSON.stringify({ version: 1, tools: { rattorney: { uiUrl: "http://127.0.0.1:4175/" } } }),
    "utf8",
  )
  try {
    const cfg = loadWorkspaceRattorneyConfig(dir, {
      REQCOON_RATTORNEY_URL: "http://127.0.0.1:8787",
      REQCOON_RATTORNEY_READ_TOKEN: "tok",
      CMONIQ_TOOLS_FILE: toolsFile,
    })
    assert.equal(cfg?.uiUrl, "http://127.0.0.1:4175")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("reqcoon cockpit GET /api/cockpits dynamically expands and shrinks as sibling UIs start and stop", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-live-cockpits-"))
  mkdirSync(join(dir, ".reqcoon"), { recursive: true })
  const toolsFile = join(dir, "cmoniq-tools.json")
  const env = { ...process.env, CMONIQ_TOOLS_FILE: toolsFile }

  const sibling = createServer((req, res) => {
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ ok: true, service: "rattorney" }))
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolve) => sibling.listen(0, "127.0.0.1", () => resolve()))
  const closeSibling = async () => {
    if (!sibling.listening) return
    await new Promise<void>((resolve) => {
      sibling.closeAllConnections?.()
      sibling.close(() => resolve())
    })
  }
  let server: Awaited<ReturnType<typeof startCockpitServer>> | undefined

  try {
    const sibUrl = `http://127.0.0.1:${(sibling.address() as { port: number }).port}`
    server = await startCockpitServer({ workspaceRoot: dir, host: "127.0.0.1", port: 0, env })
    const empty = (await (await fetch(`${server.url}/api/cockpits?refresh=1`)).json()) as {
      available: Array<{ tool: string; label: string; url: string }>
    }
    assert.deepEqual(empty.available, [])

    setCmoniqToolUi(toolsFile, "rattorney", { uiUrl: sibUrl, uiLabel: "Rattorney", uiHealthPath: "/healthz" })
    const expanded = (await (await fetch(`${server.url}/api/cockpits?refresh=1`)).json()) as {
      available: Array<{ tool: string; label: string; url: string }>
    }
    assert.deepEqual(expanded.available, [{ tool: "rattorney", label: "Rattorney", url: sibUrl }])

    for (const lockupPath of ["/brands/lockup-rattorney-dark.svg", "/brands/lockup-rattorney-light.svg"]) {
      const lockupRes: Response = await fetch(`${server.url}${lockupPath}`)
      assert.equal(lockupRes.status, 200)
      assert.match(lockupRes.headers.get("content-type") ?? "", /image\/svg\+xml/)
      assert.match(await lockupRes.text(), /<svg\b/)
    }
    assert.equal((await fetch(`${server.url}/brands/lockup-nonexistent-dark.svg`)).status, 404)

    await closeSibling()
    const shrunk = (await (await fetch(`${server.url}/api/cockpits?refresh=1`)).json()) as {
      available: Array<{ tool: string; label: string; url: string }>
    }
    assert.deepEqual(shrunk.available, [])
  } finally {
    await closeSibling()
    await server?.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
