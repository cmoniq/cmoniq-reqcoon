import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import vm from "node:vm"
import {
  evaluateSystem,
  evaluateWorkspace,
  expectedRecordId,
  formatShowText,
  loadSystemManifest,
  RECORDS_SCHEMA_VERSION,
  renderCockpitHtml,
  reqcoonListGaps,
  reqcoonProjectSummary,
  showRequirements,
  writeTestResultFile,
  type RecordsAuditReportRecord,
  type RecordsSystemVersionRecord,
  type RecordsTestReportRecord,
  type SystemManifest,
  type WorkspaceRecords,
} from "../src/index.js"
import { runCli } from "./cli-helpers.js"
import { useTestCache } from "./cache-env.js"
import { writeConfig } from "./write-config.js"
import { emptyRecords } from "./records-helper.js"

/**
 * Proves TST-REQ-006, TST-REQ-008, TST-REQ-041 (SRQ-REQ-022 lives in `test/change-start-impact.test.ts`):
 * - SRQ-REQ-006: changed test results and whole-chain changes mark affected audits outdated while preserving unrelated neighbor freshness
 * - SRQ-REQ-008: PRQ, EPI, UC, and SRQ surface agentic audit state (verdict + confidence, not-audited, outdated)
 * - SRQ-REQ-041: per-project and all-projects summaries include documented states and test results
 */

test.beforeEach(() => {
  useTestCache()
})

function makeVersionRecord(
  system: string,
  commitHex: string,
  name: string,
  nodes: readonly { readonly id: string; readonly kind: string; readonly hash: string; readonly text?: string; readonly links?: readonly string[] }[],
): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    name,
    commits: [{ repository: system, commit: commitHex }],
    snapshot: { nodes },
  }
  return { ...base, id: expectedRecordId(base) }
}

function makeTestReport(input: {
  readonly systemVersionId: string
  readonly kindOfTest: "unit" | "deployment"
  readonly ranAt: string
  readonly results: readonly { readonly name: string; readonly status: "passed" | "failed" | "error" }[]
}): RecordsTestReportRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "test-report" as const,
    systemVersionId: input.systemVersionId,
    kindOfTest: input.kindOfTest,
    ranAt: input.ranAt,
    results: input.results,
  }
  return { ...base, id: expectedRecordId(base) }
}

function makeAuditRecord(input: {
  readonly systemVersionId: string
  readonly startNode: string
  readonly nodes: readonly { readonly id: string; readonly kind: string; readonly hash: string }[]
  readonly result: "aligned" | "drifted"
  readonly confidence: number
  readonly auditedAt: string
  readonly evidence?: string
}): RecordsAuditReportRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId: input.systemVersionId,
    startNode: input.startNode,
    nodes: input.nodes,
    result: input.result,
    confidence: input.confidence,
    evidence: input.evidence ?? "Audited chain.",
    differences:
      input.result === "drifted"
        ? [{ evidence: "Chain diverges from specification.", nodes: [input.startNode] }]
        : [],
    auditor: "reqoncile-test",
    auditedAt: input.auditedAt,
  }
  return { ...base, id: expectedRecordId(base) }
}

interface ChainFixture {
  readonly ws: string
  readonly projDir: string
  readonly manifest: SystemManifest
}

function setupChainWorkspace(): ChainFixture {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-chain-"))
  const projDir = join(ws, "repos", "alpha")
  mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "vision"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "intent"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "epics"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(projDir, "src"), { recursive: true })
  mkdirSync(join(projDir, "test"), { recursive: true })
  mkdirSync(join(projDir, "docs"), { recursive: true })
  mkdirSync(join(projDir, "config"), { recursive: true })

  writeFileSync(join(projDir, "src", "a.ts"), "export const a = 1\n")
  writeFileSync(join(projDir, "src", "b.ts"), "export const b = 2\n")
  writeFileSync(join(projDir, "test", "a.unit.test.ts"), "export const unitPass = true\n")
  writeFileSync(join(projDir, "test", "a.deploy.test.ts"), "export const deployPass = true\n")
  writeFileSync(join(projDir, "test", "b.unit.test.ts"), "export const bPass = true\n")
  writeFileSync(join(projDir, "docs", "guide.md"), "# Alpha Guide\n\nExplains alpha A.\n")
  writeFileSync(join(projDir, "docs", "other.md"), "# Other Guide\n")
  writeFileSync(join(projDir, "config", "rules.json"), '{"mode":"strict"}\n')

  writeFileSync(
    join(projDir, ".specify", "vision", "VIS-ALP-001.md"),
    "# VIS-ALP-001 — Keep alpha trustworthy\n\nVision statement.\n",
  )
  writeFileSync(
    join(projDir, ".specify", "intent", "PRQ-ALP-001.md"),
    "# PRQ-ALP-001 — Keep alpha verified end-to-end\n**Vision:** VIS-ALP-001\n\nPrimary intent.\n",
  )
  writeFileSync(
    join(projDir, ".specify", "intent", "PRQ-ALP-002.md"),
    "# PRQ-ALP-002 — Keep sibling module independent\n**Vision:** VIS-ALP-001\n\nSibling intent.\n",
  )
  writeFileSync(
    join(projDir, ".specify", "epics", "EPI-ALP-001.md"),
    "# EPI-ALP-001 — Alpha verification chain\n**Purpose:** Verify chain A.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(projDir, ".specify", "use-cases", "UC-ALP-001.md"),
    "# UC-ALP-001 — Verify module A\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n**Realised by:** `src/a.ts`\n",
  )
  writeFileSync(
    join(projDir, ".specify", "use-cases", "UC-ALP-002.md"),
    "# UC-ALP-002 — Verify sibling module B\n**Required by:** PRQ-ALP-002\n**Realised by:** `src/b.ts`\n",
  )
  writeFileSync(
    join(projDir, ".specify", "system-requirements", "core.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-ALP-001 | Alpha A shall enforce ref:config/rules.json. | Test — test/a.unit.test.ts | UC-ALP-001 | verified |\n" +
      "| SRQ-ALP-002 | Alpha B shall remain isolated. | Test — test/b.unit.test.ts | UC-ALP-002 | implemented |\n",
  )

  writeConfig(join(ws, ".reqcoon", "projects", "alpha.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal",
      root: "../../repos/alpha",
    },
    coverage: {
      tracked_impl: ["src"],
    },
    tests: {
      command: "npm test",
      cases: [
        { srq: "SRQ-ALP-001", command: "node --test dist/test/a.unit.test.js" },
        { srq: "SRQ-ALP-002", command: "node --test dist/test/b.unit.test.js" },
      ],
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.unit.test.ts", "test/a.deploy.test.ts"],
        docs: ["docs/guide.md"],
      },
      {
        srq: "SRQ-ALP-002",
        impl: ["src/b.ts"],
        tests: ["test/b.unit.test.ts"],
        docs: ["docs/other.md"],
      },
    ],
  })

  return {
    ws,
    projDir,
    manifest: loadSystemManifest(join(ws, ".reqcoon", "projects", "alpha.json")),
  }
}

test("SRQ-REQ-006: changed test results and upstream/chain edits mark affected audits outdated while preserving unrelated neighbor SRQ freshness", () => {
  const fx = setupChainWorkspace()
  try {
    const baseReport = evaluateSystem(fx.manifest, fx.ws)
    const srq1 = baseReport.srqs.find((s) => s.id === "SRQ-ALP-001")!
    const srq2 = baseReport.srqs.find((s) => s.id === "SRQ-ALP-002")!
    const vis1 = baseReport.visions.find((v) => v.id === "VIS-ALP-001")!
    const prq1 = baseReport.prqs.find((p) => p.id === "PRQ-ALP-001")!
    const epi1 = prq1.epics.find((e) => e.id === "EPI-ALP-001")!
    const uc1 = epi1.ucs.find((u) => u.id === "UC-ALP-001")!

    const v1 = makeVersionRecord("alpha", "a".repeat(40), "1.0.0", [
      { id: vis1.id, kind: "vision", hash: vis1.contentHash, text: vis1.title },
      { id: prq1.id, kind: "prq", hash: prq1.contentHash, text: prq1.title, links: [vis1.id] },
      {
        id: srq1.id,
        kind: "requirement",
        hash: srq1.srqHash,
        text: `${srq1.requirement}\n\nVerification: ${srq1.verification}`,
        links: [srq1.impl[0]!.path, srq1.tests[0]!.path, srq1.docs[0]!.path, prq1.id],
      },
      {
        id: srq2.id,
        kind: "requirement",
        hash: srq2.srqHash,
        text: `${srq2.requirement}\n\nVerification: ${srq2.verification}`,
        links: [srq2.impl[0]!.path, srq2.tests[0]!.path, srq2.docs[0]!.path],
      },
      { id: srq1.impl[0]!.path, kind: "implementation", hash: srq1.impl[0]!.sha256! },
      { id: srq1.tests[0]!.path, kind: "test", hash: srq1.tests[0]!.sha256! },
      { id: srq1.tests[1]!.path, kind: "test", hash: srq1.tests[1]!.sha256! },
      { id: srq1.docs[0]!.path, kind: "document", hash: srq1.docs[0]!.sha256! },
      { id: srq1.references[0]!.path, kind: "reference", hash: srq1.references[0]!.sha256! },
      { id: srq2.impl[0]!.path, kind: "implementation", hash: srq2.impl[0]!.sha256! },
      { id: srq2.tests[0]!.path, kind: "test", hash: srq2.tests[0]!.sha256! },
      { id: srq2.docs[0]!.path, kind: "document", hash: srq2.docs[0]!.sha256! },
    ])

    const chainAudit = makeAuditRecord({
      systemVersionId: v1.id,
      startNode: prq1.id,
      result: "aligned",
      confidence: 92,
      auditedAt: "2026-12-01T10:00:00.000Z",
      nodes: [
        { id: vis1.id, kind: "vision", hash: vis1.contentHash },
        { id: prq1.id, kind: "prq", hash: prq1.contentHash },
        { id: epi1.id, kind: "epic", hash: epi1.textHash },
        { id: uc1.id, kind: "use-case", hash: uc1.textHash },
        { id: srq1.id, kind: "requirement", hash: srq1.srqHash },
        { id: srq1.impl[0]!.path, kind: "implementation", hash: srq1.impl[0]!.sha256! },
        { id: srq1.tests[0]!.path, kind: "test", hash: srq1.tests[0]!.sha256! },
        { id: srq1.tests[1]!.path, kind: "test", hash: srq1.tests[1]!.sha256! },
        { id: srq1.docs[0]!.path, kind: "document", hash: srq1.docs[0]!.sha256! },
        { id: srq1.references[0]!.path, kind: "reference", hash: srq1.references[0]!.sha256! },
      ],
    })
    const siblingAudit = makeAuditRecord({
      systemVersionId: v1.id,
      startNode: srq2.id,
      result: "aligned",
      confidence: 95,
      auditedAt: "2026-12-01T10:00:00.000Z",
      nodes: [
        { id: srq2.id, kind: "requirement", hash: srq2.srqHash },
        { id: srq2.impl[0]!.path, kind: "implementation", hash: srq2.impl[0]!.sha256! },
        { id: srq2.tests[0]!.path, kind: "test", hash: srq2.tests[0]!.sha256! },
        { id: srq2.docs[0]!.path, kind: "document", hash: srq2.docs[0]!.sha256! },
      ],
    })
    const prePassTest = makeTestReport({
      systemVersionId: v1.id,
      kindOfTest: "unit",
      ranAt: "2026-12-01T09:00:00.000Z",
      results: [
        { name: "SRQ-ALP-001", status: "passed" },
        { name: "SRQ-ALP-002", status: "passed" },
      ],
    })

    const freshRecords: WorkspaceRecords = {
      ...emptyRecords(),
      systemVersions: [v1],
      auditReports: [chainAudit, siblingAudit],
      testReports: [prePassTest],
    }

    // Baseline: whole chain AND sibling are current.
    const fresh = evaluateSystem(fx.manifest, fx.ws, undefined, freshRecords)
    assert.equal(fresh.srqs.find((s) => s.id === "SRQ-ALP-001")!.semanticAudit?.matchesCurrentHashes, true)
    assert.equal(fresh.srqs.find((s) => s.id === "SRQ-ALP-002")!.semanticAudit?.matchesCurrentHashes, true)
    assert.equal(fresh.prqs.find((p) => p.id === "PRQ-ALP-001")!.agenticState.status, "aligned")
    assert.equal(fresh.prqs.find((p) => p.id === "PRQ-ALP-001")!.epics[0]!.agenticState.status, "aligned")
    assert.equal(fresh.prqs.find((p) => p.id === "PRQ-ALP-001")!.epics[0]!.ucs[0]!.agenticState.status, "aligned")

    // 1. A post-audit test-result transition (passed -> failed) on SRQ-ALP-001 marks SRQ-ALP-001
    //    and its whole chain outdated in both Cockpit and MCP bridge, while SRQ-ALP-002 stays current!
    const postFailTest = makeTestReport({
      systemVersionId: v1.id,
      kindOfTest: "unit",
      ranAt: "2026-12-01T11:00:00.000Z",
      results: [
        { name: "SRQ-ALP-001", status: "failed" },
        { name: "SRQ-ALP-002", status: "passed" },
      ],
    })
    const testChangedRecords: WorkspaceRecords = {
      ...freshRecords,
      testReports: [prePassTest, postFailTest],
    }
    const afterTestChange = evaluateSystem(fx.manifest, fx.ws, undefined, testChangedRecords)
    const srq1AfterTest = afterTestChange.srqs.find((s) => s.id === "SRQ-ALP-001")!
    const srq2AfterTest = afterTestChange.srqs.find((s) => s.id === "SRQ-ALP-002")!
    assert.equal(srq1AfterTest.semanticAudit?.matchesCurrentHashes, false)
    assert.equal(srq1AfterTest.agenticState.status, "outdated")
    assert.ok(
      srq1AfterTest.staleReasons.some((r) => r.includes("TEST_RESULT")),
      `expected TEST_RESULT in staleReasons, got ${JSON.stringify(srq1AfterTest.staleReasons)}`,
    )
    assert.equal(afterTestChange.prqs.find((p) => p.id === "PRQ-ALP-001")!.agenticState.status, "outdated")
    assert.equal(afterTestChange.prqs.find((p) => p.id === "PRQ-ALP-001")!.epics[0]!.agenticState.status, "outdated")
    assert.equal(afterTestChange.prqs.find((p) => p.id === "PRQ-ALP-001")!.epics[0]!.ucs[0]!.agenticState.status, "outdated")
    // Unrelated neighbor SRQ stays current!
    assert.equal(srq2AfterTest.semanticAudit?.matchesCurrentHashes, true)
    assert.equal(srq2AfterTest.agenticState.status, "aligned")

    // Verify MCP bridge also marks SRQ-ALP-001 outdated when test result changes while keeping SRQ-ALP-002 aligned.
    const bridgeGaps = reqcoonListGaps(
      { workspaceRoot: fx.ws, records: testChangedRecords, allowProjects: ["alpha"] },
      { project: "alpha", filter: "outdated" },
    )
    assert.deepEqual(bridgeGaps.gaps.map((g) => g.id), ["SRQ-ALP-001"])
    const bridgeSummary = reqcoonProjectSummary(
      { workspaceRoot: fx.ws, records: testChangedRecords, allowProjects: ["alpha"] },
      "alpha",
    )
    assert.equal(bridgeSummary.projects[0]!.outdated, 1)
    assert.equal(bridgeSummary.projects[0]!.aligned, 1)

    // 2. Upstream chain edit (editing UC-ALP-001) marks SRQ-ALP-001 and PRQ/EPI/UC outdated,
    //    while preserving unrelated neighbor SRQ-ALP-002 freshness!
    writeFileSync(
      join(fx.projDir, ".specify", "use-cases", "UC-ALP-001.md"),
      "# UC-ALP-001 — Verify module A with stricter policy\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n**Realised by:** `src/a.ts`\n",
    )
    const afterUcEdit = evaluateSystem(fx.manifest, fx.ws, undefined, freshRecords)
    const srq1AfterUc = afterUcEdit.srqs.find((s) => s.id === "SRQ-ALP-001")!
    const srq2AfterUc = afterUcEdit.srqs.find((s) => s.id === "SRQ-ALP-002")!
    assert.equal(srq1AfterUc.semanticAudit?.matchesCurrentHashes, false)
    assert.equal(srq1AfterUc.agenticState.status, "outdated")
    assert.ok(
      srq1AfterUc.staleReasons.some((r) => r.includes("CHAIN")),
      `expected CHAIN in staleReasons, got ${JSON.stringify(srq1AfterUc.staleReasons)}`,
    )
    assert.equal(afterUcEdit.prqs.find((p) => p.id === "PRQ-ALP-001")!.agenticState.status, "outdated")
    assert.equal(afterUcEdit.prqs.find((p) => p.id === "PRQ-ALP-001")!.epics[0]!.agenticState.status, "outdated")
    assert.equal(afterUcEdit.prqs.find((p) => p.id === "PRQ-ALP-001")!.epics[0]!.ucs[0]!.agenticState.status, "outdated")
    assert.equal(srq2AfterUc.semanticAudit?.matchesCurrentHashes, true)
    assert.equal(srq2AfterUc.agenticState.status, "aligned")
  } finally {
    rmSync(fx.ws, { recursive: true, force: true })
  }
})

test("SRQ-REQ-008: PRQ, EPI, UC, and SRQ surface agentic audit state (aligned/drifted + confidence, not-audited, outdated) in report, show, and Cockpit DOM", () => {
  const fx = setupChainWorkspace()
  try {
    // 1. Before any audits: all four requirement tiers report not-audited.
    const unaudited = evaluateWorkspace(fx.ws, undefined, undefined, emptyRecords())
    const sys0 = unaudited.systems[0]!
    assert.equal(sys0.prqs[0]!.agenticState.status, "not-audited")
    assert.equal(sys0.prqs[0]!.epics[0]!.agenticState.status, "not-audited")
    assert.equal(sys0.prqs[0]!.epics[0]!.ucs[0]!.agenticState.status, "not-audited")
    assert.equal(sys0.srqs[0]!.agenticState.status, "not-audited")

    const showUnaudited = showRequirements(fx.ws, {
      ids: ["PRQ-ALP-001", "EPI-ALP-001", "UC-ALP-001", "SRQ-ALP-001"],
      records: emptyRecords(),
    })
    assert.equal(showUnaudited.items.length, 4)
    for (const item of showUnaudited.items) {
      assert.equal(item.agenticState?.status, "not-audited")
    }
    const unauditedText = formatShowText(showUnaudited)
    assert.match(unauditedText, /EPI EPI-ALP-001/)
    assert.match(unauditedText, /Agentic state: not-audited/)

    // 2. With a current chain audit (aligned 92%) on PRQ-ALP-001..SRQ-ALP-001 and a drifted audit (81%) on PRQ-ALP-002..UC-ALP-002:
    const vis1 = sys0.visions[0]!
    const prq1 = sys0.prqs.find((p) => p.id === "PRQ-ALP-001")!
    const epi1 = prq1.epics[0]!
    const uc1 = epi1.ucs[0]!
    const srq1 = sys0.srqs.find((s) => s.id === "SRQ-ALP-001")!
    const prq2 = sys0.prqs.find((p) => p.id === "PRQ-ALP-002")!
    const uc2 = prq2.directUcs[0]!
    const srq2 = sys0.srqs.find((s) => s.id === "SRQ-ALP-002")!
    const v1 = makeVersionRecord("alpha", "b".repeat(40), "1.0.0", [])

    const alignedAudit = makeAuditRecord({
      systemVersionId: v1.id,
      startNode: prq1.id,
      result: "aligned",
      confidence: 92,
      auditedAt: "2026-12-01T10:00:00.000Z",
      nodes: [
        { id: vis1.id, kind: "vision", hash: vis1.contentHash },
        { id: prq1.id, kind: "prq", hash: prq1.contentHash },
        { id: epi1.id, kind: "epic", hash: epi1.textHash },
        { id: uc1.id, kind: "use-case", hash: uc1.textHash },
        { id: srq1.id, kind: "requirement", hash: srq1.srqHash },
        { id: srq1.impl[0]!.path, kind: "implementation", hash: srq1.impl[0]!.sha256! },
        { id: srq1.tests[0]!.path, kind: "test", hash: srq1.tests[0]!.sha256! },
        { id: srq1.tests[1]!.path, kind: "test", hash: srq1.tests[1]!.sha256! },
        { id: srq1.docs[0]!.path, kind: "document", hash: srq1.docs[0]!.sha256! },
        { id: srq1.references[0]!.path, kind: "reference", hash: srq1.references[0]!.sha256! },
      ],
    })
    const driftedAudit = makeAuditRecord({
      systemVersionId: v1.id,
      startNode: prq2.id,
      result: "drifted",
      confidence: 81,
      auditedAt: "2026-12-01T10:00:00.000Z",
      nodes: [
        { id: prq2.id, kind: "prq", hash: prq2.contentHash },
        { id: uc2.id, kind: "use-case", hash: uc2.textHash },
        { id: srq2.id, kind: "requirement", hash: srq2.srqHash },
        { id: srq2.impl[0]!.path, kind: "implementation", hash: srq2.impl[0]!.sha256! },
        { id: srq2.tests[0]!.path, kind: "test", hash: srq2.tests[0]!.sha256! },
        { id: srq2.docs[0]!.path, kind: "document", hash: srq2.docs[0]!.sha256! },
      ],
    })
    const records: WorkspaceRecords = {
      ...emptyRecords(),
      systemVersions: [v1],
      auditReports: [alignedAudit, driftedAudit],
    }

    const showAudited = showRequirements(fx.ws, {
      ids: ["PRQ-ALP-001", "EPI-ALP-001", "UC-ALP-001", "SRQ-ALP-001", "PRQ-ALP-002", "UC-ALP-002"],
      chain: true,
      records,
    })
    const byId = new Map(showAudited.items.map((item) => [item.id, item]))
    assert.equal(byId.get("PRQ-ALP-001")!.agenticState?.status, "aligned")
    assert.equal(byId.get("PRQ-ALP-001")!.agenticState?.confidence, 92)
    assert.equal(byId.get("EPI-ALP-001")!.agenticState?.status, "aligned")
    assert.equal(byId.get("EPI-ALP-001")!.agenticState?.confidence, 92)
    assert.equal(byId.get("EPI-ALP-001")!.chain?.ucs.map((u) => u.id).includes("UC-ALP-001"), true)
    assert.equal(byId.get("UC-ALP-001")!.agenticState?.status, "aligned")
    assert.equal(byId.get("SRQ-ALP-001")!.agenticState?.status, "aligned")
    assert.equal(byId.get("PRQ-ALP-002")!.agenticState?.status, "drifted")
    assert.equal(byId.get("PRQ-ALP-002")!.agenticState?.confidence, 81)
    assert.equal(byId.get("UC-ALP-002")!.agenticState?.status, "drifted")

    const auditedText = formatShowText(showAudited)
    assert.match(auditedText, /Agentic state: aligned \(confidence=92%\)/)
    assert.match(auditedText, /Agentic state: drifted \(confidence=81%\)/)

    // 3. Verify Cockpit DOM rendering of PRQ/EPI/UC agentic states (aligned, drifted, outdated) & audit card.
    const report = evaluateWorkspace(fx.ws, undefined, undefined, records)
    const html = renderCockpitHtml(report)
    const start = html.indexOf("<script>")
    const end = html.indexOf("</script>")
    const script = html.slice(start + "<script>".length, end)
    assert.doesNotThrow(() => new vm.Script(script))

    const ctx = vm.createContext({
      esc: (v: unknown) => String(v ?? ""),
      lcSvgIcon: () => "",
      alignmentIconId: () => "ico-st-aligned",
      alignmentLabel: (s: string) => s,
      explainBoxHtml: (_cls: string, _ico: string, body: string) => body,
      renderRequirementReviewSection: () => "",
      renderProposalSection: () => "",
      renderRattorneyWipCard: () => "",
      rattorneyTasksLink: () => "",
      extVisible: { reqoncile: true, rattorney: false },
    })
    const extractFn = (name: string): string => {
      const i = script.indexOf(`function ${name}(`)
      assert.ok(i >= 0, `expected client function ${name}`)
      const next = script.indexOf("\nfunction ", i + 1)
      return script.slice(i, next >= 0 ? next : script.length)
    }
    const fns = new vm.Script(
      [
        extractFn("findArtefact"),
        extractFn("renderAgenticStateBadge"),
        extractFn("renderReqoncileAuditCard"),
        extractFn("renderArtefactNodeDetail"),
        ";({ renderArtefactNodeDetail })",
      ].join("\n"),
    ).runInContext(ctx) as { renderArtefactNodeDetail: (sys: unknown, kind: string, id: string) => string }

    const sys = report.systems[0]!
    const prqHtml = fns.renderArtefactNodeDetail(sys, "PRQ", "PRQ-ALP-001")
    const epiHtml = fns.renderArtefactNodeDetail(sys, "EPI", "EPI-ALP-001")
    const ucHtml = fns.renderArtefactNodeDetail(sys, "UC", "UC-ALP-001")
    const driftedPrqHtml = fns.renderArtefactNodeDetail(sys, "PRQ", "PRQ-ALP-002")

    assert.match(prqHtml, /data-agentic-state="aligned"/)
    assert.match(prqHtml, /92%/)
    assert.match(prqHtml, /Semantic Audit \(reqoncile\)/)
    assert.match(epiHtml, /data-agentic-state="aligned"/)
    assert.match(epiHtml, /Semantic Audit \(reqoncile\)/)
    assert.match(ucHtml, /data-agentic-state="aligned"/)
    assert.match(driftedPrqHtml, /data-agentic-state="drifted"/)
    assert.match(driftedPrqHtml, /81%/)

    // Edit src/a.ts and confirm PRQ/EPI/UC flip to outdated in show + DOM.
    writeFileSync(join(fx.projDir, "src", "a.ts"), "export const a = 999\n")
    const reportOutdated = evaluateWorkspace(fx.ws, undefined, undefined, records)
    const prqOutdatedHtml = fns.renderArtefactNodeDetail(reportOutdated.systems[0]!, "PRQ", "PRQ-ALP-001")
    assert.match(prqOutdatedHtml, /data-agentic-state="outdated"/)
    assert.match(prqOutdatedHtml, /audit outdated/)
    const showOutdated = showRequirements(fx.ws, { ids: ["EPI-ALP-001"], records })
    assert.equal(showOutdated.items[0]!.agenticState?.status, "outdated")
    assert.match(formatShowText(showOutdated), /Agentic state: outdated \(last=aligned, confidence=92%\)/)
  } finally {
    rmSync(fx.ws, { recursive: true, force: true })
  }
})

test("SRQ-REQ-041: multi-project and all-projects summaries include documented states and test results in engine, CLI text, and CLI JSON", async () => {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-multi-summary-"))
  try {
    mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
    mkdirSync(join(ws, ".reqcoon", "test-results"), { recursive: true })

    // Project alpha: 1 verified (passed), 1 partial (failed)
    const alphaDir = join(ws, "repos", "alpha")
    mkdirSync(join(alphaDir, ".specify", "use-cases"), { recursive: true })
    mkdirSync(join(alphaDir, ".specify", "system-requirements"), { recursive: true })
    mkdirSync(join(alphaDir, "src"), { recursive: true })
    mkdirSync(join(alphaDir, "test"), { recursive: true })
    writeFileSync(join(alphaDir, "src", "a.ts"), "export const a = 1\n")
    writeFileSync(join(alphaDir, "test", "a.test.ts"), "export const t = 1\n")
    writeFileSync(join(alphaDir, ".specify", "intent.md"), "# PRQ-ALP-001 — Alpha\n")
    writeFileSync(join(alphaDir, ".specify", "use-cases", "UC-ALP-001.md"), "# UC-ALP-001 — Alpha UC\n**Required by:** PRQ-ALP-001\n")
    writeFileSync(
      join(alphaDir, ".specify", "system-requirements", "alpha.md"),
      "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
        "| SRQ-ALP-001 | Alpha verified req. | Test | UC-ALP-001 | verified |\n" +
        "| SRQ-ALP-002 | Alpha partial req. | Test | UC-ALP-001 | partial |\n",
    )
    writeConfig(join(ws, ".reqcoon", "projects", "alpha.json"), {
      system: { id: "alpha", name: "Alpha", prefix: "ALP", mode: "internal", root: "../../repos/alpha" },
      coverage: { tracked_impl: ["src"] },
      tests: { command: "npm test" },
      links: [
        { srq: "SRQ-ALP-001", impl: ["src/a.ts"], tests: ["test/a.test.ts"] },
        { srq: "SRQ-ALP-002", impl: ["src/a.ts"], tests: ["test/a.test.ts"] },
      ],
    })
    writeTestResultFile(join(ws, ".reqcoon", "test-results", "alpha.json"), {
      schemaVersion: 1,
      system: "alpha",
      generatedAt: "2026-12-01T12:00:00.000Z",
      command: "npm test",
      status: "failed",
      exitCode: 1,
      durationMs: 100,
      output: "partial fail",
      cases: [
        { srq: "SRQ-ALP-001", status: "passed", exitCode: 0 },
        { srq: "SRQ-ALP-002", status: "failed", exitCode: 1 },
      ],
    })

    // Project beta: 1 implemented (unknown/unrun), 1 open (unknown), 1 ai-generated (passed)
    const betaDir = join(ws, "repos", "beta")
    mkdirSync(join(betaDir, ".specify", "use-cases"), { recursive: true })
    mkdirSync(join(betaDir, ".specify", "system-requirements"), { recursive: true })
    mkdirSync(join(betaDir, "src"), { recursive: true })
    mkdirSync(join(betaDir, "test"), { recursive: true })
    writeFileSync(join(betaDir, "src", "b.ts"), "export const b = 1\n")
    writeFileSync(join(betaDir, "test", "b.test.ts"), "export const t = 1\n")
    writeFileSync(join(betaDir, ".specify", "intent.md"), "# PRQ-BET-001 — Beta\n")
    writeFileSync(join(betaDir, ".specify", "use-cases", "UC-BET-001.md"), "# UC-BET-001 — Beta UC\n**Required by:** PRQ-BET-001\n")
    writeFileSync(
      join(betaDir, ".specify", "system-requirements", "beta.md"),
      "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
        "| SRQ-BET-001 | Beta implemented req. | Test | UC-BET-001 | implemented |\n" +
        "| SRQ-BET-002 | Beta open req. | Test | UC-BET-001 | open |\n" +
        "| SRQ-BET-003 | Beta draft req. | Test | UC-BET-001 | ai-generated |\n",
    )
    writeConfig(join(ws, ".reqcoon", "projects", "beta.json"), {
      system: { id: "beta", name: "Beta", prefix: "BET", mode: "internal", root: "../../repos/beta" },
      coverage: { tracked_impl: ["src"] },
      tests: { command: "npm test" },
      links: [
        { srq: "SRQ-BET-001", impl: ["src/b.ts"] },
        { srq: "SRQ-BET-003", impl: ["src/b.ts"], tests: ["test/b.test.ts"] },
      ],
    })
    writeTestResultFile(join(ws, ".reqcoon", "test-results", "beta.json"), {
      schemaVersion: 1,
      system: "beta",
      generatedAt: "2026-12-01T12:00:00.000Z",
      command: "npm test",
      status: "passed",
      exitCode: 0,
      durationMs: 50,
      output: "ok",
      cases: [{ srq: "SRQ-BET-003", status: "passed", exitCode: 0 }],
    })

    const report = evaluateWorkspace(ws)
    assert.equal(report.systems.length, 2)
    // Per-project documented states & test results:
    const alpha = report.systems.find((s) => s.id === "alpha")!
    const beta = report.systems.find((s) => s.id === "beta")!
    assert.deepEqual(alpha.rollup.documentedStates, {
      proposed: 0,
      planned: 0,
      open: 0,
      partial: 1,
      blocked: 0,
      implemented: 0,
      verified: 1,
      violated: 0,
      declined: 0,
      aiGenerated: 0,
      other: 0,
    })
    assert.equal(alpha.rollup.testResults.passed, 1)
    assert.equal(alpha.rollup.testResults.failed, 1)
    assert.equal(alpha.rollup.testResults.unknown, 0)

    assert.deepEqual(beta.rollup.documentedStates, {
      proposed: 0,
      planned: 0,
      open: 1,
      partial: 0,
      blocked: 0,
      implemented: 1,
      verified: 0,
      violated: 0,
      declined: 0,
      aiGenerated: 1,
      other: 0,
    })
    assert.equal(beta.rollup.testResults.passed, 1)
    assert.equal(beta.rollup.testResults.failed, 0)
    assert.equal(beta.rollup.testResults.unknown, 2)

    // All-projects aggregate rollup:
    assert.equal(report.rollup.total, 5)
    assert.deepEqual(report.rollup.documentedStates, {
      proposed: 0,
      planned: 0,
      open: 1,
      partial: 1,
      blocked: 0,
      implemented: 1,
      verified: 1,
      violated: 0,
      declined: 0,
      aiGenerated: 1,
      other: 0,
    })
    assert.equal(report.rollup.testResults.passed, 2)
    assert.equal(report.rollup.testResults.failed, 1)
    assert.equal(report.rollup.testResults.unknown, 2)

    // CLI plain-text & JSON all-projects summary:
    const textRun = await runCli(["report", "--root", ws])
    assert.equal(textRun.code, 0, textRun.stderr)
    assert.match(textRun.stdout, /Overall \(2 project\(s\)\):.*0\/5 aligned/)
    assert.match(textRun.stdout, /Documented states: 1 verified, 1 implemented, 1 partial, 1 open, .*1 ai-generated/)
    assert.match(textRun.stdout, /Test results: 2 passed, 1 failed, 2 unknown/)
    assert.match(textRun.stdout, /- alpha \(Alpha\):/)
    assert.match(textRun.stdout, /- beta \(Beta\):/)

    const jsonRun = await runCli(["report", "--root", ws, "--json"])
    assert.equal(jsonRun.code, 0, jsonRun.stderr)
    const parsed = JSON.parse(jsonRun.stdout) as {
      rollup: { documentedStates: Record<string, number>; testResults: { passed: number; failed: number; unknown: number } }
      systems: Array<{ id: string; rollup: { documentedStates: Record<string, number> } }>
    }
    assert.equal(parsed.rollup.documentedStates.verified, 1)
    assert.equal(parsed.rollup.documentedStates.aiGenerated, 1)
    assert.equal(parsed.rollup.testResults.passed, 2)
    assert.equal(parsed.rollup.testResults.failed, 1)
    assert.equal(parsed.systems.length, 2)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
