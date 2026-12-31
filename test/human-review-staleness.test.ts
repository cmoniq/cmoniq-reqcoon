import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  evaluateSystem,
  formatShowText,
  loadSystemManifest,
  showRequirements,
  type SystemManifest,
} from "../src/index.js"
import { reqcoonListGaps, reqcoonProjectSummary, reqcoonShow } from "../src/bridge/readonly-bridge.js"
import { combineFileHashes, hashArtefactText } from "../src/core/hash.js"
import { expectedRecordId, type RecordsSystemVersionRecord } from "../src/records/model.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import {
  alignmentReviewRecord,
  auditReportFor,
  emptyRecords,
  requirementReviewRecord,
} from "./records-helper.js"
import { writeConfig } from "./write-config.js"
import { auditOf, emptyWorkspace } from "./bridge-fixture.js"

/**
 * Proves TST-REQ-045: human requirement reviews become outdated when the requirement text
 * changes (for SRQ, PRQ, EPI, UC), and human alignment reviews become outdated when the
 * requirement text changes or when an audit finds an affecting change in the linked files —
 * never merely because a linked file changed without an affecting audit.
 */

const SRQ_ROWS = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |
`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
  records: WorkspaceRecords
}

function setupFixture(t: test.TestContext): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-req-045-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, "docs/req.md"), "# Core\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep core reliable\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Purpose:** Reliable core.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run core safely\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )
  writeFileSync(join(dir, ".specify/system-requirements/core.md"), SRQ_ROWS)

  const manifestPath = join(dir, ".reqcoon/projects/alpha.json")
  writeConfig(manifestPath, {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", root: "../..", tracked_impl: ["src"] },
    links: [{ srq: "SRQ-ALP-001", impl: ["src/a.ts"], tests: ["test/a.test.ts"], docs: ["docs/req.md"] }],
  })

  return { dir, manifest: loadSystemManifest(manifestPath), records: emptyRecords() }
}

function evaluateAlpha(fx: Fixture) {
  const report = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
  const srq = report.srqs.find((s) => s.id === "SRQ-ALP-001")!
  assert.ok(srq)
  return { report, srq }
}

test("TST-REQ-045: human requirement reviews go outdated when requirement text changes (SRQ, PRQ, EPI, UC) and stay current on code edits (WF-REQ-02)", (t) => {
  const fx = setupFixture(t)
  const initial = evaluateAlpha(fx)

  const prqHash = hashArtefactText(fx.dir, ".specify/intent.md")
  const epiHash = hashArtefactText(fx.dir, ".specify/epics/EPI-ALP-001.md")
  const ucHash = hashArtefactText(fx.dir, ".specify/use-cases/UC-ALP-001.md")

  fx.records = {
    ...fx.records,
    requirementReviews: [
      requirementReviewRecord({
        system: "alpha",
        srq: "SRQ-ALP-001",
        status: "accepted",
        reviewedAt: "2026-12-23T10:00:00.000Z",
        reviewer: "operator",
        srqHash: initial.srq.srqHash,
      }),
      requirementReviewRecord({
        system: "alpha",
        srq: "PRQ-ALP-001",
        status: "accepted",
        reviewedAt: "2026-12-23T10:00:00.000Z",
        reviewer: "operator",
        srqHash: prqHash,
      }),
      requirementReviewRecord({
        system: "alpha",
        srq: "EPI-ALP-001",
        status: "accepted",
        reviewedAt: "2026-12-23T10:00:00.000Z",
        reviewer: "operator",
        srqHash: epiHash,
      }),
      requirementReviewRecord({
        system: "alpha",
        srq: "UC-ALP-001",
        status: "disputed",
        reason: "Needs clearer boundary.",
        reviewedAt: "2026-12-23T10:00:00.000Z",
        reviewer: "operator",
        srqHash: ucHash,
      }),
    ],
  }

  // Fresh initially and stays fresh when linked code changes.
  writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 2\n")
  const afterCodeEdit = evaluateAlpha(fx)
  assert.equal(afterCodeEdit.srq.requirementReview.stale, false)
  assert.equal(afterCodeEdit.report.prqs[0]!.requirementReview.stale, false)
  assert.equal(afterCodeEdit.report.prqs[0]!.epics[0]!.requirementReview.stale, false)
  assert.equal(afterCodeEdit.report.prqs[0]!.epics[0]!.ucs[0]!.requirementReview.stale, false)

  // Edit requirement text for SRQ, PRQ, EPI, and UC -> all become outdated.
  writeFileSync(
    join(fx.dir, ".specify/system-requirements/core.md"),
    SRQ_ROWS.replace("Core exports a.", "Core exports a and validates it."),
  )
  writeFileSync(join(fx.dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep core strictly reliable\n")
  writeFileSync(
    join(fx.dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Purpose:** Strictly reliable core.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(fx.dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run core safely with checks\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )

  const afterTextEdit = evaluateAlpha(fx)
  assert.equal(afterTextEdit.srq.requirementReview.stale, true)
  assert.equal(afterTextEdit.report.prqs[0]!.requirementReview.stale, true)
  assert.equal(afterTextEdit.report.prqs[0]!.epics[0]!.requirementReview.stale, true)
  assert.equal(afterTextEdit.report.prqs[0]!.epics[0]!.ucs[0]!.requirementReview.stale, true)

  // `reqcoon show` surfaces `(outdated)` on the requirement review line.
  const shown = formatShowText(showRequirements(fx.dir, { ids: ["SRQ-ALP-001"], records: fx.records }))
  assert.match(shown, /Requirement review: human=accepted.*\(outdated\)/)
})

test("TST-REQ-045: human alignment review stays current on unaudited or non-affecting file edits and goes outdated on text change or affecting audit", (t) => {
  const fx = setupFixture(t)
  const initial = evaluateAlpha(fx)

  // Record a fulfilled human alignment review at T1.
  fx.records = {
    ...fx.records,
    alignmentReviews: [
      alignmentReviewRecord({
        system: "alpha",
        srq: "SRQ-ALP-001",
        status: "fulfilled",
        reviewedAt: "2026-12-23T10:00:00.000Z",
        reviewer: "operator",
        srqHash: initial.srq.srqHash,
        implHash: initial.srq.implHash,
        testHash: initial.srq.testHash,
        docHash: initial.srq.docHash,
      }),
    ],
  }
  assert.equal(evaluateAlpha(fx).srq.alignmentReview.stale, false)

  // An audit on the SAME unchanged files disagreeing with the human is disagreement, not an affecting change.
  fx.records = {
    ...fx.records,
    auditReports: [
      auditReportFor(initial.srq, {
        system: "alpha",
        result: "drifted",
        auditedAt: "2026-12-23T10:30:00.000Z",
      }),
    ],
  }
  assert.equal(evaluateAlpha(fx).srq.alignmentReview.stale, false)

  // Linked code changes with NO post-change audit -> alignment review stays NOT outdated.
  writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 1 // formatting refactor\n")
  const afterRefactor = evaluateAlpha(fx)
  assert.equal(afterRefactor.srq.alignmentReview.stale, false)

  // Post-change audit confirms `aligned` -> non-affecting change, review still NOT outdated.
  fx.records = {
    ...fx.records,
    auditReports: [
      ...fx.records.auditReports,
      auditReportFor(afterRefactor.srq, {
        system: "alpha",
        result: "aligned",
        auditedAt: "2026-12-23T11:00:00.000Z",
      }),
    ],
  }
  assert.equal(evaluateAlpha(fx).srq.alignmentReview.stale, false)

  // Linked code changes again and an audit finds `drifted` -> affecting change marks review outdated.
  writeFileSync(join(fx.dir, "src/a.ts"), "export const b = 999\n")
  const afterBreak = evaluateAlpha(fx)
  fx.records = {
    ...fx.records,
    auditReports: [
      ...fx.records.auditReports,
      auditReportFor(afterBreak.srq, {
        system: "alpha",
        result: "drifted",
        auditedAt: "2026-12-23T12:00:00.000Z",
      }),
    ],
  }
  const afterDriftedAudit = evaluateAlpha(fx)
  assert.equal(afterDriftedAudit.srq.alignmentReview.stale, true)

  const shown = formatShowText(showRequirements(fx.dir, { ids: ["SRQ-ALP-001"], records: fx.records }))
  assert.match(shown, /Alignment review: human=fulfilled.*\(outdated\)/)

  // Re-reviewing the new state clears staleness.
  fx.records = {
    ...fx.records,
    alignmentReviews: [
      ...fx.records.alignmentReviews,
      alignmentReviewRecord({
        system: "alpha",
        srq: "SRQ-ALP-001",
        status: "fulfilled",
        reviewedAt: "2026-12-23T13:00:00.000Z",
        reviewer: "operator",
        srqHash: afterDriftedAudit.srq.srqHash,
        implHash: afterDriftedAudit.srq.implHash,
        testHash: afterDriftedAudit.srq.testHash,
        docHash: afterDriftedAudit.srq.docHash,
      }),
    ],
  }
  assert.equal(evaluateAlpha(fx).srq.alignmentReview.stale, false)

  // Changing the requirement text itself immediately marks the alignment review outdated (even without an audit).
  writeFileSync(
    join(fx.dir, ".specify/system-requirements/core.md"),
    SRQ_ROWS.replace("Core exports a.", "Core exports a and b."),
  )
  assert.equal(evaluateAlpha(fx).srq.alignmentReview.stale, true)
})

test("TST-REQ-045: violated human alignment review goes outdated when an audit finds changed files now aligned", (t) => {
  const fx = setupFixture(t)
  const initial = evaluateAlpha(fx)

  fx.records = {
    ...fx.records,
    alignmentReviews: [
      alignmentReviewRecord({
        system: "alpha",
        srq: "SRQ-ALP-001",
        status: "violated",
        reviewedAt: "2026-12-23T10:00:00.000Z",
        reviewer: "operator",
        srqHash: initial.srq.srqHash,
        implHash: initial.srq.implHash,
        testHash: initial.srq.testHash,
        docHash: initial.srq.docHash,
      }),
    ],
  }
  // Unaudited code edit does not make the violated review outdated yet.
  writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 42\n")
  const afterFix = evaluateAlpha(fx)
  assert.equal(afterFix.srq.alignmentReview.stale, false)

  // Audit inspects the fix and reports `aligned` -> affects the human `violated` review.
  fx.records = {
    ...fx.records,
    auditReports: [
      auditReportFor(afterFix.srq, {
        system: "alpha",
        result: "aligned",
        auditedAt: "2026-12-23T11:00:00.000Z",
      }),
    ],
  }
  assert.equal(evaluateAlpha(fx).srq.alignmentReview.stale, true)
})

test("TST-REQ-045: read-only bridge marks alignment review outdated on audit-detected affecting change, not unaudited file change", (t) => {
  const ws = emptyWorkspace()
  t.after(() => rmSync(ws, { recursive: true, force: true }))

  const versionContent = {
    schemaVersion: 1,
    kind: "system-version" as const,
    id: "",
    system: "maple",
    commits: [{ repository: "maple", commit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }],
  }
  const version: RecordsSystemVersionRecord = {
    ...versionContent,
    id: expectedRecordId(versionContent),
    name: "Maple 2",
    snapshot: {
      nodes: [
        {
          id: "SRQ-PA-001",
          kind: "requirement",
          hash: "hash-req-same",
          text: "The bridge reads records.",
          links: ["src/bridge.ts"],
        },
        { id: "src/bridge.ts", kind: "implementation", hash: "hash-impl-new" },
      ],
    },
  }
  const oldImplHash = combineFileHashes([{ path: "src/bridge.ts", exists: true, sha256: "hash-impl-old" }])
  const emptyHash = combineFileHashes([])

  const review = alignmentReviewRecord({
    system: "maple",
    srq: "SRQ-PA-001",
    status: "fulfilled",
    reviewedAt: "2026-12-23T10:00:00.000Z",
    reviewer: "operator",
    srqHash: "hash-req-same",
    implHash: oldImplHash,
    testHash: emptyHash,
    docHash: emptyHash,
  })

  // Case 1: file changed in snapshot, no post-review audit -> NOT outdated.
  const withoutAudit: WorkspaceRecords = {
    ...emptyRecords(),
    systemVersions: [version],
    alignmentReviews: [review],
  }
  const shownBefore = reqcoonShow({ workspaceRoot: ws, records: withoutAudit, allowProjects: ["maple"] }, { ids: ["SRQ-PA-001"], project: "maple" })
  assert.equal(shownBefore.requirements[0]!.humanReviewOutdated, false)

  // Case 2: post-review audit reports `drifted` on the changed file -> outdated.
  const driftedAudit = {
    ...auditOf(version, "SRQ-PA-001", "hash-req-same", "drifted", "2026-12-23T11:00:00.000Z", [
      { evidence: "Bridge regressed.", nodes: ["SRQ-PA-001", "src/bridge.ts"] },
    ]),
    nodes: [
      { id: "SRQ-PA-001", kind: "requirement", hash: "hash-req-same" },
      { id: "src/bridge.ts", kind: "implementation", hash: "hash-impl-new" },
    ],
  }
  const withAudit: WorkspaceRecords = {
    ...withoutAudit,
    auditReports: [driftedAudit],
  }
  const shownAfter = reqcoonShow({ workspaceRoot: ws, records: withAudit, allowProjects: ["maple"] }, { ids: ["SRQ-PA-001"], project: "maple" })
  assert.equal(shownAfter.requirements[0]!.humanReviewOutdated, true)
  assert.equal(reqcoonProjectSummary({ workspaceRoot: ws, records: withAudit, allowProjects: ["maple"] }, "maple").projects[0]!.reviewOutdated, 1)
  assert.equal(reqcoonListGaps({ workspaceRoot: ws, records: withAudit, allowProjects: ["maple"] }, { project: "maple", filter: "review-outdated" }).totalGaps, 1)
})
