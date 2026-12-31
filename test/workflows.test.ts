import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import type { ConnectionData } from "@cmoniq/cmoniq-config"
import {
  createWorkflowMapContext,
  evaluateSystem,
  evaluateWorkspace,
  formatShowText,
  loadSystemManifest,
  lookupChangeStart,
  searchRequirements,
  showRequirements,
} from "../src/index.js"
import type { RecordsAuditReportRecord } from "../src/records/model.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"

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

const THIS_DIR = dirname(fileURLToPath(import.meta.url))
const CLI_PATH = resolve(THIS_DIR, "..", "src", "cli.js")

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

const VALID_DESIGN = [
  "# Alpha UI — Structural Design",
  "",
  "## 3. Screen anatomy & primary flow",
  "- Full workflows live in [WORKFLOWS.md](./WORKFLOWS.md).",
  "",
  "### Attention & moment budget",
  "| Moment | Focal #1 | Linked Target #2 | Quiet Options | Suppressed |",
  "|---|---|---|---|---|",
  "| **Scan / Triage** | Pending card | Approve CTA | Details | History |",
  "| **Error Recovery** | Alert box | Retry | Dismiss | Peers |",
].join("\n") + "\n"

const VALID_UI_WORKFLOW = [
  "# Alpha Workflows",
  "",
  "## `WF-ALP-01` — Approve pending item",
  "",
  "- **Kind:** `ui`",
  "- **Traces to:** `UC-ALP-001`, `SRQ-ALP-001`",
  "- **Actor & surfaces:** Operator · Desktop (`1280px`) and touch (`375px`)",
  "- **Trigger:** Operator opens `/` with a pending item",
  "- **Interaction budget:** `<= 2` interactions",
  "- **Success criterion:** Item moves to queued with confirmation banner",
  "- **Proof:** `test/ui.test.ts` (`WF-ALP-01`)",
  "- **Connections:** `user -> wotter (http)`, `wotter -> rattorney (cli)`",
  "",
  "| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |",
  "|---|---|---|---|---|---|",
  "| 1 | `/` Queue | Click `Approve` (`Enter`) | Queues item and updates banner | Scan / Triage | `/` Queue |",
  "| 2 | `/login` | Submit credentials (`Enter`) | Sets cookie | — | `/` Queue |",
  "",
  "- **Recovery & edge branches:**",
  "  - **Conflict:** Shows `role=\"alert\"` banner (`Error Recovery`) -> stays at Step 1.",
].join("\n") + "\n"

const VALID_AGENT_WORKFLOW = [
  "# Alpha Agent & Dev Workflows",
  "",
  "## `WF-ALP-02` — Automated agent audit loop",
  "",
  "- **Kind:** `agent`",
  "- **Traces to:** `UC-ALP-002`, `SRQ-ALP-002`",
  "- **Actor & surfaces:** Coding agent · CLI (`alpha audit`) and MCP",
  "- **Trigger:** Worktree changes ready for verification",
  "- **Interaction budget:** `1` CLI invocation",
  "- **Success criterion:** Emits structured JSON verdict with exit 0",
  "- **Proof:** `test/agent.test.ts` (`WF-ALP-02`)",
  "- **Connections:** `reqoncile -> reqcoon (cli)`",
  "",
  "| Step | Surface | Action | State & Output | Next |",
  "|---|---|---|---|---|",
  "| 1 | CLI `alpha audit` | Evaluate workspace contracts | Prints JSON findings envelope | Done |",
  "",
  "- **Recovery & edge branches:**",
  "  - **Invalid flag:** Prints refusal to stderr and exits 2 -> halt.",
  "",
  "## `WF-ALP-03` — Release packaging check",
  "",
  "- **Kind:** `release-ops`",
  "- **Traces to:** `SRQ-ALP-002`",
  "- **Actor & surfaces:** Release engineer · CLI",
  "- **Trigger:** Pre-tag release check",
  "- **Interaction budget:** `1` command",
  "- **Success criterion:** Package archive verified with zero private leaks",
  "- **Proof:** `test/agent.test.ts` (`WF-ALP-03`)",
  "",
  "| Step | Surface | Action | State & Output | Next |",
  "|---|---|---|---|---|",
  "| 1 | CLI `alpha pack` | Build and scan tarball | Prints clean manifest | Done |",
  "",
  "- **Recovery & edge branches:**",
  "  - **Leak detected:** Exits 1 naming offending path -> fix and re-run.",
].join("\n") + "\n"

function makeConnectionData(overrides: Partial<ConnectionData> = {}): ConnectionData {
  return {
    installedTools: ["wotter", "rattorney", "reqcoon", "reqoncile"],
    machineAddresses: ["127.0.0.1"],
    env: {},
    extension: { state: "absent", map: null },
    readFile: () => ({ state: "missing" }),
    ...overrides,
  }
}

function makeWorkflowWorkspace(options: {
  readonly uiWorkflowText?: string
  readonly agentWorkflowText?: string
  readonly designText?: string
  readonly includeDesign?: boolean
  readonly workflowPaths?: string | readonly string[]
} = {}): { readonly root: string; readonly projectDir: string; readonly manifestPath: string } {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-workflows-"))
  const projectDir = join(root, "projects", "alpha")
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "intent"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(projectDir, "docs"), { recursive: true })
  mkdirSync(join(projectDir, "src"), { recursive: true })
  mkdirSync(join(projectDir, "test"), { recursive: true })

  writeFileSync(join(projectDir, "src", "ui.ts"), "export const ui = true\n")
  writeFileSync(join(projectDir, "src", "agent.ts"), "export const agent = true\n")
  writeFileSync(join(projectDir, "test", "ui.test.ts"), "// WF-ALP-01\nexport const ok = true\n")
  writeFileSync(join(projectDir, "test", "agent.test.ts"), "// WF-ALP-02 WF-ALP-03\nexport const ok = true\n")
  writeFileSync(join(projectDir, ".specify", "intent", "PRQ-ALP-001.md"), "# PRQ-ALP-001 — Alpha workflows\n")
  writeFileSync(
    join(projectDir, ".specify", "use-cases", "UC-ALP-001.md"),
    "# UC-ALP-001 — Approve pending item\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(projectDir, ".specify", "use-cases", "UC-ALP-002.md"),
    "# UC-ALP-002 — Automated agent audit\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(projectDir, ".specify", "system-requirements", "alpha.md"),
    [
      SRQ_HEADER.trimEnd(),
      "| SRQ-ALP-001 | Alpha UI shall approve pending items. | Test — test/ui.test.ts | UC-ALP-001 | implemented |",
      "| SRQ-ALP-002 | Alpha CLI shall run agent audit and release checks. | Test — test/agent.test.ts | UC-ALP-002 | implemented |",
    ].join("\n") + "\n",
  )

  if (options.includeDesign !== false) {
    writeFileSync(join(projectDir, "DESIGN.md"), options.designText ?? VALID_DESIGN)
  }
  writeFileSync(join(projectDir, "WORKFLOWS.md"), options.uiWorkflowText ?? VALID_UI_WORKFLOW)
  writeFileSync(join(projectDir, "docs", "AGENT-WORKFLOWS.md"), options.agentWorkflowText ?? VALID_AGENT_WORKFLOW)

  const workflowPaths = options.workflowPaths ?? ["WORKFLOWS.md", "docs/AGENT-WORKFLOWS.md"]
  const manifestPath = join(root, ".reqcoon", "projects", "alpha.json")
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        system: { id: "alpha", name: "Alpha", prefix: "ALP", mode: "internal", root: "../../projects/alpha" },
        paths: {
          workflows: workflowPaths,
          ...(options.includeDesign !== false ? { design: "DESIGN.md" } : {}),
        },
        coverage: { tracked_impl: ["src"] },
        links: [
          { srq: "SRQ-ALP-001", impl: ["src/ui.ts"], unit_tests: ["test/ui.test.ts"] },
          { srq: "SRQ-ALP-002", impl: ["src/agent.ts"], unit_tests: ["test/agent.test.ts"] },
        ],
      },
      null,
      2,
    ) + "\n",
  )
  writeFileSync(
    join(root, ".reqcoon", "workspace.json"),
    JSON.stringify({ projects: ["projects/alpha.json"] }, null, 2) + "\n",
  )

  return { root, projectDir, manifestPath }
}

describe("multi-kind workflows and cmoniq-map integration (SRQ-REQ-097) (WF-REQ-08)", () => {
  it("parses ui (6-col Breadboard + DESIGN.md) and non-ui (agent, custom 5-col, no DESIGN.md) across multiple files", () => {
    const fx = makeWorkflowWorkspace()
    try {
      const mapContext = createWorkflowMapContext(makeConnectionData())
      const manifest = loadSystemManifest(fx.manifestPath)
      const report = evaluateSystem(manifest, fx.root, undefined, undefined, { mapContext })

      const workflows = report.workflows ?? []
      assert.equal(workflows.length, 3)
      const wf1 = workflows.find((w) => w.id === "WF-ALP-01")!
      const wf2 = workflows.find((w) => w.id === "WF-ALP-02")!
      const wf3 = workflows.find((w) => w.id === "WF-ALP-03")!

      assert.equal(wf1.kind, "ui")
      assert.equal(wf1.valid, true)
      assert.equal(wf1.steps.length, 2)
      assert.equal(wf1.proofs[0]!.tagged, true)
      assert.equal(wf1.connectionStates?.length, 2)
      assert.equal(wf1.connectionStates?.[0]!.status, "ok")
      assert.equal(wf1.connectionStates?.[0]!.place, "here")

      assert.equal(wf2.kind, "agent")
      assert.equal(wf2.valid, true)
      assert.equal(wf2.steps.length, 1)
      assert.equal(wf2.connectionStates?.[0]!.status, "ok")

      assert.equal(wf3.kind, "release-ops")
      assert.equal(wf3.valid, true)

      const srq1 = report.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const srq2 = report.srqs.find((s) => s.id === "SRQ-ALP-002")!
      assert.deepEqual(srq1.workflows, ["WF-ALP-01"])
      assert.deepEqual(srq2.workflows, ["WF-ALP-02", "WF-ALP-03"])
      assert.ok(srq1.workflowHash)
      assert.ok(srq2.workflowHash)
      assert.deepEqual(report.findings.filter((f) => f.nodeId?.startsWith("WF-")), [])
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("allows non-ui workflows in projects with zero DESIGN.md file", () => {
    const fx = makeWorkflowWorkspace({
      includeDesign: false,
      workflowPaths: "docs/AGENT-WORKFLOWS.md",
    })
    try {
      const mapContext = createWorkflowMapContext(makeConnectionData())
      const report = evaluateSystem(loadSystemManifest(fx.manifestPath), fx.root, undefined, undefined, { mapContext })
      const workflows = report.workflows ?? []
      assert.equal(workflows.length, 2)
      assert.ok(workflows.every((w) => w.valid))
      assert.equal(report.findings.filter((f) => f.kind.startsWith("workflow") || f.kind.includes("workflow")).length, 0)
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("WF-HRN-03: reports workflow contract violations strictly report-only (prefix, duplicate, kind, trace, moment, proof, DESIGN back-link)", () => {
    const badUi = [
      "# Bad Workflows",
      "",
      "## `WF-BAD-01` — Wrong prefix and unknown moment",
      "",
      "- **Kind:** `ui`",
      "- **Traces to:** `UC-ALP-001`, `SRQ-ALP-999`",
      "- **Actor & surfaces:** Operator",
      "- **Trigger:** Opens `/`",
      "- **Interaction budget:** `1` click",
      "- **Success criterion:** Done",
      "- **Proof:** planned (`test/ui.test.ts`)",
      "",
      "| Step | Place | Affordance | UI State | Moment | Next Place |",
      "|---|---|---|---|---|---|",
      "| 1 | `/` | Click | Done | Invented Moment | `/` |",
      "",
      "- **Recovery & edge branches:**",
      "  - **Error:** Alert -> stay.",
      "",
      "## `WF-ALP-02` — Duplicate cross-file ID and bad kind",
      "",
      "- **Kind:** `INVALID KIND!`",
      "- **Traces to:** `SRQ-ALP-001`",
      "- **Actor & surfaces:** Agent",
      "- **Trigger:** Run",
      "- **Interaction budget:** `1`",
      "- **Success criterion:** Done",
      "- **Proof:** `test/missing.test.ts` (`WF-ALP-02`)",
      "- **Connections:** `bad syntax`",
      "",
      "- **Recovery & edge branches:**",
      "  - **Fail:** Exit 2.",
    ].join("\n") + "\n"

    const fx = makeWorkflowWorkspace({
      uiWorkflowText: badUi,
      designText: "# Alpha UI\nNo link to workflows here.\n### Attention & moment budget\n| Moment | Focal |\n|---|---|\n| **Scan / Triage** | Top |\n",
    })
    try {
      const mapContext = createWorkflowMapContext(makeConnectionData())
      const report = evaluateSystem(loadSystemManifest(fx.manifestPath), fx.root, undefined, undefined, { mapContext })
      const messages = report.findings.map((f) => `${f.kind}:${f.message}`).join("\n")

      assert.match(messages, /prefix "BAD" does not match/)
      assert.match(messages, /unknown-workflow-trace:.*SRQ-ALP-999/)
      assert.match(messages, /Invented Moment/)
      assert.match(messages, /placeholder/)
      assert.match(messages, /does not link to/)
      assert.match(messages, /invalid workflow Kind/i)
      assert.match(messages, /duplicate workflow ID WF-ALP-02/i)
      assert.match(messages, /does not exist/)
      assert.match(messages, /expected "<from> -> <to> \(<type>\)"/)
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("validates Connections and Map view against live cmoniq-map with SRQ-REQ-096 not-checkable fallback", () => {
    const wfWithPrivate = VALID_AGENT_WORKFLOW.replace(
      "- **Connections:** `reqoncile -> reqcoon (cli)`",
      "- **Connections:** `custom-outbox -> custom-notify (http)`, `wotter -> reqcoon (mcp)`\n- **Map view:** `ops-view`",
    )
    const fx = makeWorkflowWorkspace({
      includeDesign: false,
      workflowPaths: "docs/AGENT-WORKFLOWS.md",
      agentWorkflowText: wfWithPrivate,
    })
    try {
      // 1. Without personal extension: private edge is not-checkable (no finding), bogus public edge warns.
      const ctxNoExt = createWorkflowMapContext(makeConnectionData({ extension: { state: "absent", map: null } }))
      const repNoExt = evaluateSystem(loadSystemManifest(fx.manifestPath), fx.root, undefined, undefined, {
        mapContext: ctxNoExt,
      })
      const wfNoExt = (repNoExt.workflows ?? []).find((w) => w.id === "WF-ALP-02")!
      const privNoExt = wfNoExt.connectionStates!.find((c) => c.from === "custom-outbox")!
      const pubNoExt = wfNoExt.connectionStates!.find((c) => c.from === "wotter")!
      assert.equal(privNoExt.status, "not-checkable")
      assert.equal(pubNoExt.status, "missing")
      assert.equal(wfNoExt.mapViewStatus, "not-checkable")
      assert.equal(
        repNoExt.findings.filter((f) => f.kind === "unknown-workflow-connection" && f.message.includes("custom-outbox")).length,
        0,
      )
      assert.equal(
        repNoExt.findings.filter((f) => f.kind === "unknown-workflow-connection" && f.message.includes("wotter -> reqcoon (mcp)")).length,
        1,
      )

      // 2. With personal extension defining custom-outbox -> custom-notify (http) and view "ops-view": both resolve ok.
      const ctxWithExt = createWorkflowMapContext(
        makeConnectionData({
          extension: {
            state: "loaded",
            map: {
              roots: { workbench: fx.root },
              tools: {
                components: [
                  { id: "custom-outbox", zone: "station", scope: "personal", name: "custom-outbox" },
                  { id: "custom-notify", zone: "station", scope: "personal", name: "custom-notify" },
                ],
                interfaces: [
                  { from: "custom-outbox", to: "custom-notify", type: "http", src: "workbench:projects/alpha/src/agent.ts" },
                ],
                views: [{ id: "ops-view", name: "Ops View" }],
              },
            },
          },
        }),
      )
      const repWithExt = evaluateSystem(loadSystemManifest(fx.manifestPath), fx.root, undefined, undefined, {
        mapContext: ctxWithExt,
      })
      const wfWithExt = (repWithExt.workflows ?? []).find((w) => w.id === "WF-ALP-02")!
      assert.equal(wfWithExt.connectionStates!.find((c) => c.from === "custom-outbox")!.status, "ok")
      assert.equal(wfWithExt.mapViewStatus, "ok")

      // 3. Portable public Map view ("requirements") resolves ok even without a personal extension.
      const fxPublicView = makeWorkflowWorkspace({
        includeDesign: false,
        workflowPaths: "docs/AGENT-WORKFLOWS.md",
        agentWorkflowText: VALID_AGENT_WORKFLOW.replace(
          "- **Connections:** `reqoncile -> reqcoon (cli)`",
          "- **Connections:** `reqoncile -> reqcoon (cli)`\n- **Map view:** `requirements`",
        ),
      })
      try {
        const repPubView = evaluateSystem(loadSystemManifest(fxPublicView.manifestPath), fxPublicView.root, undefined, undefined, {
          mapContext: ctxNoExt,
        })
        const wfPubView = (repPubView.workflows ?? []).find((w) => w.id === "WF-ALP-02")!
        assert.equal(wfPubView.mapViewStatus, "ok")
      } finally {
        rmSync(fxPublicView.root, { recursive: true, force: true })
      }
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("isolates audit freshness per workflow section so editing WF-ALP-02 never invalidates SRQ-ALP-001", () => {
    const fx = makeWorkflowWorkspace()
    try {
      const mapContext = createWorkflowMapContext(makeConnectionData())
      const manifest = loadSystemManifest(fx.manifestPath)
      const baseline = evaluateSystem(manifest, fx.root, undefined, undefined, { mapContext })
      const srq1 = baseline.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const srq2 = baseline.srqs.find((s) => s.id === "SRQ-ALP-002")!
      const baselineWorkflows = baseline.workflows ?? []
      const wf1 = baselineWorkflows.find((w) => w.id === "WF-ALP-01")!
      const wf2 = baselineWorkflows.find((w) => w.id === "WF-ALP-02")!
      const wf3 = baselineWorkflows.find((w) => w.id === "WF-ALP-03")!

      const makeAudit = (
        id: string,
        srq: typeof srq1,
        wfs: readonly (typeof wf1)[],
      ): RecordsAuditReportRecord => ({
        id,
        schemaVersion: 1,
        kind: "audit-report",
        systemVersionId: "sv-alpha-1",
        startNode: srq.id,
        nodes: [
          { id: srq.id, kind: "requirement", hash: srq.srqHash },
          { id: srq.impl[0]!.path, kind: "implementation", hash: srq.impl[0]!.sha256! },
          { id: srq.tests[0]!.path, kind: "test", hash: srq.tests[0]!.sha256! },
          ...wfs.map((w) => ({ id: w.id, kind: "workflow", hash: w.workflowHash })),
        ],
        result: "aligned",
        confidence: 95,
        evidence: "All artefacts match.",
        differences: [],
        auditor: "reqoncile",
        auditedAt: "2026-12-30T10:00:00.000Z",
      })

      const records: WorkspaceRecords = {
        ...emptyRecords(),
        systemVersions: [
          {
            id: "sv-alpha-1",
            schemaVersion: 1,
            kind: "system-version",
            system: "alpha",
            commits: [{ repository: "ws", commit: "a".repeat(40) }],
          },
        ],
        auditReports: [
          makeAudit("audit-srq-1", srq1, [wf1]),
          makeAudit("audit-srq-2", srq2, [wf2, wf3]),
        ],
      }

      const beforeEdit = evaluateSystem(manifest, fx.root, undefined, records, { mapContext })
      assert.equal(beforeEdit.srqs.find((s) => s.id === "SRQ-ALP-001")!.semanticAudit?.matchesCurrentHashes, true)
      assert.equal(beforeEdit.srqs.find((s) => s.id === "SRQ-ALP-002")!.semanticAudit?.matchesCurrentHashes, true)

      // Edit ONLY WF-ALP-02; WF-ALP-01 (and SRQ-ALP-001) must remain fresh!
      const agentPath = join(fx.projectDir, "docs", "AGENT-WORKFLOWS.md")
      writeFileSync(
        agentPath,
        readFileSync(agentPath, "utf8").replace("Prints JSON findings envelope", "Prints updated JSON findings envelope"),
      )

      const afterEdit = evaluateSystem(manifest, fx.root, undefined, records, { mapContext })
      const srq1After = afterEdit.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const srq2After = afterEdit.srqs.find((s) => s.id === "SRQ-ALP-002")!
      assert.equal(srq1After.semanticAudit?.matchesCurrentHashes, true)
      assert.equal(srq2After.semanticAudit?.matchesCurrentHashes, false)
      assert.ok(
        srq2After.staleReasons.some((r) => r.includes("WF")),
        `expected WF in staleReasons, got ${JSON.stringify(srq2After.staleReasons)}`,
      )
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("supports reqcoon workflows CLI, show WF-*, search, and impact (including cmoniq-map src paths)", () => {
    const fx = makeWorkflowWorkspace()
    try {
      const cliJson = execFileSync(process.execPath, [CLI_PATH, "workflows", "--root", fx.root, "--check", "--json"], {
        encoding: "utf8",
      })
      const parsed = JSON.parse(cliJson) as { ok: boolean; totalWorkflows: number; workflows: Array<{ id: string; kind: string }> }
      assert.equal(parsed.ok, true)
      assert.equal(parsed.totalWorkflows, 3)

      const agentOnly = JSON.parse(
        execFileSync(process.execPath, [CLI_PATH, "workflows", "--root", fx.root, "--kind", "agent", "--json"], {
          encoding: "utf8",
        }),
      ) as { totalWorkflows: number; workflows: Array<{ id: string }> }
      assert.equal(agentOnly.totalWorkflows, 1)
      assert.equal(agentOnly.workflows[0]!.id, "WF-ALP-02")

      // Invalid --kind fails loudly with exit code 2
      assert.throws(
        () => execFileSync(process.execPath, [CLI_PATH, "workflows", "--root", fx.root, "--kind", "BAD!"], { stdio: "pipe" }),
        (err: { status?: number }) => err.status === 2,
      )

      // show WF-ALP-01 --chain --tests & show SRQ-ALP-001
      const shown = showRequirements(fx.root, { ids: ["WF-ALP-01", "SRQ-ALP-001"], chain: true, tests: true })
      assert.equal(shown.items.length, 2)
      const wfItem = shown.items.find((item) => item.id === "WF-ALP-01")!
      assert.equal(wfItem.kind, "WF")
      assert.equal(wfItem.workflowKind, "ui")
      assert.ok(wfItem.proofs?.some((p) => p.path === "test/ui.test.ts" && p.tagged))
      const text = formatShowText(shown)
      assert.match(text, /WF WF-ALP-01/)
      assert.match(text, /WORKFLOWS: WF-ALP-01/)

      // search finds WF-* by text and reverse --path
      const foundByText = searchRequirements(fx.root, { query: "audit loop" })
      assert.ok(foundByText.matches.some((m) => m.id === "WF-ALP-02"))
      const foundByPath = searchRequirements(fx.root, { path: "docs/AGENT-WORKFLOWS.md" })
      assert.ok(foundByPath.matches.some((m) => m.id === "WF-ALP-02"))

      // impact matches WORKFLOWS.md, DESIGN.md, and cmoniq-map src file back to affected workflow & SRQ
      const connectionData = makeConnectionData({
        extension: {
          state: "loaded",
          map: {
            roots: { workbench: fx.root },
            tools: {
              interfaces: [
                { from: "reqoncile", to: "reqcoon", type: "cli", src: "workbench:shared/map-bridge.ts" },
              ],
            },
          },
        },
      })
      const impact = lookupChangeStart(fx.root, {
        paths: ["shared/map-bridge.ts"],
        includeGit: false,
        connectionData,
      })
      assert.ok(
        impact.affected.some((entry) => entry.id === "SRQ-ALP-002"),
        `expected SRQ-ALP-002 in affected, got ${JSON.stringify(impact.affected.map((e) => e.id))}`,
      )
      assert.ok(
        impact.linkedArtefacts.workflows.some((w) => w.id === "WF-ALP-02"),
        "expected WF-ALP-02 in linkedArtefacts.workflows",
      )
    } finally {
      rmSync(fx.root, { recursive: true, force: true })
    }
  })

  it("validates cross-project Traces to: strictly via declared dependencies[], preserves --project checks, and wires show/search/impact", () => {
    const root = mkdtempSync(join(tmpdir(), "reqcoon-wf-xproj-"))
    try {
      const hubDir = join(root, "projects", "hub")
      const targetDir = join(root, "projects", "target")
      const peerDir = join(root, "projects", "peer")
      mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
      for (const dir of [hubDir, targetDir, peerDir]) {
        mkdirSync(join(dir, ".specify", "intent"), { recursive: true })
        mkdirSync(join(dir, ".specify", "use-cases"), { recursive: true })
        mkdirSync(join(dir, ".specify", "system-requirements"), { recursive: true })
        mkdirSync(join(dir, "src"), { recursive: true })
        mkdirSync(join(dir, "test"), { recursive: true })
      }

      writeFileSync(join(hubDir, "src", "hub.ts"), "export const hub = true\n")
      writeFileSync(join(hubDir, "test", "hub.test.ts"), "// WF-HUB-01\nexport const ok = true\n")
      writeFileSync(join(hubDir, ".specify", "intent", "PRQ-HUB-001.md"), "# PRQ-HUB-001 — Hub orchestration\n")
      writeFileSync(join(hubDir, ".specify", "use-cases", "UC-HUB-001.md"), "# UC-HUB-001 — Run workspace flow\n**Required by:** PRQ-HUB-001\n")
      writeFileSync(join(hubDir, ".specify", "system-requirements", "hub.md"), `${SRQ_HEADER}| SRQ-HUB-001 | Hub shall orchestrate target. | Test — test/hub.test.ts | UC-HUB-001 | implemented |\n`)

      writeFileSync(join(targetDir, "src", "target.ts"), "export const target = true\n")
      writeFileSync(join(targetDir, "test", "target.test.ts"), "export const ok = true\n")
      writeFileSync(join(targetDir, ".specify", "intent", "PRQ-TRG-001.md"), "# PRQ-TRG-001 — Target service\n")
      writeFileSync(join(targetDir, ".specify", "use-cases", "UC-TRG-001.md"), "# UC-TRG-001 — Handle target request\n**Required by:** PRQ-TRG-001\n")
      writeFileSync(
        join(targetDir, ".specify", "system-requirements", "target.md"),
        [
          SRQ_HEADER.trimEnd(),
          "| SRQ-TRG-001 | Target shall process orchestrated requests. | Test — test/target.test.ts | UC-TRG-001 | implemented |",
          "| SRQ-TRG-002 | Target shall keep independent status isolated. | Test — test/target.test.ts | UC-TRG-001 | implemented |",
        ].join("\n") + "\n",
      )

      writeFileSync(join(peerDir, "src", "peer.ts"), "export const peer = true\n")
      writeFileSync(join(peerDir, ".specify", "intent", "PRQ-PER-001.md"), "# PRQ-PER-001 — Undeclared peer\n")
      writeFileSync(join(peerDir, ".specify", "use-cases", "UC-PER-001.md"), "# UC-PER-001 — Peer flow\n**Required by:** PRQ-PER-001\n")
      writeFileSync(join(peerDir, ".specify", "system-requirements", "peer.md"), `${SRQ_HEADER}| SRQ-PER-001 | Peer shall stay separate. | unit | UC-PER-001 | implemented |\n`)

      const makeHubWf = (traces: string) =>
        [
          "# Hub Workflows",
          "",
          "## `WF-HUB-01` — Orchestrate target service",
          "",
          "- **Kind:** `agent`",
          `- **Traces to:** ${traces}`,
          "- **Actor & surfaces:** Agent · CLI",
          "- **Trigger:** Hub run starts",
          "- **Interaction budget:** `1` command",
          "- **Success criterion:** Target updated",
          "- **Proof:** `test/hub.test.ts` (`WF-HUB-01`)",
          "",
          "| Step | Surface | Action | State & Output | Next |",
          "|---|---|---|---|---|",
          "| 1 | CLI `hub run` | Dispatch target | Target completes | Done |",
          "",
          "- **Recovery & edge branches:**",
          "  - **Target down:** Exits 2 -> retry.",
        ].join("\n") + "\n"

      writeFileSync(join(hubDir, "WORKFLOWS.md"), makeHubWf("`UC-HUB-001`, `UC-TRG-001`, `SRQ-TRG-001`"))
      writeFileSync(
        join(root, ".reqcoon", "projects", "hub.json"),
        JSON.stringify(
          {
            system: { id: "hub", name: "Hub", prefix: "HUB", mode: "internal", root: "../../projects/hub" },
            paths: { workflows: "WORKFLOWS.md" },
            dependencies: [{ target: "target", kind: "other", reason: "Hub orchestrates target" }],
            coverage: { tracked_impl: ["src"] },
            links: [{ srq: "SRQ-HUB-001", impl: ["src/hub.ts"], unit_tests: ["test/hub.test.ts"] }],
          },
          null,
          2,
        ) + "\n",
      )
      writeFileSync(
        join(root, ".reqcoon", "projects", "target.json"),
        JSON.stringify(
          {
            system: { id: "target", name: "Target", prefix: "TRG", mode: "internal", root: "../../projects/target" },
            coverage: { tracked_impl: ["src"] },
            links: [
              { srq: "SRQ-TRG-001", impl: ["src/target.ts"], unit_tests: ["test/target.test.ts"] },
              { srq: "SRQ-TRG-002", impl: ["src/target.ts"], unit_tests: ["test/target.test.ts"] },
            ],
          },
          null,
          2,
        ) + "\n",
      )
      writeFileSync(
        join(root, ".reqcoon", "projects", "peer.json"),
        JSON.stringify(
          {
            system: { id: "peer", name: "Peer", prefix: "PER", mode: "internal", root: "../../projects/peer" },
            coverage: { tracked_impl: ["src"] },
            links: [{ srq: "SRQ-PER-001", impl: ["src/peer.ts"] }],
          },
          null,
          2,
        ) + "\n",
      )
      writeFileSync(
        join(root, ".reqcoon", "workspace.json"),
        JSON.stringify({ projects: ["projects/hub.json", "projects/target.json", "projects/peer.json"] }, null, 2) + "\n",
      )

      // 1. Permitted cross-project trace: zero findings, single-owner workflows, reverse attachment on target
      const ws = evaluateWorkspace(root, undefined, undefined, undefined, { connectionData: makeConnectionData() })
      const hubSys = ws.systems.find((s) => s.id === "hub")!
      const targetSys = ws.systems.find((s) => s.id === "target")!
      assert.equal(hubSys.findings.filter((f) => f.kind.includes("workflow")).length, 0)
      assert.equal(hubSys.workflows?.length, 1)
      assert.equal(hubSys.workflows?.[0]!.project, "hub")
      assert.equal(targetSys.workflows, undefined)
      const trgSrq1 = targetSys.srqs.find((s) => s.id === "SRQ-TRG-001")!
      const trgSrq2 = targetSys.srqs.find((s) => s.id === "SRQ-TRG-002")!
      assert.deepEqual(trgSrq1.workflows, ["WF-HUB-01"])
      assert.ok(trgSrq1.workflowHash)
      assert.equal(trgSrq2.workflows, undefined)
      assert.deepEqual(targetSys.prqs[0]!.directUcs[0]!.workflows, ["WF-HUB-01"])

      // 2. --project filtering preserves workspace cross-project validation
      const cliFiltered = JSON.parse(
        execFileSync(process.execPath, [CLI_PATH, "workflows", "--root", root, "--project", "hub", "--check", "--json"], {
          encoding: "utf8",
        }),
      ) as { ok: boolean; findings: unknown[] }
      assert.equal(cliFiltered.ok, true)
      assert.equal(cliFiltered.findings.length, 0)

      // 3. Standalone single-project evaluateSystem falls back to local .specify/ only
      const standalone = evaluateSystem(loadSystemManifest(join(root, ".reqcoon", "projects", "hub.json")), root)
      assert.ok(standalone.findings.some((f) => f.kind === "unknown-workflow-trace" && f.message.includes("SRQ-TRG-001")))

      // 4. Bidirectional show, search, and impact resolve owning project identity
      const shownTarget = showRequirements(root, { ids: ["SRQ-TRG-001"], project: "target" })
      assert.equal(shownTarget.items[0]!.workflows?.[0]!.id, "WF-HUB-01")
      assert.equal(shownTarget.items[0]!.workflows?.[0]!.project, "hub")
      assert.match(formatShowText(shownTarget), /WORKFLOWS: \[hub\] WF-HUB-01/)

      const shownWf = showRequirements(root, { ids: ["WF-HUB-01"], chain: true })
      assert.ok(shownWf.items[0]!.chain?.srqs.some((s) => s.id === "SRQ-TRG-001"))
      assert.ok(shownWf.items[0]!.chain?.ucs.some((u) => u.id === "UC-TRG-001"))

      const searched = searchRequirements(root, { path: "projects/hub/WORKFLOWS.md" })
      assert.ok(searched.matches.some((m) => m.id === "WF-HUB-01"))
      assert.ok(searched.matches.some((m) => m.id === "SRQ-TRG-001" && m.project === "target"))

      const forwardImpact = lookupChangeStart(root, { paths: ["projects/hub/WORKFLOWS.md"], includeGit: false })
      assert.ok(forwardImpact.affected.some((e) => e.id === "SRQ-TRG-001" && e.project === "target"))
      assert.ok(forwardImpact.linkedArtefacts.workflows.some((w) => w.id === "WF-HUB-01" && w.project === "hub"))

      const reverseImpact = lookupChangeStart(root, { paths: ["projects/target/src/target.ts"], includeGit: false })
      assert.ok(reverseImpact.linkedArtefacts.workflows.some((w) => w.id === "WF-HUB-01" && w.project === "hub"))

      // 5. Undeclared cross-project dependency emits undeclared-workflow-dependency; unknown emits unknown-workflow-trace
      writeFileSync(join(hubDir, "WORKFLOWS.md"), makeHubWf("`UC-HUB-001`, `SRQ-PER-001`, `SRQ-NOPE-999`"))
      const wsInvalid = evaluateWorkspace(root, undefined, undefined, undefined, { connectionData: makeConnectionData() })
      const hubInvalid = wsInvalid.systems.find((s) => s.id === "hub")!
      const peerSys = wsInvalid.systems.find((s) => s.id === "peer")!
      assert.ok(
        hubInvalid.findings.some(
          (f) => f.kind === "undeclared-workflow-dependency" && f.message.includes("peer") && f.message.includes("dependencies"),
        ),
      )
      assert.ok(hubInvalid.findings.some((f) => f.kind === "unknown-workflow-trace" && f.message.includes("SRQ-NOPE-999")))
      assert.equal(peerSys.srqs[0]!.workflows, undefined)
      assert.throws(
        () => execFileSync(process.execPath, [CLI_PATH, "workflows", "--root", root, "--project", "hub", "--check"], { stdio: "pipe" }),
        (err: { status?: number }) => err.status === 1,
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
