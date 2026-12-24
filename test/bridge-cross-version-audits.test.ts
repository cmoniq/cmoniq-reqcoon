import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import {
  reqcoonCheckDrift,
  reqcoonListGaps,
  reqcoonProjectSummary,
  reqcoonShow,
} from "../src/bridge/readonly-bridge.js"
import {
  expectedRecordId,
  RECORDS_SCHEMA_VERSION,
  type RecordsAuditNode,
  type RecordsAuditReportRecord,
  type RecordsSnapshotNode,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import { buildVersionView } from "../src/records/version-view.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import { emptyWorkspace } from "./bridge-fixture.js"

/**
 * Cross-version audit lookup and monorepo path matching in the read-only bridge.
 *
 * Proves SRQ-REQ-008 across newer system versions while keeping buildVersionView
 * version-scoped (SRQ-REQ-065).
 */

function versionOf(
  system: string,
  commitHex: string,
  committedAt: string,
  nodes: readonly RecordsSnapshotNode[],
  name?: string,
): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    commits: [{ repository: "simon-workbench", commit: commitHex }],
    snapshot: { nodes },
    committedAt,
    ...(name ? { name } : {}),
  }
  return { ...base, id: expectedRecordId(base) }
}

function auditRecord(
  systemVersionId: string,
  startNode: string,
  nodes: readonly RecordsAuditNode[],
  result: "aligned" | "drifted",
  auditedAt: string,
  differences: readonly { evidence: string; nodes: string[] }[] = [],
): RecordsAuditReportRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId,
    startNode,
    nodes,
    result,
    confidence: 90,
    evidence: result === "aligned" ? "Aligned." : "Drifted.",
    differences,
    auditor: "reqoncile-quotapus",
    auditedAt,
  }
  return { ...base, id: expectedRecordId(base) }
}

function workspaceRecords(
  systemVersions: readonly RecordsSystemVersionRecord[],
  auditReports: readonly RecordsAuditReportRecord[],
): WorkspaceRecords {
  return {
    available: true,
    systemVersions,
    auditReports,
    testReports: [],
    releaseNotes: [],
    alignmentReviews: [],
    requirementReviews: [],
    proposals: [],
    proposalDecisions: [],
  }
}

test("audits from an earlier system version stay aligned or drifted on newer versions and mark changed monorepo files outdated", () => {
  const ws = emptyWorkspace()
  try {
    const v1 = versionOf("reqcoon", "1".repeat(40), "2026-12-22T10:00:00.000Z", [
      { id: "SRQ-REQ-001", kind: "requirement", hash: "req-1", text: "Unchanged.", links: ["08_devOps_projects/reqcoon/src/a.ts"] },
      { id: "SRQ-REQ-002", kind: "requirement", hash: "req-2", text: "Code changed.", links: ["08_devOps_projects/reqcoon/src/b.ts"] },
      { id: "SRQ-REQ-003", kind: "requirement", hash: "req-3", text: "Drifted.", links: ["08_devOps_projects/reqcoon/src/c.ts"] },
      { id: "SRQ-REQ-004", kind: "requirement", hash: "req-4", text: "New file linked.", links: ["08_devOps_projects/reqcoon/src/d.ts"] },
      { id: "08_devOps_projects/reqcoon/src/a.ts", kind: "implementation", hash: "file-a1" },
      { id: "08_devOps_projects/reqcoon/src/b.ts", kind: "implementation", hash: "file-b1" },
      { id: "08_devOps_projects/reqcoon/src/c.ts", kind: "implementation", hash: "file-c1" },
      { id: "08_devOps_projects/reqcoon/src/d.ts", kind: "implementation", hash: "file-d1" },
    ])
    const v2 = versionOf("reqcoon", "2".repeat(40), "2026-12-23T12:00:00.000Z", [
      { id: "SRQ-REQ-001", kind: "requirement", hash: "req-1", text: "Unchanged.", links: ["08_devOps_projects/reqcoon/src/a.ts"] },
      { id: "SRQ-REQ-002", kind: "requirement", hash: "req-2", text: "Code changed.", links: ["08_devOps_projects/reqcoon/src/b.ts"] },
      { id: "SRQ-REQ-003", kind: "requirement", hash: "req-3", text: "Drifted.", links: ["08_devOps_projects/reqcoon/src/c.ts"] },
      {
        id: "SRQ-REQ-004",
        kind: "requirement",
        hash: "req-4",
        text: "New file linked.",
        links: ["08_devOps_projects/reqcoon/src/d.ts", "08_devOps_projects/reqcoon/src/d2.ts"],
      },
      { id: "08_devOps_projects/reqcoon/src/a.ts", kind: "implementation", hash: "file-a1" },
      { id: "08_devOps_projects/reqcoon/src/b.ts", kind: "implementation", hash: "file-b2" },
      { id: "08_devOps_projects/reqcoon/src/c.ts", kind: "implementation", hash: "file-c1" },
      { id: "08_devOps_projects/reqcoon/src/d.ts", kind: "implementation", hash: "file-d1" },
      { id: "08_devOps_projects/reqcoon/src/d2.ts", kind: "implementation", hash: "file-d2" },
    ])

    // Audits were recorded on v1 with project-relative file paths (as reqoncile writes them).
    const audits = [
      auditRecord(v1.id, "SRQ-REQ-001", [
        { id: "SRQ-REQ-001", kind: "requirement", hash: "req-1" },
        { id: "src/a.ts", kind: "implementation", hash: "file-a1" },
      ], "aligned", "2026-12-22T11:00:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-002", [
        { id: "SRQ-REQ-002", kind: "requirement", hash: "req-2" },
        { id: "src/b.ts", kind: "implementation", hash: "file-b1" },
      ], "aligned", "2026-12-22T11:05:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-003", [
        { id: "SRQ-REQ-003", kind: "requirement", hash: "req-3" },
        { id: "src/c.ts", kind: "implementation", hash: "file-c1" },
      ], "drifted", "2026-12-22T11:10:00.000Z", [{ evidence: "Mismatch.", nodes: ["SRQ-REQ-003"] }]),
      auditRecord(v1.id, "SRQ-REQ-004", [
        { id: "SRQ-REQ-004", kind: "requirement", hash: "req-4" },
        { id: "src/d.ts", kind: "implementation", hash: "file-d1" },
      ], "aligned", "2026-12-22T11:15:00.000Z"),
    ]

    const records = workspaceRecords([v1, v2], audits)
    const options = { workspaceRoot: ws, records, allowProjects: ["reqcoon"] }

    const summary = reqcoonProjectSummary(options, "reqcoon").projects[0]!
    assert.equal(summary.state.systemVersion?.id, v2.id)
    assert.equal(summary.requirements, 4)
    assert.equal(summary.aligned, 1)
    assert.equal(summary.drifted, 1)
    assert.equal(summary.outdated, 2)
    assert.equal(summary.notAudited, 0)
    assert.deepEqual(summary.state.outdated, ["SRQ-REQ-002", "SRQ-REQ-004"])
    assert.ok(!summary.state.missing.some((entry) => entry.startsWith("no audit report for ")))

    const drift = reqcoonCheckDrift(options, ["reqcoon"])
    assert.equal(drift.overallState, "drifted")
    assert.equal(drift.totalIncidents, 1)
    assert.equal(drift.differences[0]?.requirement, "SRQ-REQ-003")

    const outdatedGaps = reqcoonListGaps(options, { project: "reqcoon", filter: "outdated" })
    assert.deepEqual(outdatedGaps.gaps.map((g) => g.id), ["SRQ-REQ-002", "SRQ-REQ-004"])

    const shown = reqcoonShow(options, { ids: ["SRQ-REQ-001", "SRQ-REQ-002", "SRQ-REQ-003", "SRQ-REQ-004"] })
    const byId = new Map(shown.requirements.map((r) => [r.id, r]))
    assert.equal(byId.get("SRQ-REQ-001")?.state, "aligned")
    assert.equal(byId.get("SRQ-REQ-002")?.state, "outdated")
    assert.equal(byId.get("SRQ-REQ-003")?.state, "drifted")
    assert.equal(byId.get("SRQ-REQ-004")?.state, "outdated")

    // buildVersionView remains strictly scoped to one system version (SRQ-REQ-065).
    const strictView = buildVersionView({ systemVersion: v2, records: [v1, v2, ...audits] })
    assert.equal(strictView.auditReports.length, 0)
    assert.ok(strictView.missing.includes("no audit report for SRQ-REQ-001"))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("newer audits supersede stale earlier audits and chain/self-file edits stay isolated per requirement", () => {
  const ws = emptyWorkspace()
  try {
    const v1 = versionOf("reqcoon", "3".repeat(40), "2026-12-22T10:00:00.000Z", [
      { id: "SRQ-REQ-010", kind: "requirement", hash: "r10-v1", text: "Req 10.", links: ["src/a.ts"] },
      { id: "SRQ-REQ-011", kind: "requirement", hash: "r11-v1", text: "Req 11.", links: ["src/b.ts"] },
      { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      { id: "src/b.ts", kind: "implementation", hash: "fb-1" },
    ])
    const v2 = versionOf("reqcoon", "4".repeat(40), "2026-12-23T12:00:00.000Z", [
      { id: "SRQ-REQ-010", kind: "requirement", hash: "r10-v2", text: "Req 10 updated.", links: ["src/a.ts"] },
      { id: "SRQ-REQ-011", kind: "requirement", hash: "r11-v1", text: "Req 11.", links: ["src/b.ts"] },
      { id: "src/a.ts", kind: "implementation", hash: "fa-2" },
      { id: "src/b.ts", kind: "implementation", hash: "fb-1" },
    ])

    const audits = [
      // Chain audit on v1 covering both SRQ-REQ-010 and SRQ-REQ-011 plus an old self-SRQ doc node.
      auditRecord(v1.id, "UC-REQ-001", [
        { id: "SRQ-REQ-010", kind: "requirement", hash: "r10-v1" },
        { id: "SRQ-REQ-011", kind: "requirement", hash: "r11-v1" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
        { id: "src/b.ts", kind: "implementation", hash: "fb-1" },
        { id: ".specify/system-requirements/reqcoon.md", kind: "document", hash: "old-srq-file" },
      ], "aligned", "2026-12-22T11:00:00.000Z"),
      // Fresh re-audit of SRQ-REQ-010 on v2 supersedes the stale v1 chain audit for SRQ-REQ-010.
      auditRecord(v2.id, "SRQ-REQ-010", [
        { id: "SRQ-REQ-010", kind: "requirement", hash: "r10-v2" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-2" },
      ], "aligned", "2026-12-23T13:00:00.000Z"),
    ]

    const records = workspaceRecords([v1, v2], audits)
    const options = { workspaceRoot: ws, records, allowProjects: ["reqcoon"] }
    const summary = reqcoonProjectSummary(options, "reqcoon").projects[0]!

    // SRQ-REQ-010 is freshly aligned on v2 (old v1 audit must not pollute outdatedAudits).
    // SRQ-REQ-011 stays aligned because only SRQ-REQ-010's file (src/a.ts) changed.
    assert.equal(summary.aligned, 2)
    assert.equal(summary.outdated, 0)
    assert.deepEqual(summary.state.outdated, [])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("cross-project audits remain isolated while orphan-version audits still match their own requirement", () => {
  const ws = emptyWorkspace()
  try {
    const reqcoonV1 = versionOf("reqcoon", "5".repeat(40), "2026-12-23T10:00:00.000Z", [
      { id: "SRQ-REQ-001", kind: "requirement", hash: "req-1", text: "Reqcoon rule.", links: ["src/index.ts"] },
      { id: "src/index.ts", kind: "implementation", hash: "idx-1" },
    ])
    const otherV1 = versionOf("other-project", "6".repeat(40), "2026-12-23T10:00:00.000Z", [
      { id: "SRQ-REQ-001", kind: "requirement", hash: "req-1", text: "Foreign collision.", links: ["src/index.ts"] },
      { id: "src/index.ts", kind: "implementation", hash: "idx-1" },
    ])
    const wotterV1 = versionOf("wotter", "7".repeat(40), "2026-12-23T10:00:00.000Z", [
      { id: "SRQ-WOT-003", kind: "requirement", hash: "wot-3", text: "Wotter rule.", links: [] },
    ])

    const audits = [
      // Audit owned by other-project must never bleed into reqcoon even if IDs collide.
      auditRecord(otherV1.id, "SRQ-REQ-001", [
        { id: "SRQ-REQ-001", kind: "requirement", hash: "req-1" },
        { id: "src/index.ts", kind: "implementation", hash: "idx-1" },
      ], "drifted", "2026-12-23T11:00:00.000Z", [{ evidence: "Foreign drift.", nodes: ["SRQ-REQ-001"] }]),
      // Audit whose systemVersionId was never stored on the records server still covers SRQ-WOT-003.
      auditRecord("system-version:missing-from-server", "SRQ-WOT-003", [
        { id: "SRQ-WOT-003", kind: "requirement", hash: "wot-3" },
      ], "aligned", "2026-12-23T11:05:00.000Z"),
    ]

    const records = workspaceRecords([reqcoonV1, otherV1, wotterV1], audits)
    const options = { workspaceRoot: ws, records, allowProjects: ["reqcoon", "wotter"] }

    const reqcoon = reqcoonProjectSummary(options, "reqcoon").projects[0]!
    assert.equal(reqcoon.notAudited, 1)
    assert.equal(reqcoon.drifted, 0)

    const wotter = reqcoonProjectSummary(options, "wotter").projects[0]!
    assert.equal(wotter.aligned, 1)
    assert.equal(wotter.notAudited, 0)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("MCP bridge keeps audits current on changed state, verification, or hash formula when wording and terms match", () => {
  const ws = emptyWorkspace()
  try {
    const v1 = versionOf("reqcoon", "8".repeat(40), "2026-12-22T10:00:00.000Z", [
      {
        id: "SRQ-REQ-020",
        kind: "requirement",
        hash: "h20-v1",
        text: "State change stays fresh.\nTest — v1",
        termsHash: "terms-same",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-021",
        kind: "requirement",
        hash: "h21-v1",
        text: "Verification change stays fresh.\nTest — v1",
        termsHash: "terms-same",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-022",
        kind: "requirement",
        hash: "h22-v1",
        text: "Formula change stays fresh.\nTest — v1",
        termsHash: "terms-same",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-023",
        kind: "requirement",
        hash: "h23-v1",
        text: "Legacy snapshot without termsHash.\nTest — v1",
        links: ["src/a.ts"],
      },
      { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
    ])
    const v2 = versionOf("reqcoon", "9".repeat(40), "2026-12-23T12:00:00.000Z", [
      // State cell changed -> definition hash changed, wording & termsHash identical.
      {
        id: "SRQ-REQ-020",
        kind: "requirement",
        hash: "h20-v2-state-changed",
        text: "State change stays fresh.\nTest — v1",
        termsHash: "terms-same",
        links: ["src/a.ts"],
      },
      // Verification cell changed -> second line & hash changed, wording & termsHash identical.
      {
        id: "SRQ-REQ-021",
        kind: "requirement",
        hash: "h21-v2-verif-changed",
        text: "Verification change stays fresh.\nTest — v2 tightened",
        termsHash: "terms-same",
        links: ["src/a.ts"],
      },
      // Hash formula changed -> hash differs from both v1 and audit, wording & termsHash identical.
      {
        id: "SRQ-REQ-022",
        kind: "requirement",
        hash: "h22-new-formula",
        text: "Formula change stays fresh.\nTest — v1",
        termsHash: "terms-same",
        links: ["src/a.ts"],
      },
      // Old snapshot lacked termsHash -> Terms comparison is skipped.
      {
        id: "SRQ-REQ-023",
        kind: "requirement",
        hash: "h23-v2",
        text: "Legacy snapshot without termsHash.\nTest — v2",
        termsHash: "terms-added-later",
        links: ["src/a.ts"],
      },
      { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
    ])

    const audits = [
      auditRecord(v1.id, "SRQ-REQ-020", [
        { id: "SRQ-REQ-020", kind: "requirement", hash: "h20-v1" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      ], "aligned", "2026-12-22T11:00:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-021", [
        { id: "SRQ-REQ-021", kind: "requirement", hash: "h21-v1" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      ], "aligned", "2026-12-22T11:05:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-022", [
        { id: "SRQ-REQ-022", kind: "requirement", hash: "h22-legacy-formula" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      ], "aligned", "2026-12-22T11:10:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-023", [
        { id: "SRQ-REQ-023", kind: "requirement", hash: "h23-v1" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      ], "aligned", "2026-12-22T11:15:00.000Z"),
    ]

    const records = workspaceRecords([v1, v2], audits)
    const options = { workspaceRoot: ws, records, allowProjects: ["reqcoon"] }

    const summary = reqcoonProjectSummary(options, "reqcoon").projects[0]!
    assert.equal(summary.aligned, 4)
    assert.equal(summary.outdated, 0)
    assert.deepEqual(summary.state.outdated, [])

    const shown = reqcoonShow(options, {
      ids: ["SRQ-REQ-020", "SRQ-REQ-021", "SRQ-REQ-022", "SRQ-REQ-023"],
    })
    for (const item of shown.requirements) {
      assert.equal(item.state, "aligned", `${item.id} must remain aligned`)
    }
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("MCP bridge marks audits outdated on changed wording, changed Terms (with termsHash), changed linked file, or missing audited snapshot", () => {
  const ws = emptyWorkspace()
  try {
    const v1 = versionOf("reqcoon", "a".repeat(40), "2026-12-22T10:00:00.000Z", [
      {
        id: "SRQ-REQ-030",
        kind: "requirement",
        hash: "h30-v1",
        text: "Original wording.\nTest — v1",
        termsHash: "terms-v1",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-031",
        kind: "requirement",
        hash: "h31-v1",
        text: "Terms changed.\nTest — v1",
        termsHash: "terms-v1",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-032",
        kind: "requirement",
        hash: "h32-v1",
        text: "File changed.\nTest — v1",
        termsHash: "terms-v1",
        links: ["src/b.ts"],
      },
      { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      { id: "src/b.ts", kind: "implementation", hash: "fb-1" },
    ])
    const v2 = versionOf("reqcoon", "b".repeat(40), "2026-12-23T12:00:00.000Z", [
      {
        id: "SRQ-REQ-030",
        kind: "requirement",
        hash: "h30-v2",
        text: "Updated wording.\nTest — v1",
        termsHash: "terms-v1",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-031",
        kind: "requirement",
        hash: "h31-v2",
        text: "Terms changed.\nTest — v1",
        termsHash: "terms-v2",
        links: ["src/a.ts"],
      },
      {
        id: "SRQ-REQ-032",
        kind: "requirement",
        hash: "h32-v1",
        text: "File changed.\nTest — v1",
        termsHash: "terms-v1",
        links: ["src/b.ts"],
      },
      {
        id: "SRQ-REQ-033",
        kind: "requirement",
        hash: "h33-v2",
        text: "Orphan audit.\nTest — v2",
        termsHash: "terms-v1",
        links: [],
      },
      { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      { id: "src/b.ts", kind: "implementation", hash: "fb-2" },
    ])

    const audits = [
      auditRecord(v1.id, "SRQ-REQ-030", [
        { id: "SRQ-REQ-030", kind: "requirement", hash: "h30-v1" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      ], "aligned", "2026-12-22T11:00:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-031", [
        { id: "SRQ-REQ-031", kind: "requirement", hash: "h31-v1" },
        { id: "src/a.ts", kind: "implementation", hash: "fa-1" },
      ], "aligned", "2026-12-22T11:05:00.000Z"),
      auditRecord(v1.id, "SRQ-REQ-032", [
        { id: "SRQ-REQ-032", kind: "requirement", hash: "h32-v1" },
        { id: "src/b.ts", kind: "implementation", hash: "fb-1" },
      ], "aligned", "2026-12-22T11:10:00.000Z"),
      auditRecord("system-version:missing-v0", "SRQ-REQ-033", [
        { id: "SRQ-REQ-033", kind: "requirement", hash: "h33-old" },
      ], "aligned", "2026-12-22T11:15:00.000Z"),
    ]

    const records = workspaceRecords([v1, v2], audits)
    const options = { workspaceRoot: ws, records, allowProjects: ["reqcoon"] }

    const summary = reqcoonProjectSummary(options, "reqcoon").projects[0]!
    assert.equal(summary.aligned, 0)
    assert.equal(summary.outdated, 4)
    assert.deepEqual(summary.state.outdated, [
      "SRQ-REQ-030",
      "SRQ-REQ-031",
      "SRQ-REQ-032",
      "SRQ-REQ-033",
    ])

    const gaps = reqcoonListGaps(options, { project: "reqcoon", filter: "outdated" })
    assert.deepEqual(
      gaps.gaps.map((g) => g.id),
      ["SRQ-REQ-030", "SRQ-REQ-031", "SRQ-REQ-032", "SRQ-REQ-033"],
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
