import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import type { ConnectionData } from "@cmoniq/cmoniq-config"
import {
  buildWorkflowMapLayer,
  createWorkflowMapContext,
  evaluateSystem,
  evaluateWorkspace,
  loadSystemManifest,
  startCockpitServer,
} from "../src/index.js"
import { auditIsOutdated } from "../src/bridge/records-audit-matching.js"
import { reqcoonSearch, reqcoonShow } from "../src/bridge/readonly-bridge.js"
import type { RecordsAuditReportRecord } from "../src/records/model.js"
import { buildSessionAuditRecord } from "../src/records/session-audit.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import { click, renderCockpitInDom } from "./dom.js"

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

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

function makeConnectionData(): ConnectionData {
  return {
    installedTools: ["wotter", "rattorney", "reqcoon", "reqoncile"],
    machineAddresses: ["127.0.0.1"],
    env: {},
    extension: { state: "absent", map: null },
    readFile: () => ({ state: "missing" }),
  }
}

function makeGitWorkflowWorkspace(): { readonly root: string; readonly projectDir: string; readonly manifestPath: string } {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-wf-rec-ui-"))
  const projectDir = join(root, "projects", "demo")
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "intent"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(projectDir, "src"), { recursive: true })
  mkdirSync(join(projectDir, "test"), { recursive: true })

  writeFileSync(join(projectDir, "src", "app.ts"), "export const run = () => true\n")
  writeFileSync(join(projectDir, "test", "app.test.ts"), "// WF-DMO-01 WF-DMO-02\nexport const ok = true\n")
  writeFileSync(
    join(projectDir, "DESIGN.md"),
    "# Demo Design\nSee [WORKFLOWS.md](./WORKFLOWS.md).\n\n| Moment | Focal |\n|---|---|\n| **Triage** | Queue |\n",
  )
  writeFileSync(
    join(projectDir, "WORKFLOWS.md"),
    [
      "# Demo Workflows",
      "",
      "## `WF-DMO-01` — Triage pending queue",
      "",
      "- **Kind:** `ui`",
      "- **Traces to:** `UC-DMO-001`, `SRQ-DMO-001`",
      "- **Actor & surfaces:** Operator · Desktop (`1280px`)",
      "- **Trigger:** Opens `/`",
      "- **Interaction budget:** `<= 2` clicks",
      "- **Success criterion:** Item approved",
      "- **Proof:** `test/app.test.ts` (`WF-DMO-01`)",
      "- **Connections:** `user -> wotter (http)`, `wotter -> rattorney (cli)`",
      "",
      "| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |",
      "|---|---|---|---|---|---|",
      "| 1 | `/` | Click `Approve` | Moves item to done | Triage | `/` |",
      "",
      "- **Recovery & edge branches:**",
      "  - **Offline:** Renders alert -> retry.",
      "",
      "## `WF-DMO-02` — Agent sync pass",
      "",
      "- **Kind:** `agent`",
      "- **Traces to:** `SRQ-DMO-001`",
      "- **Actor & surfaces:** Agent · CLI",
      "- **Trigger:** Run `demo sync`",
      "- **Interaction budget:** `1` command",
      "- **Success criterion:** Exit 0",
      "- **Proof:** `test/app.test.ts` (`WF-DMO-02`)",
      "- **Connections:** `reqoncile -> reqcoon (cli)`",
      "",
      "| Step | Surface | Action | State & Output | Next |",
      "|---|---|---|---|---|",
      "| 1 | CLI `demo sync` | Run sync | Writes status JSON | Done |",
      "",
      "- **Recovery & edge branches:**",
      "  - **Bad flag:** Prints refusal to stderr -> exit 2.",
    ].join("\n") + "\n",
  )
  writeFileSync(join(projectDir, ".specify", "intent", "PRQ-DMO-001.md"), "# PRQ-DMO-001 — Demo intent\n")
  writeFileSync(
    join(projectDir, ".specify", "use-cases", "UC-DMO-001.md"),
    "# UC-DMO-001 — Triage queue\n**Required by:** PRQ-DMO-001\n",
  )
  writeFileSync(
    join(projectDir, ".specify", "system-requirements", "demo.md"),
    `${SRQ_HEADER}| SRQ-DMO-001 | Demo shall triage queue and sync. | Test — test/app.test.ts | UC-DMO-001 | implemented |\n`,
  )
  const manifestPath = join(root, ".reqcoon", "projects", "demo.json")
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        system: { id: "demo", name: "Demo", prefix: "DMO", mode: "internal", root: "../../projects/demo" },
        paths: { workflows: "WORKFLOWS.md", design: "DESIGN.md" },
        coverage: { tracked_impl: ["src"] },
        links: [{ srq: "SRQ-DMO-001", impl: ["src/app.ts"], unit_tests: ["test/app.test.ts"] }],
      },
      null,
      2,
    ) + "\n",
  )
  writeFileSync(
    join(root, ".reqcoon", "workspace.json"),
    JSON.stringify({ projects: ["projects/demo.json"] }, null, 2) + "\n",
  )

  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: root })
  execFileSync("git", ["config", "user.email", "test-fixture"], { cwd: root })
  execFileSync("git", ["add", "."], { cwd: root })
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "initial"], { cwd: root })

  return { root, projectDir, manifestPath }
}

describe("workflow snapshots, MCP bridge, session-audit, map layer, and Cockpit UI (SRQ-REQ-097)", () => {
  it("persists committed workflow nodes in system-version snapshots WITHOUT runtime place/checkResult, and serves them via MCP bridge", () => {
    const fx = makeGitWorkflowWorkspace()
    try {
      const manifest = loadSystemManifest(fx.manifestPath)
      const versionRecord = buildSystemVersionSnapshot({
        system: "demo",
        repositories: [{ name: "ws", path: fx.root, commit: "HEAD" }],
        manifestPath: ".reqcoon/projects/demo.json",
      })
      const snapshot = versionRecord.snapshot!
      const wfNodes = snapshot.nodes.filter((n) => n.kind === "workflow")
      assert.equal(wfNodes.length, 2)

      const wf1Node = wfNodes.find((n) => n.id === "WF-DMO-01")!
      assert.ok(wf1Node.hash.length >= 16)
      assert.ok(wf1Node.links?.includes("SRQ-DMO-001"))
      assert.ok(wf1Node.links?.some((l) => l.endsWith("test/app.test.ts")))

      const srqNode = snapshot.nodes.find((n) => n.kind === "requirement" && n.id === "SRQ-DMO-001")!
      assert.ok(srqNode.links?.includes("WF-DMO-01"))
      assert.ok(srqNode.links?.includes("WF-DMO-02"))

      // SRQ-REQ-007 invariant: snapshots must NEVER store runtime place or live check verdicts!
      const rawSnapshot = JSON.stringify(snapshot)
      assert.equal(rawSnapshot.includes('"place"'), false)
      assert.equal(rawSnapshot.includes('"checkResult"'), false)
      assert.equal(rawSnapshot.includes('"not-installed"'), false)

      // Build records bundle and verify read-only MCP bridge answers + workflow hash staleness
      const auditRecord: RecordsAuditReportRecord = {
        id: "audit-demo-1",
        schemaVersion: 1,
        kind: "audit-report",
        systemVersionId: versionRecord.id,
        startNode: "SRQ-DMO-001",
        nodes: [
          { id: "SRQ-DMO-001", kind: "requirement", hash: srqNode.hash },
          { id: "src/app.ts", kind: "implementation", hash: snapshot.nodes.find((n) => n.kind === "implementation")!.hash },
          { id: "test/app.test.ts", kind: "test", hash: snapshot.nodes.find((n) => n.kind === "test")!.hash },
          { id: "WF-DMO-01", kind: "workflow", hash: wf1Node.hash },
          { id: "WF-DMO-02", kind: "workflow", hash: wfNodes.find((n) => n.id === "WF-DMO-02")!.hash },
        ],
        result: "aligned",
        confidence: 95,
        evidence: "Matches snapshot.",
        differences: [],
        auditor: "reqoncile",
        auditedAt: "2026-12-30T10:05:00.000Z",
      }
      const records: WorkspaceRecords = {
        ...emptyRecords(),
        systemVersions: [versionRecord],
        auditReports: [auditRecord],
      }

      const byId = new Map(snapshot.nodes.map((n) => [n.id, n]))
      assert.equal(auditIsOutdated(auditRecord, srqNode, byId), false)
      const mutatedById = new Map(byId)
      mutatedById.set("WF-DMO-01", { ...wf1Node, hash: "0".repeat(16) })
      assert.equal(auditIsOutdated(auditRecord, srqNode, mutatedById), true)

      const bridgeOptions = { workspaceRoot: fx.root, records, allowProjects: ["demo"] }
      const showWf = reqcoonShow(bridgeOptions, { ids: ["WF-DMO-01"] })
      assert.equal(showWf.workflows?.length, 1)
      assert.equal(showWf.workflows?.[0]!.id, "WF-DMO-01")
      assert.equal(showWf.notFound.length, 0)

      const showSrq = reqcoonShow(bridgeOptions, { ids: ["SRQ-DMO-001"], files: "workflow" })
      assert.equal(showSrq.requirements.length, 1)
      assert.ok(showSrq.requirements[0]!.files.every((f) => f.kind === "workflow"))
      assert.equal(showSrq.requirements[0]!.files.length, 2)

      const searched = reqcoonSearch(bridgeOptions, { kind: "workflow" })
      assert.ok(searched.results.some((item) => item.id === "SRQ-DMO-001"))

      // Interactive session-audit accepts WF-* start nodes and records workflow hash
      const mapContext = createWorkflowMapContext(makeConnectionData())
      const sysReport = evaluateSystem(manifest, fx.root, undefined, records, { mapContext })
      const sessionAudit = buildSessionAuditRecord({
        system: sysReport,
        startNode: "WF-DMO-01",
        result: "aligned",
        confidence: 92,
        evidence: "Workflow matches UI implementation and proof test.",
        differences: [],
        auditor: "agent",
      })
      assert.equal(sessionAudit.startNode, "WF-DMO-01")
      assert.ok(sessionAudit.nodes.some((n) => n.id === "WF-DMO-01" && n.kind === "workflow"))
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("publishes Workflows LayerSnapshot on GET /api/map/layers/workflows and renders WF windows in Cockpit DOM", async () => {
    const fx = makeGitWorkflowWorkspace()
    try {
      const report = evaluateWorkspace(fx.root, undefined, undefined, undefined, {
        connectionData: makeConnectionData(),
      })
      const layer = buildWorkflowMapLayer(report, { reqcoonUiUrl: "http://127.0.0.1:4173" })
      assert.equal(layer.status, "ready")
      assert.equal(layer.entries.length, 1)
      assert.equal(layer.entries[0]!.part, "demo")
      assert.equal(layer.entries[0]!.details?.length, 2)
      assert.ok(layer.entries[0]!.details?.[0]!.link?.includes("#project=demo&node=WF-DMO-01"))
      assert.ok((layer.connections ?? []).some((c) => c.from === "wotter" && c.to === "rattorney" && c.type === "cli"))

      // Live Cockpit HTTP endpoint GET /api/map/layers/workflows
      const server = await startCockpitServer({ workspaceRoot: fx.root, port: 0 })
      try {
        const res = await fetch(`${server.url}/api/map/layers/workflows`)
        assert.equal(res.status, 200)
        const body = (await res.json()) as { id: string; status: string; entries: Array<{ part: string }> }
        assert.equal(body.id, "reqcoon-workflows")
        assert.equal(body.status, "ready")
        assert.equal(body.entries[0]!.part, "demo")
      } finally {
        await server.close()
      }

      // Cockpit DOM: open SRQ card -> Workflows card -> click WF-DMO-01 & WF-DMO-02 floating windows
      const window = renderCockpitInDom(fx.root)
      const srqOpen = window.document.querySelector('.node-card[data-kind="SRQ"][data-id="SRQ-DMO-001"] .node-open')
      assert.ok(srqOpen, "SRQ card must carry an open-window button")
      click(window, srqOpen)

      const wfCard = window.document.querySelector('[data-workflows-card="true"]')
      assert.ok(wfCard, "SRQ detail window must render Workflows card")
      const jumpUi = window.document.querySelector('button[data-jump-workflow="WF-DMO-01"]')
      const jumpAgent = window.document.querySelector('button[data-jump-workflow="WF-DMO-02"]')
      assert.ok(jumpUi && jumpAgent, "both ui and agent workflow buttons must render")

      click(window, jumpUi)
      const uiWin = window.document.querySelector('[data-workflow-detail="WF-DMO-01"]')
      assert.ok(uiWin, "WF-DMO-01 floating window must open")
      assert.match(uiWin.innerHTML, /Breadboard Steps|ui/)
      assert.ok(window.document.querySelector('[data-workflow-connections="WF-DMO-01"]'))

      click(window, jumpAgent)
      const agentWin = window.document.querySelector('[data-workflow-detail="WF-DMO-02"]')
      assert.ok(agentWin, "WF-DMO-02 floating window must open")
      assert.match(agentWin.innerHTML, /data-workflow-kind="agent"/)
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })
})
