import test from "node:test"
import assert from "node:assert/strict"
import { rmSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { evaluateSystem, writeTestResultFile, type AlignmentState, type SrqTestStatus } from "../src/index.js"
import { audit, setupAiDraftFixture, setupFixture, srqNode, SRQ_ROWS } from "./report-fixture.js"

/**
 * The state matrix of the alignment engine.
 *
 * Every row says: given this situation, what must the engine report? The matrix is
 * the contract — an alignment that reports "aligned" when the proof is red is a lie,
 * and this is where that lie would enter. Proves TST-REQ-004, TST-REQ-005, TST-REQ-006, TST-REQ-008, TST-REQ-015, TST-REQ-020, TST-REQ-041, TST-REQ-043 — the system requirements whose proof this suite carries.
 */

/** The matrix: a situation, and what the engine must say about it. */
interface Row {
  readonly name: string
  readonly srq: string
  readonly state: AlignmentState
  readonly incident?: boolean
  readonly finding?: string
  readonly staleReason?: string
  readonly testStatus?: SrqTestStatus
}

const MATRIX: Row[] = [
  {
    name: "never audited",
    srq: "SRQ-ALP-001",
    state: "stale",
    staleReason: "never audited",
  },
  { name: "audited and unchanged", srq: "SRQ-ALP-001", state: "aligned" },
  {
    name: "implementation changed alone",
    srq: "SRQ-ALP-001",
    state: "stale",
    incident: true,
    finding: "unaligned-change",
    staleReason: "semantic audit outdated (IMPL)",
  },
  {
    name: "implementation, requirement and documentation changed together",
    srq: "SRQ-ALP-001",
    state: "stale",
    incident: false,
    staleReason: "semantic audit outdated (SRQ, IMPL, DOC)",
  },
  { name: "a linked file was deleted", srq: "SRQ-ALP-001", state: "drifted", finding: "broken-link" },
  { name: "the requirement is not built yet", srq: "SRQ-ALP-003", state: "unimplemented" },
]

test("reports the truthful state of every situation in the matrix (WF-REQ-08)", () => {
  for (const row of MATRIX) {
    const fx = setupFixture()
    try {
      if (row.name === "audited and unchanged") audit(fx)
      if (row.name === "implementation changed alone") {
        audit(fx)
        writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 2 // changed alone\n")
      }
      if (row.name === "implementation, requirement and documentation changed together") {
        audit(fx)
        writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 3\n")
        writeFileSync(
          join(fx.dir, ".specify/system-requirements/core.md"),
          SRQ_ROWS.replace("Core exports a.", "Core exports a and more."),
        )
        writeFileSync(join(fx.dir, "docs/req.md"), "# The core, revised\n")
      }
      if (row.name === "a linked file was deleted") {
        audit(fx)
        unlinkSync(join(fx.dir, "src/a.ts"))
      }

      const { node, report } = srqNode(fx, row.srq)
      assert.equal(node.alignmentState, row.state, `${row.name}: ${row.srq} must be ${row.state}`)
      if (row.incident !== undefined) {
        assert.equal(node.unalignedChangeIncident, row.incident, `${row.name}: incident flag`)
      }
      if (row.finding) {
        assert.ok(
          report.findings.some((f) => f.kind === row.finding),
          `${row.name}: a ${row.finding} finding must be reported`,
        )
      }
      if (row.staleReason) {
        assert.ok(
          node.staleReasons.includes(row.staleReason),
          `${row.name}: "${row.staleReason}" must be one of the reasons (${node.staleReasons.join(", ")})`,
        )
      }
    } finally {
      rmSync(fx.dir, { recursive: true, force: true })
    }
  }
})

test("a new file in tracked_impl is an orphan in internal mode and nothing at all in external mode", () => {
  const internal = setupFixture({ mode: "internal" })
  const external = setupFixture({ mode: "external" })
  try {
    writeFileSync(join(internal.dir, "src/newcomer.ts"), "export const newcomer = 1\n")
    writeFileSync(join(external.dir, "src/newcomer.ts"), "export const newcomer = 1\n")

    const internalReport = evaluateSystem(internal.manifest)
    const externalReport = evaluateSystem(external.manifest)

    const orphan = internalReport.findings.find((f) => f.kind === "orphan-impl")
    assert.ok(orphan, "an unclaimed file must be reported as an orphan")
    assert.equal(orphan.path, "src/newcomer.ts")
    assert.equal(internalReport.rollup.orphanImpl, 2) // the newcomer and the pre-existing stray

    assert.equal(
      externalReport.findings.some((f) => f.kind === "orphan-impl"),
      false,
      "an external slice never flags files of a repository it does not own",
    )
    assert.equal(externalReport.rollup.orphanImpl, 0)
  } finally {
    rmSync(internal.dir, { recursive: true, force: true })
    rmSync(external.dir, { recursive: true, force: true })
  }
})

test("a file several requirements share belongs to all of them", () => {
  const fx = setupFixture()
  try {
    const { report } = srqNode(fx, "SRQ-ALP-001")
    const shared = report.reverseImpl.find((r) => r.path === "src/shared.ts")
    assert.ok(shared)
    assert.deepEqual(shared.srqs, ["SRQ-ALP-001", "SRQ-ALP-002"])
    assert.equal(shared.orphan, false)

    const exclusive = report.reverseImpl.find((r) => r.path === "src/a.ts")
    assert.deepEqual(exclusive!.srqs, ["SRQ-ALP-001"])
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("rolls the states of the requirements up truthfully", () => {
  const fx = setupFixture()
  try {
    const fresh = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
    assert.equal(fresh.rollup.total, 3)
    assert.equal(fresh.rollup.aligned, 0)
    assert.equal(fresh.rollup.stale, 2)
    assert.equal(fresh.rollup.unimplemented, 1)
    assert.equal(fresh.rollup.drifted, 0)
    assert.equal(fresh.rollup.alignedPct, 0)

    audit(fx)
    const audited = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
    assert.equal(audited.rollup.total, 3)
    assert.equal(audited.rollup.aligned, 2)
    assert.equal(audited.rollup.stale, 0)
    assert.equal(audited.rollup.unimplemented, 1)
    assert.equal(audited.rollup.alignedPct, 67) // 2 of 3
    assert.equal(audited.rollup.state, "unimplemented")

    unlinkSync(join(fx.dir, "src/a.ts"))
    const broken = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
    assert.equal(broken.rollup.drifted, 1)
    assert.equal(broken.rollup.brokenLinks, 1)
    assert.equal(broken.rollup.state, "drifted")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a failing functional test makes the requirement drifted and never aligned", () => {
  const fx = setupFixture()
  try {
    audit(fx)
    const before = srqNode(fx, "SRQ-ALP-001")
    assert.equal(before.node.alignmentState, "aligned")

    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: fx.manifest.id,
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "failed",
      exitCode: 1,
      durationMs: 1200,
      output: "not ok 1 - core exports a",
      cases: [],
    })

    const after = srqNode(fx, "SRQ-ALP-001")
    assert.equal(after.node.alignmentState, "drifted")
    assert.equal(after.node.testStatus, "failed")
    const finding = after.report.findings.find((f) => f.kind === "test-failed")
    assert.ok(finding, "the failing test must be reported")
    assert.equal(finding.nodeId, "SRQ-ALP-001")
    assert.equal(finding.severity, "incident")
    assert.equal(
      after.report.srqs.some((s) => s.alignmentState === "aligned" && s.id === "SRQ-ALP-001"),
      false,
      "a requirement whose test fails can never be aligned",
    )
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a passing functional test keeps the requirement aligned", () => {
  const fx = setupFixture()
  try {
    audit(fx)
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: fx.manifest.id,
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "passed",
      exitCode: 0,
      durationMs: 900,
      output: "ok",
      cases: [],
    })

    const { node } = srqNode(fx, "SRQ-ALP-001")
    assert.equal(node.alignmentState, "aligned")
    assert.equal(node.testStatus, "passed")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a requirement without a linked test is not touched by the result of the project run", () => {
  const fx = setupFixture()
  try {
    audit(fx)
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: fx.manifest.id,
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "failed",
      exitCode: 1,
      durationMs: 1200,
      output: "not ok",
      cases: [],
    })

    const { node } = srqNode(fx, "SRQ-ALP-003")
    assert.equal(node.testStatus, "unknown")
    assert.equal(node.alignmentState, "unimplemented")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the result of one requirement wins over the result of the whole project", () => {
  const fx = setupFixture()
  try {
    audit(fx)
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: fx.manifest.id,
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "failed",
      exitCode: 1,
      durationMs: 1200,
      output: "not ok",
      cases: [{ srq: "SRQ-ALP-002", status: "passed", exitCode: 0 }],
    })

    const second = srqNode(fx, "SRQ-ALP-002")
    assert.equal(second.node.testStatus, "passed")
    assert.equal(second.node.alignmentState, "aligned")

    const first = srqNode(fx, "SRQ-ALP-001")
    assert.equal(first.node.testStatus, "failed")
    assert.equal(first.node.alignmentState, "drifted")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a project without a test run reports no test result at all", () => {
  const fx = setupFixture()
  try {
    const { node, report } = srqNode(fx, "SRQ-ALP-001")
    assert.equal(node.testStatus, "unknown")
    assert.equal(report.testStatus, "not-configured")
    assert.equal(report.findings.some((f) => f.kind === "test-failed"), false)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("an AI draft keeps its truthful automated state and carries its provenance", () => {
  const fx = setupAiDraftFixture()
  try {
    const report = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
    const broken = report.srqs.find((s) => s.id === "SRQ-ALP-001")!
    const planned = report.srqs.find((s) => s.id === "SRQ-ALP-002")!

    // The provenance is metadata: neither requirement is masked by it.
    assert.equal(broken.isAiDraft, true)
    assert.equal(broken.alignmentState, "drifted")
    assert.equal(planned.isAiDraft, true)
    assert.equal(planned.alignmentState, "unimplemented")

    assert.equal(report.rollup.aiGenerated, 2)
    assert.equal(report.rollup.drifted, 1)
    assert.equal(report.rollup.unimplemented, 1)
    assert.equal(report.rollup.state, "drifted")
    // Nobody has looked at them yet.
    assert.equal(report.rollup.humanAlignmentUnreviewed, 2)
    assert.equal(report.rollup.humanAlignmentFulfilled, 0)
    assert.equal(report.rollup.humanAlignmentViolated, 0)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
