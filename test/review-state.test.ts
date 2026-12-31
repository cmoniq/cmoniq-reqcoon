import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest, type SystemManifest } from "../src/index.js"
import {
  auditReportFor,
  alignmentReviewRecord,
  emptyRecords,
  recordsWithAlignmentReviews,
  unavailableRecords,
} from "./records-helper.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"

/**
 * The human reviews of the service, as the report reads them.
 *
 * The reviews live in the service of the records now: the report reads them there and
 * from nowhere else. A service that cannot be reached leaves the review unknown — and
 * unknown is not the same as unreviewed.
 * Proves TST-REQ-043 — the system requirements whose proof this suite carries.
 */

const SRQ_ROWS = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |
`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
  /** The records of the service of the records. */
  records: WorkspaceRecords
}

function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-review-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, "docs/req.md"), "# The core\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep the core reliable\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Purpose:** The core stays verified.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )
  writeFileSync(join(dir, ".specify/system-requirements/core.md"), SRQ_ROWS)

  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"],
        docs: ["docs/req.md"]
      }
    ]
  })

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")), records: emptyRecords() }
}

/** The requirement of the fixture, as the report shows it. */
function srqNode(fx: Fixture) {
  const report = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
  const node = report.srqs.find((s) => s.id === "SRQ-ALP-001")
  assert.ok(node, "the requirement must be part of the report")
  return { node, report }
}

/**
 * The audit of the requirement — the act of the agent looking at it.
 *
 * The audit is the baseline of the agentic state: it says what the machine found about
 * the files of today. The audit is built from the hashes of the engine itself, so that
 * it speaks about the files of the moment it was made.
 */
function audit(fx: Fixture): void {
  const { node } = srqNode(fx)
  const report = auditReportFor(node, { system: fx.manifest.id, result: "aligned" })
  fx.records = { ...fx.records, auditReports: [...fx.records.auditReports, report] }
}

/**
 * A review of the requirement, as the service holds it.
 *
 * The review carries the hashes the human looked at, so that the report can tell that
 * the files changed under the review.
 */
function review(fx: Fixture, status: "fulfilled" | "violated"): void {
  const { node } = srqNode(fx)
  const record = alignmentReviewRecord({
    system: fx.manifest.id,
    srq: "SRQ-ALP-001",
    status,
    reviewedAt: new Date().toISOString(),
    reviewer: "operator",
    srqHash: node.srqHash,
    implHash: node.implHash,
    testHash: node.testHash,
    docHash: node.docHash,
  })
  fx.records = {
    ...fx.records,
    alignmentReviews: [...fx.records.alignmentReviews, record],
  }
}

test("a human review is the decision of the human and goes stale when an audit finds an affecting change", () => {
  const fx = setupFixture()
  try {
    const before = srqNode(fx)
    assert.equal(before.node.alignmentReview.human, "unreviewed")
    assert.equal(before.node.alignmentReview.stale, false)
    assert.equal(before.node.alignmentReview.review, undefined)

    fx.records = recordsWithAlignmentReviews([
      {
        system: fx.manifest.id,
        srq: "SRQ-ALP-001",
        status: "fulfilled",
        reviewedAt: "2026-12-01T10:00:00.000Z",
        reviewer: "operator",
        note: "Read the code and the test — the requirement is there.",
        srqHash: before.node.srqHash,
        implHash: before.node.implHash,
        testHash: before.node.testHash,
        docHash: before.node.docHash,
      },
    ])

    const reviewed = srqNode(fx)
    assert.equal(reviewed.node.alignmentReview.human, "fulfilled")
    assert.equal(reviewed.node.alignmentReview.stale, false)
    assert.equal(reviewed.node.alignmentReview.review?.note, "Read the code and the test — the requirement is there.")
    // The decision of the human does not decide the state of the machine: nothing audited
    // the requirement yet, so the machine still knows nothing about it.
    assert.equal(reviewed.node.alignmentState, "stale")

    // The code changes under the review without an audit yet: the human alignment review
    // stays current until an audit finds an affecting change (SRQ-REQ-045).
    writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 2 // changed after the review\n")
    const afterEdit = srqNode(fx)
    assert.equal(afterEdit.node.alignmentReview.human, "fulfilled")
    assert.equal(afterEdit.node.alignmentReview.stale, false)
    assert.equal(afterEdit.node.alignmentState, "stale")

    // Once an audit inspects the changed code and reports drift, the human alignment review goes outdated.
    fx.records = {
      ...fx.records,
      auditReports: [
        auditReportFor(afterEdit.node, {
          system: fx.manifest.id,
          result: "drifted",
          auditedAt: "2026-12-01T11:00:00.000Z",
        }),
      ],
    }
    const afterAudit = srqNode(fx)
    assert.equal(afterAudit.node.alignmentReview.human, "fulfilled")
    assert.equal(afterAudit.node.alignmentReview.stale, true)
    assert.equal(afterAudit.node.alignmentState, "drifted")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a review does not change the agentic state", () => {
  const fx = setupFixture()
  try {
    // Nothing audited the requirement: the machine knows nothing about it.
    const before = srqNode(fx)
    assert.equal(before.node.alignmentState, "stale")
    assert.equal(before.node.alignmentReview.human, "unreviewed")

    // The developer reviews it as fulfilled: the decision is recorded, and the state of
    // the machine stays what it was.
    review(fx, "fulfilled")
    const reviewed = srqNode(fx)
    assert.equal(reviewed.node.alignmentReview.human, "fulfilled")
    assert.equal(reviewed.node.alignmentState, "stale")

    // The audit settles it: now the machine has something to say, and the review of the
    // human stays the review of the human.
    audit(fx)
    const audited = srqNode(fx)
    assert.equal(audited.node.alignmentState, "aligned")
    assert.equal(audited.node.alignmentReview.human, "fulfilled")
    assert.equal(audited.report.rollup.humanAlignmentFulfilled, 1)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a review as violated does not make the requirement drifted", () => {
  const fx = setupFixture()
  try {
    audit(fx)
    review(fx, "violated")

    const { node, report } = srqNode(fx)
    // The decision of the human is his own: the machine keeps the verdict of its audit.
    assert.equal(node.alignmentReview.human, "violated")
    assert.equal(node.alignmentState, "aligned")
    assert.equal(
      report.findings.some((f) => f.kind === "drifted" && f.nodeId === "SRQ-ALP-001"),
      false,
      "the violated review is no longer an incident of the machine",
    )
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("an old attestation file is not a review any more: the requirement stays unreviewed", () => {
  const fx = setupFixture()
  try {
    const before = srqNode(fx)
    // The old attestation is still on disk. Only the import of the old reviews reads the
    // old files; the report reads the reviews from the service and from nowhere else.
    mkdirSync(join(fx.dir, ".alignment"), { recursive: true })
    writeFileSync(
      join(fx.dir, ".alignment/attestations.json"),
      JSON.stringify({
        schemaVersion: 1,
        system: fx.manifest.id,
        attestations: {
          "SRQ-ALP-001": {
            srq: "SRQ-ALP-001",
            srqHash: before.node.srqHash,
            implHash: before.node.implHash,
            testHash: before.node.testHash,
            docHash: before.node.docHash,
            verdict: "aligned",
            attestedAt: new Date().toISOString(),
            auditor: "operator",
            evidence: "Reviewed in the Cockpit.",
          },
        },
      }),
    )

    const after = srqNode(fx)
    assert.equal(after.node.alignmentReview.human, "unreviewed")
    assert.equal(after.node.alignmentReview.review, undefined)
    assert.equal(after.node.alignmentState, "stale")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("without the service the review is unavailable, not unreviewed", () => {
  const fx = setupFixture()
  try {
    const { node, report } = srqNode(fx)
    // Nobody could read the answers of the service: the review is unknown, and unknown is
    // not the same as "nobody reviewed it".
    assert.equal(node.alignmentReview.human, "unreviewed")
    assert.equal(report.rollup.humanAlignmentUnreviewed, 1)
    assert.equal(report.rollup.humanAlignmentUnavailable, 0)

    fx.records = unavailableRecords()
    const without = srqNode(fx)
    assert.equal(without.node.alignmentReview.human, "unavailable")
    assert.equal(without.report.rollup.humanAlignmentUnavailable, 1)
    assert.equal(without.report.rollup.humanAlignmentUnreviewed, 0)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
