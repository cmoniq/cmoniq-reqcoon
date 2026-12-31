import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import vm from "node:vm"
import { setCmoniqToolUi } from "@cmoniq/cmoniq-config"
import { parseHTML } from "linkedom"
import { handleMcpMessage } from "../src/bridge/mcp-server.js"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { SCRIPT_DEEP_LINK } from "../src/ui/page/script/deep-link.js"
import { emptyWorkspace, recordsOf } from "./bridge-fixture.js"
import { makeReviewWorkspace } from "./review-workspace.js"

function makePaneDeepLinkSandbox(opts: { href: string; innerWidth: number }) {
  const url = new URL(opts.href)
  const opened: Array<{ kind: string; sysId: string; id: string; dockPane: boolean }> = []
  const attrs = new Map<string, string>()
  const openFullBtn = { href: "" }
  const report = {
    systems: [
      {
        id: "rattorney",
        visions: [],
        prqs: [],
        unattachedUcs: [],
        srqs: [{ id: "SRQ-RAT-014", requirement: "Compact task listings" }],
      },
    ],
  }
  const sandbox: Record<string, unknown> = {
    URL,
    URLSearchParams,
    report,
    selectedSystemId: "rattorney",
    inspectedSystemId: "rattorney",
    selectedNode: null,
    camFocusKey: null,
    window: {
      innerWidth: opts.innerWidth,
      location: { href: url.href, search: url.search, hash: url.hash },
    },
    document: {
      documentElement: {
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        removeAttribute: (k: string) => attrs.delete(k),
      },
      getElementById: (id: string) => (id === "openFullBtn" ? openFullBtn : null),
    },
    history: { replaceState: () => {} },
    renderAll: () => {},
    frameCameraOn: () => {},
    openEntityWindow: (
      kind: string,
      sys: { id: string },
      id: string,
      _toggle: boolean,
      winOpts?: { dockPane?: boolean },
    ) => {
      opened.push({ kind, sysId: sys.id, id, dockPane: Boolean(winOpts?.dockPane) })
    },
    toast: () => {},
  }
  vm.runInNewContext(SCRIPT_DEEP_LINK, sandbox)
  return { sandbox, opened, attrs, openFullBtn }
}

test("reqcoon #node= deep link docks inspector on ?embed=pane and <760px, floats at 1280px (WF-REQ-01)", () => {
  const pane = makePaneDeepLinkSandbox({
    href: "http://127.0.0.1:4173/?embed=pane#project=rattorney&node=SRQ-RAT-014",
    innerWidth: 520,
  })
  assert.equal((pane.sandbox.applyCockpitDeepLink as () => boolean)(), true)
  assert.equal(pane.attrs.get("data-embed"), "pane")
  assert.equal(pane.openFullBtn.href, "http://127.0.0.1:4173/#project=rattorney&node=SRQ-RAT-014")
  assert.deepEqual(pane.opened, [{ kind: "SRQ", sysId: "rattorney", id: "SRQ-RAT-014", dockPane: true }])

  const narrow = makePaneDeepLinkSandbox({
    href: "http://127.0.0.1:4173/#project=rattorney&node=SRQ-RAT-014",
    innerWidth: 640,
  })
  assert.equal((narrow.sandbox.applyCockpitDeepLink as () => boolean)(), true)
  assert.equal(narrow.attrs.get("data-embed"), undefined)
  assert.deepEqual(narrow.opened, [{ kind: "SRQ", sysId: "rattorney", id: "SRQ-RAT-014", dockPane: true }])

  const desktop = makePaneDeepLinkSandbox({
    href: "http://127.0.0.1:4173/#project=rattorney&node=SRQ-RAT-014",
    innerWidth: 1280,
  })
  assert.equal((desktop.sandbox.applyCockpitDeepLink as () => boolean)(), true)
  assert.deepEqual(desktop.opened, [{ kind: "SRQ", sysId: "rattorney", id: "SRQ-RAT-014", dockPane: false }])
})

test("rendered reqcoon HTML includes Open full pane link, Show graph canvas button, and lineage breadcrumb in detail template", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir), { liveMode: true, csrfToken: "tok" })
    const { document } = parseHTML(html)
    const openFull = document.getElementById("openFullBtn")
    assert.ok(openFull)
    assert.ok(openFull.classList.contains("lc-pane-only"))
    const infoBtn = document.getElementById("infoBtn")
    assert.ok(infoBtn?.classList.contains("lc-pane-hide"))

    const tpl = document.getElementById("floatWinTemplate") as unknown as { content: { querySelector: (s: string) => Element | null } } | null
    assert.ok(tpl)
    const showGraph = tpl.content.querySelector(".float-win-show-graph")
    assert.ok(showGraph)
    assert.equal(showGraph.textContent?.trim(), "Show graph canvas")
    const lineage = tpl.content.querySelector(".float-win-lineage")
    assert.ok(lineage)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("reqcoon MCP reqcoon_show, reqcoon_check_drift, and reqcoon_list_gaps attach uiLink when registered and omit when absent", () => {
  const ws = emptyWorkspace()
  const toolsDir = mkdtempSync(join(tmpdir(), "reqcoon-uilink-"))
  const toolsFile = join(toolsDir, "cmoniq-tools.json")
  const registeredEnv = { ...process.env, CMONIQ_TOOLS_FILE: toolsFile }
  const unregisteredEnv = { ...process.env, CMONIQ_TOOLS_FILE: join(toolsDir, "missing.json") }
  setCmoniqToolUi(toolsFile, "reqcoon", {
    uiUrl: "http://127.0.0.1:4173/",
    uiLabel: "Reqcoon",
    uiHealthPath: "/healthz",
  })

  try {
    const records = recordsOf()

    const showResp = handleMcpMessage(
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "reqcoon_show", arguments: { ids: ["SRQ-PA-003"] } } },
      { workspaceRoot: ws, records, allowProjects: ["maple"], env: registeredEnv },
    )
    const showPayload = JSON.parse((showResp?.result as { content: Array<{ text: string }> }).content[0]!.text) as {
      requirements: Array<{ id: string; uiLink?: { tool: string; url: string; moment?: string } }>
    }
    assert.equal(showPayload.requirements[0]?.uiLink?.tool, "reqcoon")
    assert.equal(showPayload.requirements[0]?.uiLink?.moment, "requirement-review")
    assert.equal(
      showPayload.requirements[0]?.uiLink?.url,
      "http://127.0.0.1:4173/?embed=pane#project=maple&node=SRQ-PA-003",
    )

    const driftResp = handleMcpMessage(
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "reqcoon_check_drift", arguments: { projects: ["maple"] } } },
      { workspaceRoot: ws, records, allowProjects: ["maple"], env: registeredEnv },
    )
    const driftPayload = JSON.parse((driftResp?.result as { content: Array<{ text: string }> }).content[0]!.text) as {
      differences: Array<{ requirement: string; uiLink?: { tool: string; url: string; moment?: string } }>
    }
    assert.equal(driftPayload.differences[0]?.uiLink?.tool, "reqcoon")
    assert.equal(driftPayload.differences[0]?.uiLink?.moment, "requirement-drift")
    assert.equal(
      driftPayload.differences[0]?.uiLink?.url,
      "http://127.0.0.1:4173/?embed=pane#project=maple&node=SRQ-PA-003",
    )

    const gapsResp = handleMcpMessage(
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "reqcoon_list_gaps", arguments: { project: "maple", filter: "drifted" } } },
      { workspaceRoot: ws, records, allowProjects: ["maple"], env: registeredEnv },
    )
    const gapsPayload = JSON.parse((gapsResp?.result as { content: Array<{ text: string }> }).content[0]!.text) as {
      gaps: Array<{ id: string; uiLink?: { tool: string; url: string; moment?: string } }>
    }
    assert.equal(gapsPayload.gaps[0]?.uiLink?.tool, "reqcoon")
    assert.equal(gapsPayload.gaps[0]?.uiLink?.moment, "requirement-gap")
    assert.equal(
      gapsPayload.gaps[0]?.uiLink?.url,
      "http://127.0.0.1:4173/?embed=pane#project=maple&node=SRQ-PA-003",
    )

    // Omitted when reqcoon uiUrl is not registered
    const unregShow = handleMcpMessage(
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "reqcoon_show", arguments: { ids: ["SRQ-PA-003"] } } },
      { workspaceRoot: ws, records, allowProjects: ["maple"], env: unregisteredEnv },
    )
    const unregPayload = JSON.parse((unregShow?.result as { content: Array<{ text: string }> }).content[0]!.text) as {
      requirements: Array<{ uiLink?: unknown }>
    }
    assert.equal(unregPayload.requirements[0]?.uiLink, undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
    rmSync(toolsDir, { recursive: true, force: true })
  }
})
