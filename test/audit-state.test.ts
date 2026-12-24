import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import vm from "node:vm"
import {
  evaluateSystem,
  evaluateWorkspace,
  expectedRecordId,
  loadSystemManifest,
  RECORDS_SCHEMA_VERSION,
  renderCockpitHtml,
  sha256Text,
  writeTestResultFile,
  type RecordsSystemVersionRecord,
  type SystemManifest,
} from "../src/index.js"
import { joinSnapshotRequirementText } from "../src/core/requirement-text.js"
import { extractTermsSection } from "../src/core/srq-terms.js"
import { auditReportFor, emptyRecords, recordsWithAudits, unavailableRecords } from "./records-helper.js"

/**
 * The audits of the service, as the Cockpit reads them.
 *
 * The audits of `reqoncile` live in the service of the records now: the Cockpit reads
 * them there and writes nothing back. A verdict only counts when it speaks about the
 * files of today, and the workspace without the service knows nothing about the audits.
 * Proves TST-REQ-006, TST-REQ-008 — the system requirements whose proof this suite carries.
 */

const SRQ_ROWS = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |
`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
}

function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-audit-"))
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

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")) }
}

/**
 * The audit of a requirement, as the service holds it.
 *
 * The hashes are taken from the engine itself: an audit of yesterday says nothing about
 * the code of today, and the test says exactly that.
 */
function auditOf(
  fx: Fixture,
  srqId: string,
  options: { result?: "aligned" | "drifted"; outdated?: boolean } = {},
) {
  const node = evaluateSystem(fx.manifest, fx.dir).srqs.find((s) => s.id === srqId)
  assert.ok(node, `${srqId} must be part of the report`)
  return auditReportFor(node, {
    system: fx.manifest.id,
    auditedAt: "2026-11-27T10:00:00.000Z",
    auditor: "reqoncile-test",
    evidence: "the implementation speaks about the requirement",
    ...(options.result ? { result: options.result } : {}),
    ...(options.outdated !== undefined ? { outdated: options.outdated } : {}),
  })
}

/**
 * Run the client functions of the Cockpit in a sandbox.
 *
 * The Cockpit renders its panels in the browser, so a test that only greps the server
 * output would never see the zone of `reqoncile`. The functions are cut out of the
 * client script and run with the one helper they need.
 */
function runClientFunctions(
  script: string,
  names: readonly string[],
): Record<string, (...args: never[]) => string> {
  const sources = names.map((name) => {
    const start = script.indexOf(`function ${name}(`)
    assert.ok(start >= 0, `the client script must define ${name}`)
    const next = script.indexOf("\nfunction ", start + 1)
    return script.slice(start, next >= 0 ? next : script.length)
  })
  const context = vm.createContext({ esc: (value: unknown) => String(value ?? "") })
  const collected = names.map((name) => `"${name}": ${name}`).join(", ")
  const result = new vm.Script(`${sources.join("\n")}\n;({${collected}})`).runInContext(context)
  return result as Record<string, (...args: never[]) => string>
}

test("a workspace without the service knows nothing about the audits", () => {
  const fx = setupFixture()
  try {
    const report = evaluateWorkspace(fx.dir, undefined, undefined, unavailableRecords())
    const system = report.systems[0]
    assert.ok(system)
    assert.equal(system.reqoncile, undefined)
    assert.equal(system.srqs[0]?.semanticAudit, undefined)
    // The state of a requirement without any Layer 2 audit stays what Layer 1 says.
    assert.equal(system.srqs[0]?.alignmentState, "stale")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a Layer 2 drift about the files of today is an incident", () => {
  const fx = setupFixture()
  try {
    const records = recordsWithAudits([auditOf(fx, "SRQ-ALP-001", { result: "drifted" })])

    const report = evaluateSystem(fx.manifest, fx.dir, undefined, records)
    const node = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.equal(node?.alignmentState, "drifted")
    assert.equal(node?.semanticAudit?.matchesCurrentHashes, true)
    assert.equal(node?.semanticAudit?.verdict, "drifted")

    const incident = report.findings.find((f) => f.kind === "drifted" && f.nodeId === "SRQ-ALP-001")
    assert.ok(incident, "the drift of the semantic audit must be reported as an incident")
    assert.match(incident.message, /reqoncile/)
    assert.equal(report.reqoncile?.driftedCount, 1)
    assert.equal(report.reqoncile?.auditedCount, 1)
    assert.equal(report.reqoncile?.lastAuditAt, "2026-11-27T10:00:00.000Z")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a Layer 2 alignment settles the requirement while the human review stays unreviewed", () => {
  const fx = setupFixture()
  try {
    const records = recordsWithAudits([auditOf(fx, "SRQ-ALP-001")])

    const report = evaluateSystem(fx.manifest, fx.dir, undefined, records)
    const node = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.equal(node?.alignmentState, "aligned")
    // The verdict of the machine is not the verdict of the human.
    assert.equal(node?.alignmentReview.human, "unreviewed")
    assert.equal(report.reqoncile?.alignedCount, 1)
    assert.equal(report.reqoncile?.driftedCount, 0)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("an outdated audit says nothing about the files of today", () => {
  const fx = setupFixture()
  try {
    const records = recordsWithAudits([auditOf(fx, "SRQ-ALP-001", { outdated: true })])

    const report = evaluateSystem(fx.manifest, fx.dir, undefined, records)
    const node = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.equal(node?.semanticAudit?.matchesCurrentHashes, false)
    // An outdated audit does not settle the requirement — it only says that something changed.
    assert.equal(node?.alignmentState, "stale")
    assert.ok(
      node?.staleReasons.some((r) => r.includes("semantic audit outdated")),
      `the stale reasons must name the outdated audit, got ${JSON.stringify(node?.staleReasons)}`,
    )
    assert.equal(report.reqoncile?.outdatedCount, 1)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("Layer 1 wins over Layer 2", () => {
  const fx = setupFixture()
  try {
    const records = recordsWithAudits([auditOf(fx, "SRQ-ALP-001")])
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: fx.manifest.id,
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "failed",
      exitCode: 1,
      durationMs: 900,
      output: "not ok 1 - core exports a",
      cases: [],
    })

    const report = evaluateSystem(fx.manifest, fx.dir, undefined, records)
    const node = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    // A red functional test is the proof; a semantic verdict cannot talk it away.
    assert.equal(node?.alignmentState, "drifted")
    assert.ok(report.findings.some((f) => f.kind === "test-failed" && f.nodeId === "SRQ-ALP-001"))
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the Cockpit shows the zone of reqoncile and its client script compiles", () => {
  const fx = setupFixture()
  try {
    const records = recordsWithAudits([auditOf(fx, "SRQ-ALP-001", { result: "drifted" })])
    const report = evaluateWorkspace(fx.dir, undefined, undefined, records)
    const html = renderCockpitHtml(report)

    // A stray backtick inside the client script silently kills the whole Cockpit.
    const start = html.indexOf("<script>")
    const end = html.indexOf("</script>")
    assert.ok(start >= 0 && end > start, "the Cockpit must carry a client script")
    const script = html.slice(start + "<script>".length, end)
    assert.doesNotThrow(() => new vm.Script(script))

    const zone = runClientFunctions(script, ["renderReqoncilePanel", "renderReqoncileAuditCard"])
    const system = report.systems[0]
    assert.ok(system)

    const overview = zone.renderReqoncilePanel(system as never)
    assert.match(overview, /Semantic Audit \(reqoncile\)/)
    assert.match(overview, /✕<\/span> Drifted/)
    // The plan knows no "uncertain" and no scheduled work: the panel shows neither.
    assert.doesNotMatch(overview, /Uncertain/)
    assert.doesNotMatch(overview, /Reconciliation tasks/)
    assert.match(overview, /Nothing is scheduled/)

    // A workspace without the records gets no card at all — the zone never adds clutter.
    assert.equal(zone.renderReqoncilePanel({ ...system, reqoncile: undefined } as never), "")

    const detail = zone.renderReqoncileAuditCard(system.srqs[0] as never, system as never)
    assert.match(detail, /Semantic Audit \(reqoncile\)/)
    assert.match(detail, /matches current files/)
    // The confidence of the auditor and the differences it found are shown.
    assert.match(detail, /90% sure/)
    assert.match(detail, /The code does not do what the requirement says\./)
    assert.match(detail, /SRQ-ALP-001/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the service that holds no audit says nothing about the audits", () => {
  const fx = setupFixture()
  try {
    const report = evaluateWorkspace(fx.dir, undefined, undefined, emptyRecords())
    const system = report.systems[0]
    assert.ok(system)
    assert.equal(system.reqoncile?.auditedCount, 0)
    assert.equal(system.srqs[0]?.alignmentState, "stale")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

function makeTermsSpec(input: {
  readonly terms?: string
  readonly requirement: string
  readonly verification: string
  readonly serves: string
  readonly state: string
}): string {
  const lines = ["# System requirements — core", ""]
  if (input.terms !== undefined) {
    lines.push("## Terms", "", "| Term | Meaning |", "|---|---|", `| **core** | ${input.terms} |`, "")
  }
  lines.push(
    "| ID | Requirement | Verification | Serves | State |",
    "|---|---|---|---|---|",
    `| SRQ-ALP-001 | ${input.requirement} | ${input.verification} | ${input.serves} | ${input.state} |`,
    "",
  )
  return lines.join("\n")
}

function snapshotVersionFor(input: {
  readonly system: string
  readonly commitHex: string
  readonly srqId: string
  readonly hash: string
  readonly text: string
  readonly termsHash?: string
}): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system: input.system,
    commits: [{ repository: "the project", commit: input.commitHex }],
    snapshot: {
      nodes: [
        {
          id: input.srqId,
          kind: "requirement",
          hash: input.hash,
          text: input.text,
          ...(input.termsHash !== undefined ? { termsHash: input.termsHash } : {}),
        },
      ],
    },
  }
  return { ...base, id: expectedRecordId(base) }
}

test("Cockpit audit freshness keeps audits current on changed state, verification, serves, or hash formula when wording and terms match", () => {
  const fx = setupFixture()
  try {
    writeFileSync(
      join(fx.dir, ".specify/use-cases/UC-ALP-002.md"),
      "# UC-ALP-002 — Second use case\n**Required by:** PRQ-ALP-001\n",
    )
    const specPath = join(fx.dir, ".specify/system-requirements/core.md")
    const baselineSpec = makeTermsSpec({
      terms: "the exported symbol a",
      requirement: "Core exports a.",
      verification: "Test — test/a.test.ts",
      serves: "UC-ALP-001",
      state: "verified",
    })
    writeFileSync(specPath, baselineSpec)
    const baseline = evaluateSystem(fx.manifest, fx.dir).srqs.find((s) => s.id === "SRQ-ALP-001")!
    const baselineTermsHash = sha256Text(extractTermsSection(baselineSpec))
    const v1 = snapshotVersionFor({
      system: fx.manifest.id,
      commitHex: "1".repeat(40),
      srqId: baseline.id,
      hash: baseline.srqHash,
      text: joinSnapshotRequirementText(baseline.requirement, baseline.verification),
      termsHash: baselineTermsHash,
    })
    const audit = auditReportFor(baseline, { system: fx.manifest.id, systemVersionId: v1.id })
    const records = { ...recordsWithAudits([audit]), systemVersions: [v1] }

    // 1. Changed State cell keeps audit current.
    writeFileSync(
      specPath,
      makeTermsSpec({
        terms: "the exported symbol a",
        requirement: "Core exports a.",
        verification: "Test — test/a.test.ts",
        serves: "UC-ALP-001",
        state: "implemented",
      }),
    )
    const afterState = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.notEqual(afterState.srqHash, baseline.srqHash)
    assert.equal(afterState.semanticAudit?.matchesCurrentHashes, true)
    assert.deepEqual(afterState.staleReasons, [])
    assert.equal(afterState.alignmentState, "aligned")

    // 2. Changed Verification cell keeps audit current.
    writeFileSync(
      specPath,
      makeTermsSpec({
        terms: "the exported symbol a",
        requirement: "Core exports a.",
        verification: "Test — test/a.test.ts (tightened check)",
        serves: "UC-ALP-001",
        state: "verified",
      }),
    )
    const afterVerification = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.notEqual(afterVerification.srqHash, baseline.srqHash)
    assert.equal(afterVerification.semanticAudit?.matchesCurrentHashes, true)
    assert.deepEqual(afterVerification.staleReasons, [])
    assert.equal(afterVerification.alignmentState, "aligned")

    // 3. Changed Serves cell keeps audit current.
    writeFileSync(
      specPath,
      makeTermsSpec({
        terms: "the exported symbol a",
        requirement: "Core exports a.",
        verification: "Test — test/a.test.ts",
        serves: "UC-ALP-001, UC-ALP-002",
        state: "verified",
      }),
    )
    const afterServes = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.notEqual(afterServes.srqHash, baseline.srqHash)
    assert.equal(afterServes.semanticAudit?.matchesCurrentHashes, true)
    assert.deepEqual(afterServes.staleReasons, [])
    assert.equal(afterServes.alignmentState, "aligned")

    // 4. Changed hash formula (stored audit hash differs while wording and terms match) keeps audit current.
    writeFileSync(specPath, baselineSpec)
    const formulaAudit = auditReportFor(baseline, {
      system: fx.manifest.id,
      systemVersionId: v1.id,
      srqHashOverride: "legacy-formula-00",
    })
    const formulaRecords = { ...recordsWithAudits([formulaAudit]), systemVersions: [v1] }
    const afterFormula = evaluateSystem(fx.manifest, fx.dir, undefined, formulaRecords).srqs[0]!
    assert.equal(afterFormula.semanticAudit?.matchesCurrentHashes, true)
    assert.deepEqual(afterFormula.staleReasons, [])
    assert.equal(afterFormula.alignmentState, "aligned")

    // 5. Legacy snapshot without termsHash skips Terms comparison and keeps audit current when wording matches.
    const v1Legacy = snapshotVersionFor({
      system: fx.manifest.id,
      commitHex: "2".repeat(40),
      srqId: baseline.id,
      hash: "legacy-formula-00",
      text: joinSnapshotRequirementText(baseline.requirement, baseline.verification),
    })
    const legacyAudit = auditReportFor(baseline, {
      system: fx.manifest.id,
      systemVersionId: v1Legacy.id,
      srqHashOverride: "legacy-formula-00",
    })
    const legacyRecords = { ...recordsWithAudits([legacyAudit]), systemVersions: [v1Legacy] }
    const afterLegacy = evaluateSystem(fx.manifest, fx.dir, undefined, legacyRecords).srqs[0]!
    assert.equal(afterLegacy.semanticAudit?.matchesCurrentHashes, true)
    assert.equal(afterLegacy.alignmentState, "aligned")

    // 6. Missing system version falls back strictly to rule 1 (hash mismatch => outdated).
    const orphanRecords = recordsWithAudits([formulaAudit])
    const afterOrphan = evaluateSystem(fx.manifest, fx.dir, undefined, orphanRecords).srqs[0]!
    assert.equal(afterOrphan.semanticAudit?.matchesCurrentHashes, false)
    assert.ok(afterOrphan.staleReasons.some((r) => r.includes("(SRQ)")))
    assert.equal(afterOrphan.alignmentState, "stale")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("Cockpit audit freshness marks audits outdated on changed wording, changed Terms (with termsHash), or changed linked file", () => {
  const fx = setupFixture()
  try {
    const specPath = join(fx.dir, ".specify/system-requirements/core.md")
    const baselineSpec = makeTermsSpec({
      terms: "the exported symbol a",
      requirement: "Core exports a.",
      verification: "Test — test/a.test.ts",
      serves: "UC-ALP-001",
      state: "verified",
    })
    writeFileSync(specPath, baselineSpec)
    const baseline = evaluateSystem(fx.manifest, fx.dir).srqs.find((s) => s.id === "SRQ-ALP-001")!
    const baselineTermsHash = sha256Text(extractTermsSection(baselineSpec))
    const v1 = snapshotVersionFor({
      system: fx.manifest.id,
      commitHex: "3".repeat(40),
      srqId: baseline.id,
      hash: baseline.srqHash,
      text: joinSnapshotRequirementText(baseline.requirement, baseline.verification),
      termsHash: baselineTermsHash,
    })
    const audit = auditReportFor(baseline, { system: fx.manifest.id, systemVersionId: v1.id })
    const records = { ...recordsWithAudits([audit]), systemVersions: [v1] }

    // 1. Changed wording makes audit outdated.
    writeFileSync(
      specPath,
      makeTermsSpec({
        terms: "the exported symbol a",
        requirement: "Core exports a and validates it.",
        verification: "Test — test/a.test.ts",
        serves: "UC-ALP-001",
        state: "verified",
      }),
    )
    const afterWording = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.equal(afterWording.semanticAudit?.matchesCurrentHashes, false)
    assert.ok(afterWording.staleReasons.some((r) => r.includes("(SRQ)")))
    assert.equal(afterWording.alignmentState, "stale")

    // 2. Changed Terms (while wording is unchanged and snapshot holds termsHash) makes audit outdated.
    writeFileSync(
      specPath,
      makeTermsSpec({
        terms: "the exported symbol a and its runtime guard",
        requirement: "Core exports a.",
        verification: "Test — test/a.test.ts",
        serves: "UC-ALP-001",
        state: "verified",
      }),
    )
    const afterTerms = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.equal(afterTerms.semanticAudit?.matchesCurrentHashes, false)
    assert.ok(afterTerms.staleReasons.some((r) => r.includes("(SRQ)")))
    assert.equal(afterTerms.alignmentState, "stale")

    // 3. Removed Terms (when snapshot holds termsHash) makes audit outdated.
    writeFileSync(
      specPath,
      makeTermsSpec({
        requirement: "Core exports a.",
        verification: "Test — test/a.test.ts",
        serves: "UC-ALP-001",
        state: "verified",
      }),
    )
    const afterTermsRemoved = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.equal(afterTermsRemoved.semanticAudit?.matchesCurrentHashes, false)
    assert.ok(afterTermsRemoved.staleReasons.some((r) => r.includes("(SRQ)")))
    assert.equal(afterTermsRemoved.alignmentState, "stale")

    // 4. Changed linked file (while wording and terms match) makes audit outdated.
    writeFileSync(specPath, baselineSpec)
    writeFileSync(join(fx.dir, "src/a.ts"), "export const a = 2\n")
    const afterFile = evaluateSystem(fx.manifest, fx.dir, undefined, records).srqs[0]!
    assert.equal(afterFile.semanticAudit?.matchesCurrentHashes, false)
    assert.ok(afterFile.staleReasons.some((r) => r.includes("(IMPL)")))
    assert.equal(afterFile.unalignedChangeIncident, true)
    assert.equal(afterFile.alignmentState, "stale")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
