import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { loadSystemManifest } from "../src/core/manifest.js"
import { extractInlineReferences } from "../src/core/parser.js"
import { formatShowText, searchRequirements, showRequirements } from "../src/core/query.js"
import { evaluateSystem } from "../src/core/report.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import type { RecordsAuditReportRecord } from "../src/records/model.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"

/** Create a temporary workspace with one registered project using inline normative reference files. */
function makeReferenceWorkspace(): { root: string; projectDir: string; manifestPath: string } {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-ref-files-"))
  const projectDir = join(root, "projects", "demo")
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "vision"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "intent"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(projectDir, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(projectDir, "config"), { recursive: true })
  mkdirSync(join(projectDir, "src"), { recursive: true })

  writeFileSync(
    join(projectDir, "config", "catalog.json"),
    JSON.stringify({ version: 1, items: ["alpha"] }, null, 2) + "\n",
    "utf8",
  )
  writeFileSync(join(projectDir, "src", "main.ts"), "export const ok = true\n", "utf8")

  writeFileSync(
    join(projectDir, ".specify", "vision", "VIS-DMO-001-demo.md"),
    "---\ndraft_state: human-reviewed\nverified: 2026-12-18\n---\n\n# VIS-DMO-001 — Demo vision\n\nUses `ref:config/catalog.json`.\n",
    "utf8",
  )
  writeFileSync(
    join(projectDir, ".specify", "intent", "PRQ-DMO-001-demo.md"),
    "---\ndraft_state: human-reviewed\nverified: 2026-12-18\n---\n\n# PRQ-DMO-001 — Demo PRQ\n\n> **Vision:** VIS-DMO-001\n\nCatalog lives at ref:config/catalog.json.\n",
    "utf8",
  )
  writeFileSync(
    join(projectDir, ".specify", "use-cases", "UC-DMO-001-demo.md"),
    "---\ndraft_state: human-reviewed\nverified: 2026-12-18\n---\n\n# UC-DMO-001 — Demo UC\n\n> **Required by:** PRQ-DMO-001\n\nReads `ref:config/catalog.json`.\n",
    "utf8",
  )
  writeFileSync(
    join(projectDir, ".specify", "system-requirements", "demo.md"),
    [
      "---",
      "title: Demo SRQs",
      "draft_state: human-reviewed",
      "verified: 2026-12-18",
      "---",
      "",
      "| ID | Requirement | Verification | Serves | State |",
      "|---|---|---|---|---|",
      "| SRQ-DMO-001 | demo shall load the entries declared in `ref:config/catalog.json` and `ref:config/catalog.json`. | Test — `ref:config/catalog.json` | UC-DMO-001 | implemented |",
      "| SRQ-DMO-002 | demo shall report missing `ref:config/missing.json` and escaping `ref:../outside.json` and `ref:/etc/hosts`. | Test — none | UC-DMO-001 | open |",
    ].join("\n") + "\n",
    "utf8",
  )

  const manifestPath = join(root, ".reqcoon", "projects", "demo.json")
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        system: { id: "demo", name: "demo", prefix: "DMO", mode: "internal", root: "../../projects/demo" },
        links: [{ srq: "SRQ-DMO-001", impl: ["src/main.ts"] }],
      },
      null,
      2,
    ) + "\n",
    "utf8",
  )
  writeFileSync(
    join(root, ".reqcoon", "workspace.json"),
    JSON.stringify({ projects: ["projects/demo.json"] }, null, 2) + "\n",
    "utf8",
  )

  return { root, projectDir, manifestPath }
}

describe("normative reference files (SRQ-REQ-087) (WF-REQ-05)", () => {
  it("extracts deduplicated inline ref:<relative-path> declarations, strips sentence punctuation, and ignores placeholders", () => {
    const refs = extractInlineReferences(
      "Declares inline via `ref:<relative-path>`. Uses `ref:config/built-in-audit-catalog.json`, ref:config/other.json. Also ref:config/built-in-audit-catalog.json!",
    )
    assert.deepEqual(refs, ["config/built-in-audit-catalog.json", "config/other.json"])
  })

  it("hashes reference files separately without altering requirement hashes, detects broken/escaping refs, and marks audits outdated on edit", () => {
    const { root, projectDir, manifestPath } = makeReferenceWorkspace()
    try {
      const manifest = loadSystemManifest(manifestPath)
      const first = evaluateSystem(manifest, root)
      const srq1 = first.srqs.find((s) => s.id === "SRQ-DMO-001")!
      assert.equal(srq1.references.length, 1)
      assert.equal(srq1.references[0]!.path, "config/catalog.json")
      assert.equal(srq1.references[0]!.exists, true)
      assert.ok(srq1.references[0]!.sha256)

      // VIS, PRQ, UC nodes also carry references
      assert.equal(first.visions[0]!.references[0]!.path, "config/catalog.json")
      assert.equal(first.prqs[0]!.references[0]!.path, "config/catalog.json")
      assert.equal(first.prqs[0]!.directUcs[0]!.references[0]!.path, "config/catalog.json")

      // Broken and escaping references emit broken-link incidents without aborting evaluation
      const broken = first.findings.filter((f) => f.kind === "broken-link" && f.nodeId === "SRQ-DMO-002")
      assert.equal(broken.length, 3)
      assert.ok(broken.some((f) => f.path === "config/missing.json"))
      assert.ok(broken.some((f) => f.path === "../outside.json" && /escapes project root/i.test(f.message)))
      assert.ok(broken.some((f) => f.path === "/etc/hosts" && /escapes project root/i.test(f.message)))

      // Record an audit matching current hashes (including the normative reference file)
      const auditReport: RecordsAuditReportRecord = {
        id: "audit-1",
        kind: "audit-report",
        schemaVersion: 1,
        systemVersionId: "v1",
        startNode: "SRQ-DMO-001",
        result: "aligned",
        confidence: 95,
        evidence: "matches catalog",
        differences: [],
        auditor: "test-auditor",
        auditedAt: "2026-12-18T22:00:00.000Z",
        nodes: [
          { id: "SRQ-DMO-001", kind: "requirement", hash: srq1.srqHash },
          { id: "src/main.ts", kind: "implementation", hash: srq1.impl[0]!.sha256! },
          ...srq1.docs.map((doc) => ({ id: doc.path, kind: "document" as const, hash: doc.sha256! })),
          { id: "config/catalog.json", kind: "reference", hash: srq1.references[0]!.sha256! },
        ],
      }
      const records: WorkspaceRecords = {
        available: true,
        auditReports: [auditReport],
        alignmentReviews: [],
        requirementReviews: [],
        testReports: [],
        systemVersions: [],
        releaseNotes: [],
        proposals: [],
        proposalDecisions: [],
      }

      const beforeEdit = evaluateSystem(manifest, root, undefined, records)
      const srqBefore = beforeEdit.srqs.find((s) => s.id === "SRQ-DMO-001")!
      assert.equal(srqBefore.semanticAudit?.matchesCurrentHashes, true)

      // Modify the active JSON config reference file
      writeFileSync(
        join(projectDir, "config", "catalog.json"),
        JSON.stringify({ version: 2, items: ["alpha", "beta"] }, null, 2) + "\n",
        "utf8",
      )

      const afterEdit = evaluateSystem(manifest, root, undefined, records)
      const srqAfter = afterEdit.srqs.find((s) => s.id === "SRQ-DMO-001")!
      // Requirement's own text hash MUST NOT change when a reference file changes
      assert.equal(srqAfter.srqHash, srqBefore.srqHash)
      assert.equal(afterEdit.visions[0]!.contentHash, beforeEdit.visions[0]!.contentHash)
      assert.equal(afterEdit.prqs[0]!.contentHash, beforeEdit.prqs[0]!.contentHash)
      // Reference file's own hash changes and marks the audit outdated
      assert.notEqual(srqAfter.references[0]!.sha256, srqBefore.references[0]!.sha256)
      assert.notEqual(srqAfter.referenceHash, srqBefore.referenceHash)
      assert.equal(srqAfter.semanticAudit?.matchesCurrentHashes, false)
      assert.ok(srqAfter.staleReasons.some((r) => r.includes("REF")))

      // Exposed in show and search
      const shown = showRequirements(root, { ids: ["SRQ-DMO-001", "VIS-DMO-001"] })
      assert.equal(shown.items[0]!.references?.[0]?.path, "config/catalog.json")
      assert.match(formatShowText(shown), /REFERENCES: config\/catalog\.json/)
      const searched = searchRequirements(root, { path: "config/catalog.json" })
      assert.ok(searched.matches.some((m) => m.id === "SRQ-DMO-001"))
      assert.ok(searched.matches.some((m) => m.id === "VIS-DMO-001"))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it("includes committed normative reference files as reference nodes with hashes and bidirectional links in system-version snapshots", () => {
    const { root, projectDir } = makeReferenceWorkspace()
    try {
      execFileSync("git", ["init", "-q"], { cwd: root })
      execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root })
      execFileSync("git", ["config", "user.name", "Test"], { cwd: root })
      execFileSync("git", ["add", "."], { cwd: root })
      execFileSync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "init"], { cwd: root })

      const snap1 = buildSystemVersionSnapshot({
        system: "demo",
        manifestPath: ".reqcoon/projects/demo.json",
        repositories: [{ name: "demo", path: root }],
      })
      const refNode1 = snap1.snapshot?.nodes.find((n) => n.kind === "reference" && n.id === "projects/demo/config/catalog.json")
      assert.ok(refNode1, "snapshot should contain reference node for config/catalog.json")
      assert.ok(refNode1.links?.includes("SRQ-DMO-001"))
      assert.ok(refNode1.links?.includes("PRQ-DMO-001"))
      assert.ok(refNode1.links?.includes("VIS-DMO-001"))
      const srqNode1 = snap1.snapshot?.nodes.find((n) => n.id === "SRQ-DMO-001")!
      assert.ok(srqNode1.links?.includes("projects/demo/config/catalog.json"))

      // Edit the reference file and commit -> reference node hash changes, SRQ node hash stays identical
      writeFileSync(
        join(projectDir, "config", "catalog.json"),
        JSON.stringify({ version: 2, items: ["alpha", "beta"] }, null, 2) + "\n",
        "utf8",
      )
      execFileSync("git", ["add", "."], { cwd: root })
      execFileSync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "update catalog"], { cwd: root })

      const snap2 = buildSystemVersionSnapshot({
        system: "demo",
        manifestPath: ".reqcoon/projects/demo.json",
        repositories: [{ name: "demo", path: root }],
      })
      const refNode2 = snap2.snapshot?.nodes.find((n) => n.kind === "reference" && n.id === "projects/demo/config/catalog.json")!
      const srqNode2 = snap2.snapshot?.nodes.find((n) => n.id === "SRQ-DMO-001")!
      assert.notEqual(refNode2.hash, refNode1.hash)
      assert.equal(srqNode2.hash, srqNode1.hash)
      assert.notEqual(snap2.id, snap1.id)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
