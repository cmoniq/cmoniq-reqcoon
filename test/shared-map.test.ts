import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { performance } from "node:perf_hooks"
import { afterEach, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { createPublicMap, mountMap, type LayerSnapshot, type MapDocument } from "@cmoniq/cmoniq-map"
import { parseHTML } from "linkedom"
import {
  buildRequirementsMapLayer,
  buildUnavailableRequirementsLayer,
  evaluateSystem,
  evaluateWorkspace,
  loadSystemManifest,
  renderCockpitHtml,
  REQUIREMENTS_LAYER_ENDPOINT,
  REQUIREMENTS_LAYER_ID,
  REQUIREMENTS_LAYER_NAME,
  startCockpitServer,
  summarizeProjectRequirementsForMap,
} from "../src/index.js"
import { expectedRecordId, type RecordsAuditReportRecord } from "../src/records/model.js"
import { openLocalRecords, readLocalRecords } from "../src/records/local-records.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import { buildReqcoonMapPayload } from "../src/ui/map-routes.js"
import { renderCockpitInDom } from "./dom.js"

const tempDirs: string[] = []
function makeTempDir(prefix = "reqcoon-shared-map-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function emptyRecords(): WorkspaceRecords {
  return {
    available: true,
    systemVersions: [],
    alignmentReviews: [],
    requirementReviews: [],
    auditReports: [],
    sessionAudits: [],
    testReports: [],
    releaseNotes: [],
    proposals: [],
    proposalDecisions: [],
  }
}

function makeInventedProjectWithCurrentAndOutdated(): {
  readonly root: string
  readonly records: WorkspaceRecords
} {
  const root = makeTempDir("reqcoon-invented-map-")
  const proj = join(root, "projects", "invented")
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(proj, ".specify", "intent"), { recursive: true })
  mkdirSync(join(proj, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(proj, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(proj, "src"), { recursive: true })
  mkdirSync(join(proj, "test"), { recursive: true })

  writeFileSync(join(proj, "src", "one.ts"), "export const one = 1\n", "utf8")
  writeFileSync(join(proj, "src", "two.ts"), "export const two = 2\n", "utf8")
  writeFileSync(join(proj, "test", "one.test.ts"), "export const t1 = true\n", "utf8")
  writeFileSync(join(proj, "test", "two.test.ts"), "export const t2 = true\n", "utf8")

  writeFileSync(join(proj, ".specify", "intent", "PRQ-INV-001.md"), "# PRQ-INV-001 — Invented intent\n", "utf8")
  writeFileSync(
    join(proj, ".specify", "use-cases", "UC-INV-001.md"),
    "# UC-INV-001 — Invented flow\n**Required by:** PRQ-INV-001\n",
    "utf8",
  )
  writeFileSync(
    join(proj, ".specify", "system-requirements", "invented.md"),
    [
      "# Invented Requirements",
      "",
      "| ID | Requirement | Verification | Serves | State |",
      "|---|---|---|---|---|",
      "| SRQ-INV-001 | First rule stays current. | Test — `test/one.test.ts` | UC-INV-001 | verified |",
      "| SRQ-INV-002 | Second rule becomes outdated after edit. | Test — `test/two.test.ts` | UC-INV-001 | verified |",
      "",
    ].join("\n"),
    "utf8",
  )
  writeFileSync(
    join(root, ".reqcoon", "projects", "invented.json"),
    JSON.stringify(
      {
        system: { id: "invented", name: "Invented", prefix: "INV", root: "../../projects/invented" },
        tests: { command: "npm test" },
        links: [
          { srq: "SRQ-INV-001", impl: ["src/one.ts"], unit_tests: ["test/one.test.ts"] },
          { srq: "SRQ-INV-002", impl: ["src/two.ts"], unit_tests: ["test/two.test.ts"] },
        ],
      },
      null,
      2,
    ),
    "utf8",
  )
  mkdirSync(join(root, ".reqcoon", "test-results"), { recursive: true })
  writeFileSync(
    join(root, ".reqcoon", "test-results", "invented.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        system: "invented",
        command: "npm test",
        status: "passed",
        generatedAt: "2026-12-30T10:00:00.000Z",
        cases: [
          { srq: "SRQ-INV-001", status: "passed", class: "unit_test" },
          { srq: "SRQ-INV-002", status: "passed", class: "unit_test" },
        ],
      },
      null,
      2,
    ),
    "utf8",
  )

  execFileSync("git", ["init", "-q"], { cwd: root })
  execFileSync("git", ["config", "user.email", "test-fixture"], { cwd: root })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: root })
  execFileSync("git", ["add", "."], { cwd: root })
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "initial"], { cwd: root })

  const versionRecord = buildSystemVersionSnapshot({
    system: "invented",
    repositories: [{ name: "ws", path: root, commit: "HEAD" }],
    manifestPath: ".reqcoon/projects/invented.json",
  })
  const nodes = versionRecord.snapshot!.nodes
  const nodeOf = (id: string) => {
    const found = nodes.find((n) => n.id === id || n.id.endsWith(`/${id}`))
    assert.ok(found, `snapshot must include ${id}`)
    return found
  }

  const auditOneBody = {
    schemaVersion: 1 as const,
    kind: "audit-report" as const,
    systemVersionId: versionRecord.id,
    startNode: "SRQ-INV-001",
    nodes: [
      { id: "SRQ-INV-001", kind: "requirement" as const, hash: nodeOf("SRQ-INV-001").hash },
      { id: "src/one.ts", kind: "implementation" as const, hash: nodeOf("src/one.ts").hash },
      { id: "test/one.test.ts", kind: "test" as const, hash: nodeOf("test/one.test.ts").hash },
    ],
    result: "aligned" as const,
    confidence: 95,
    evidence: "First requirement matches current code.",
    differences: [],
    auditor: "reqoncile",
    auditedAt: "2026-12-30T10:05:00.000Z",
  }
  const auditOne: RecordsAuditReportRecord = {
    id: expectedRecordId(auditOneBody),
    ...auditOneBody,
  }
  const auditTwoBody = {
    schemaVersion: 1 as const,
    kind: "audit-report" as const,
    systemVersionId: versionRecord.id,
    startNode: "SRQ-INV-002",
    nodes: [
      { id: "SRQ-INV-002", kind: "requirement" as const, hash: nodeOf("SRQ-INV-002").hash },
      { id: "src/two.ts", kind: "implementation" as const, hash: nodeOf("src/two.ts").hash },
      { id: "test/two.test.ts", kind: "test" as const, hash: nodeOf("test/two.test.ts").hash },
    ],
    result: "aligned" as const,
    confidence: 95,
    evidence: "Second requirement matched prior code.",
    differences: [],
    auditor: "reqoncile",
    auditedAt: "2026-12-30T10:05:00.000Z",
  }
  const auditTwo: RecordsAuditReportRecord = {
    id: expectedRecordId(auditTwoBody),
    ...auditTwoBody,
  }

  // Edit ONLY SRQ-INV-002's implementation so SRQ-INV-001 stays current and SRQ-INV-002 becomes outdated.
  writeFileSync(join(proj, "src", "two.ts"), "export const two = 200\n", "utf8")

  return {
    root,
    records: {
      ...emptyRecords(),
      systemVersions: [versionRecord],
      auditReports: [auditOne, auditTwo],
    },
  }
}

describe("Shared interface map and Requirements layer in reqcoon (WF-REQ-04)", () => {
  it("shows outdated checks ONLY in the side panel for an invented project with one current and one outdated requirement", () => {
    const { root, records } = makeInventedProjectWithCurrentAndOutdated()
    const report = evaluateWorkspace(root, undefined, undefined, records, { lightweight: true })
    const layer = buildRequirementsMapLayer(report)

    assert.equal(layer.id, REQUIREMENTS_LAYER_ID)
    assert.equal(layer.name, REQUIREMENTS_LAYER_NAME)
    assert.equal(layer.status, "ready")
    assert.equal(layer.entries.length, 1)

    const entry = layer.entries[0]!
    assert.equal(entry.part, "invented")
    // Both requirements have passing tests and neither is open or drifted: map badge stays ok!
    assert.equal(entry.state, "ok")
    assert.equal(entry.text, "2 of 2 proven")
    assert.equal(/outdated/i.test(entry.text), false, "top-level map text must not paint outdated")
    assert.equal(entry.link, "#project=invented")

    const details = entry.details ?? []
    assert.equal(details.length, 2)
    assert.deepEqual(details[0], {
      label: "Current checks",
      text: "1 of 2 current (1 aligned)",
      state: "ok",
    })
    assert.deepEqual(details[1], {
      label: "Outdated checks",
      text: "1 of 2 checks are outdated",
      state: "attention",
    })

    // Mount into @cmoniq/cmoniq-map DOM and prove outdated appears ONLY inside the side panel,
    // NEVER as an attention/failed badge on the map box.
    const { window } = parseHTML("<!doctype html><html><body><div id='mount'></div></body></html>")
    const prevDocument = globalThis.document
    const prevWindow = globalThis.window
    ;(globalThis as { document?: unknown }).document = window.document
    ;(globalThis as { window?: unknown }).window = window
    try {
      const base = createPublicMap()
      const customMap: MapDocument = {
        ...base,
        tools: {
          ...base.tools,
          components: [
            ...base.tools.components,
            { id: "invented", name: "Invented", scope: "personal" },
          ],
        },
      }
      const mountEl = window.document.getElementById("mount")!
      const ctrl = mountMap(mountEl, customMap, {
        initialLevel: "tools",
        initialLayers: [layer],
        activeLayers: [REQUIREMENTS_LAYER_ID],
      })

      const canvasNode = mountEl.querySelector('.lc-map-node[data-part-id="invented"]')
      assert.ok(canvasNode, "invented part must render on map canvas")
      const canvasBadge = canvasNode.querySelector(".lc-map-badge")
      assert.ok(canvasBadge, "invented part must carry its proven status badge on canvas")
      assert.equal(canvasBadge.classList.contains("is-ok"), true, "canvas badge must stay ok despite outdated audit")
      assert.equal(canvasBadge.classList.contains("is-attention"), false)
      assert.equal(/outdated/i.test(canvasNode.textContent ?? ""), false)

      // Open side panel for invented and assert BOTH current and outdated cases appear inside it.
      canvasNode.dispatchEvent(new window.Event("click", { bubbles: true }))
      const panel = mountEl.querySelector(".lc-map-panel")
      assert.ok(panel, "side panel element must exist")
      assert.ok(panel.classList.contains("is-open"), "side panel must open on part selection")
      const panelText = panel.textContent ?? ""
      assert.match(panelText, /Current checks — 1 of 2 current \(1 aligned\)/)
      assert.match(panelText, /Outdated checks — 1 of 2 checks are outdated/)
      ctrl.destroy()
    } finally {
      ;(globalThis as { document?: unknown }).document = prevDocument
      ;(globalThis as { window?: unknown }).window = prevWindow
    }
  })

  it("serves /api/map, /assets/cmoniq-map/*, /assets/brands/*, and /api/map/layers/requirements with private overlay isolation", async () => {
    const { root, records } = makeInventedProjectWithCurrentAndOutdated()
    const cleanHome = makeTempDir("reqcoon-map-home-")
    const privateMapPath = join(cleanHome, "private-map.json")
    writeFileSync(
      privateMapPath,
      JSON.stringify({
        tools: {
          components: [{ id: "invented", name: "Invented Private System", scope: "personal" }],
          interfaces: [{ from: "reqcoon", to: "invented", type: "file" }],
        },
      }),
      "utf8",
    )

    // Store records in workspace local `.reqcoon/records.db` so no-login local Cockpit serves them.
    const local = await openLocalRecords({ workspaceRoot: root, clientId: "recorder" })
    try {
      await local.service.putRecord(local.access, records.systemVersions[0]!)
    } finally {
      local.close()
    }
    const auditor = await openLocalRecords({ workspaceRoot: root, clientId: "reqoncile" })
    try {
      for (const audit of records.auditReports) {
        await auditor.service.putRecord(auditor.access, audit)
      }
    } finally {
      auditor.close()
    }

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: cleanHome,
      XDG_CONFIG_HOME: join(cleanHome, ".config"),
      CMONIQ_MAP_FILE: privateMapPath,
    }
    const server = await startCockpitServer({
      workspaceRoot: root,
      port: 0,
      accessDirectory: join(cleanHome, "no-access"),
      recordsEndpoint: "",
      env,
    })
    try {
      // GET /api/map merges public map + private overlay cleanly
      const mapRes = await fetch(`${server.url}/api/map`)
      assert.equal(mapRes.status, 200)
      const mapBody = (await mapRes.json()) as {
        map: MapDocument
        availableMarks: string[]
        hasPrivateOverlay: boolean
        privateMapError: string | null
        layers: Array<{ id: string; endpoint: string; defaultActive: boolean }>
      }
      assert.equal(mapBody.hasPrivateOverlay, true)
      assert.equal(mapBody.privateMapError, null)
      assert.ok(mapBody.map.tools.components.some((c) => c.id === "reqcoon"))
      assert.ok(mapBody.map.tools.components.some((c) => c.id === "invented"))
      assert.deepEqual(
        mapBody.layers.map((l) => ({ id: l.id, defaultActive: l.defaultActive })),
        [
          { id: "reqcoon", defaultActive: true },
          { id: "reqcoon-workflows", defaultActive: false },
          { id: "wotter", defaultActive: false },
          { id: "tracehound", defaultActive: false },
        ],
      )
      assert.equal(mapBody.layers[0]!.endpoint, REQUIREMENTS_LAYER_ENDPOINT)

      // Disallowed methods on map routes return 405
      const badMethod = await fetch(`${server.url}/api/map`, { method: "POST" })
      assert.equal(badMethod.status, 405)
      assert.equal(badMethod.headers.get("allow"), "GET, HEAD")
      const badLayerMethod = await fetch(`${server.url}${REQUIREMENTS_LAYER_ENDPOINT}`, { method: "POST" })
      assert.equal(badLayerMethod.status, 405)

      // Browser ESM library and brand mark assets serve cleanly and block traversal
      const jsRes = await fetch(`${server.url}/assets/cmoniq-map/index.js`)
      assert.equal(jsRes.status, 200)
      assert.match(jsRes.headers.get("content-type") ?? "", /javascript/)
      assert.match(await jsRes.text(), /mountMap/)
      const traversalRes = await fetch(`${server.url}/assets/cmoniq-map/..%2Fpackage.json`)
      assert.equal(traversalRes.status, 404)

      const markRes = await fetch(`${server.url}/assets/brands/mark-reqcoon.svg`)
      assert.equal(markRes.status, 200)
      assert.match(markRes.headers.get("content-type") ?? "", /svg/)
      assert.match(await markRes.text(), /<svg/)
      const missingMarkRes = await fetch(`${server.url}/assets/brands/mark-does-not-exist-xyz.svg`)
      assert.equal(missingMarkRes.status, 404)

      // GET /api/map/layers/requirements serves compact live Requirements layer
      const layerRes = await fetch(`${server.url}${REQUIREMENTS_LAYER_ENDPOINT}`)
      assert.equal(layerRes.status, 200)
      const layer = (await layerRes.json()) as LayerSnapshot
      assert.equal(layer.id, REQUIREMENTS_LAYER_ID)
      assert.equal(layer.status, "ready")
      const inv = layer.entries.find((e) => e.part === "invented")
      assert.ok(inv)
      assert.equal(inv.state, "ok")
      assert.equal(inv.text, "2 of 2 proven")
      assert.ok(inv.details?.some((d) => d.label === "Current checks" && d.text.includes("1 of 2 current")))
      assert.ok(inv.details?.some((d) => d.label === "Outdated checks" && d.text.includes("1 of 2 checks are outdated")))

      // Invalid private overlay reports error cleanly without leaking its contents
      writeFileSync(privateMapPath, "{ SECRET_HOST_TOKEN_SHOULD_NEVER_APPEAR", "utf8")
      const invalidPayload = buildReqcoonMapPayload({ workspaceRoot: root, env })
      assert.equal(invalidPayload.hasPrivateOverlay, false)
      assert.equal(invalidPayload.privateMapError, "invalid_json")
      assert.equal(JSON.stringify(invalidPayload).includes("SECRET_HOST_TOKEN_SHOULD_NEVER_APPEAR"), false)
    } finally {
      await server.close()
    }
  })

  it("renders valid Cockpit HTML with System Map view, valid JS syntax, unavailable layer helper, and deep-link toggle", () => {
    const unavailable = buildUnavailableRequirementsLayer("records offline")
    assert.equal(unavailable.status, "unavailable")
    assert.deepEqual(unavailable.entries, [])
    assert.equal(unavailable.reason, "records offline")

    const { root } = makeInventedProjectWithCurrentAndOutdated()
    const report = evaluateWorkspace(root)
    const liveHtml = renderCockpitHtml(report, { liveMode: true })
    assert.match(liveHtml, /id="systemMapToggleBtn"[^>]*class="lc-map-trigger"/)
    assert.match(liveHtml, /id="systemMapModal"[^>]*class="lc-modal-layer"/)
    assert.match(liveHtml, /id="systemMapDialog"[^>]*class="lc-map-dialog"/)
    assert.match(liveHtml, /id="systemMapMount"/)
    assert.match(liveHtml, /\.lc-map\b/)
    assert.equal(liveHtml.includes("closeBtn"), false)
    assert.equal(/>Close</.test(liveHtml), false)

    const scripts = [...liveHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
    assert.ok(scripts.length > 0)
    for (const src of scripts) {
      new vm.Script(src)
    }

    const staticHtml = renderCockpitHtml(report, { liveMode: false })
    assert.match(staticHtml, /id="systemMapToggleBtn"[^>]*\bhidden\b/)

    // DOM boot includes System Map modal and shared trigger cleanly without throwing
    const win = renderCockpitInDom(root)
    assert.ok(win.document.getElementById("systemMapModal"))
    assert.ok(win.document.getElementById("systemMapDialog"))
    assert.ok(win.document.getElementById("systemMapToggleBtn"))
    assert.ok(win.document.getElementById("systemMapCloseBtn"))
    assert.ok(win.document.getElementById("systemMapRefreshBtn"))
  })

  it("matches reqcoon report for quotapus + wotter and answers all workspace projects in < 1s and < 100 KB", async (t) => {
    const here = dirname(fileURLToPath(import.meta.url))
    const repoRoot = resolve(here, "../../../../")
    const quotapusManifestPath = join(repoRoot, ".reqcoon", "projects", "quotapus.json")
    const wotterManifestPath = join(repoRoot, ".reqcoon", "projects", "wotter.json")
    if (!existsSync(quotapusManifestPath) || !existsSync(wotterManifestPath)) {
      t.skip("Monorepo .reqcoon/projects/ not present in standalone package layout")
      return
    }

    const cleanHome = makeTempDir("reqcoon-bench-home-")
    const benchEnv: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: cleanHome,
      XDG_CONFIG_HOME: join(cleanHome, ".config"),
      XDG_CACHE_HOME: join(cleanHome, ".cache"),
    }
    const server = await startCockpitServer({
      workspaceRoot: repoRoot,
      port: 0,
      accessDirectory: join(cleanHome, "no-access"),
      recordsEndpoint: "",
      env: benchEnv,
    })
    try {
      // Run one live HTTP GET /api/map/layers/requirements covering ALL workspace projects
      const t0 = performance.now()
      const res = await fetch(`${server.url}${REQUIREMENTS_LAYER_ENDPOINT}`)
      const rawBody = await res.text()
      const elapsedMs = performance.now() - t0
      const bytes = Buffer.byteLength(rawBody, "utf8")

      assert.equal(res.status, 200)
      assert.ok(elapsedMs < 1000, `Expected < 1000 ms for all projects, measured ${Math.round(elapsedMs)} ms`)
      assert.ok(bytes < 100 * 1024, `Expected < 100 KB for all projects, measured ${bytes} bytes`)

      const layer = JSON.parse(rawBody) as LayerSnapshot
      assert.equal(layer.status, "ready")
      assert.ok(layer.entries.length >= 20, `Expected all workspace projects, got ${layer.entries.length}`)

      // Compare quotapus and wotter against full `reqcoon report` (`evaluateSystem`)
      const localRecords = await readLocalRecords("developer", {
        workspaceRoot: repoRoot,
        env: benchEnv,
      })
      const expectedRecords = localRecords.available ? localRecords : undefined
      for (const [id, manifestPath] of [
        ["quotapus", quotapusManifestPath],
        ["wotter", wotterManifestPath],
      ] as const) {
        const full = evaluateSystem(loadSystemManifest(manifestPath), repoRoot, undefined, expectedRecords)
        const expected = summarizeProjectRequirementsForMap(full)
        const entry = layer.entries.find((e) => e.part === id)
        assert.ok(entry, `Requirements layer must contain ${id}`)
        assert.ok(
          entry.text.startsWith(`${expected.proven} of ${expected.total} proven`),
          `${id}: expected "${expected.proven} of ${expected.total} proven", got "${entry.text}"`,
        )
        if (expected.open > 0) {
          assert.ok(entry.text.includes(`${expected.open} open`), `${id}: expected open count ${expected.open}`)
        }
      }
    } finally {
      await server.close()
    }
  })
})
