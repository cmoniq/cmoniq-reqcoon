import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest } from "../src/index.js"
import { auditReportFor, recordsWithAudits } from "./records-helper.js"
import { writeConfig } from "./write-config.js"

/**
 * Proves SRQ-REQ-006 isolation:
 * - A system-requirements file defining an SRQ is never hashed as a linked `doc` file
 *   (neither via fallback nor when explicitly listed in `links[].docs`).
 * - Editing an unrelated neighbor SRQ row or a non-terms note leaves unchanged SRQs'
 *   `srqHash`, `docHash`, and audit freshness intact.
 * - Editing `## Terms` invalidates every SRQ in that file via `srqHash`.
 * - Editing an external linked documentation file still marks the audit outdated.
 */

function makeSpec(input: {
  readonly termsDef: string
  readonly srq1Text: string
  readonly srq2Text: string
  readonly decisionNote: string
}): string {
  return [
    "# System requirements — core",
    "",
    "## Terms",
    "",
    "| Term | Meaning |",
    "|---|---|",
    `| **audit** | ${input.termsDef} |`,
    "",
    "## UC-ALP-001 — Core",
    "",
    "| ID | Requirement | Verification | Serves | State |",
    "|---|---|---|---|---|",
    `| SRQ-ALP-001 | ${input.srq1Text} | Test — test/a.test.ts | UC-ALP-001 | verified |`,
    `| SRQ-ALP-002 | ${input.srq2Text} | Test — test/b.test.ts | UC-ALP-001 | verified |`,
    "",
    "## Decisions",
    "",
    `- ${input.decisionNote}`,
    "",
  ].join("\n")
}

function setupFixture(explicitSelfDoc: boolean): { readonly dir: string; readonly specPath: string; readonly manifestPath: string } {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-srq-isolation-"))
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "src/b.ts"), "export const b = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('a')\n")
  writeFileSync(join(dir, "test/b.test.ts"), "console.log('b')\n")
  writeFileSync(join(dir, "docs/guide.md"), "# Guide\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Core intent\n")
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Core UC\n**Required by:** PRQ-ALP-001\n",
  )

  const specPath = join(dir, ".specify/system-requirements/core.md")
  writeFileSync(
    specPath,
    makeSpec({
      termsDef: "comparison of connected nodes",
      srq1Text: "Core shall export a.",
      srq2Text: "Core shall export b.",
      decisionNote: "Initial note.",
    }),
  )

  const manifestPath = join(dir, "alignment.json")
  writeConfig(manifestPath, {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", tracked_impl: ["src"] },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"],
        docs: explicitSelfDoc
          ? [".specify/system-requirements/core.md", "docs/guide.md"]
          : ["docs/guide.md"],
      },
      {
        srq: "SRQ-ALP-002",
        impl: ["src/b.ts"],
        tests: ["test/b.test.ts"],
        ...(explicitSelfDoc ? { docs: [".specify/system-requirements/core.md"] } : {}),
      },
    ],
  })
  return { dir, specPath, manifestPath }
}

test("SRQ-REQ-006 excludes the defining system-requirements file from srq.docs and keeps neighbor audits fresh", () => {
  for (const explicitSelfDoc of [false, true]) {
    const fx = setupFixture(explicitSelfDoc)
    try {
      const manifest = loadSystemManifest(fx.manifestPath)
      const baseline = evaluateSystem(manifest, fx.dir)
      const srq1 = baseline.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const srq2 = baseline.srqs.find((s) => s.id === "SRQ-ALP-002")!

      assert.deepEqual(
        srq1.docs.map((d) => d.path),
        ["docs/guide.md"],
        `SRQ-ALP-001 must keep external docs and exclude its defining SRQ file (explicitSelfDoc=${explicitSelfDoc})`,
      )
      assert.deepEqual(
        srq2.docs.map((d) => d.path),
        [],
        `SRQ-ALP-002 must have empty docs rather than falling back to its defining SRQ file (explicitSelfDoc=${explicitSelfDoc})`,
      )

      const records = recordsWithAudits([
        auditReportFor(srq1, { system: "alpha" }),
        auditReportFor(srq2, { system: "alpha" }),
      ])

      // Edit ONLY SRQ-ALP-001 and the Decisions note: SRQ-ALP-002 must stay aligned and untouched.
      writeFileSync(
        fx.specPath,
        makeSpec({
          termsDef: "comparison of connected nodes",
          srq1Text: "Core shall export a with strict validation.",
          srq2Text: "Core shall export b.",
          decisionNote: "Updated non-terms decision note.",
        }),
      )
      const afterNeighborEdit = evaluateSystem(manifest, fx.dir, undefined, records)
      const next1 = afterNeighborEdit.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const next2 = afterNeighborEdit.srqs.find((s) => s.id === "SRQ-ALP-002")!

      assert.notEqual(next1.srqHash, srq1.srqHash)
      assert.equal(next1.alignmentState, "stale")
      assert.equal(next2.srqHash, srq2.srqHash, "unrelated row edit must not change neighbor srqHash")
      assert.equal(next2.docHash, srq2.docHash, "unrelated row edit must not change neighbor docHash")
      assert.equal(next2.alignmentState, "aligned", "unrelated row edit must not stale neighbor audit")
      assert.equal(next2.semanticAudit?.matchesCurrentHashes, true)

      // Edit ONLY ## Terms: BOTH SRQs in the file must change srqHash and become stale.
      writeFileSync(
        fx.specPath,
        makeSpec({
          termsDef: "comparison of connected nodes and normative references",
          srq1Text: "Core shall export a.",
          srq2Text: "Core shall export b.",
          decisionNote: "Initial note.",
        }),
      )
      const afterTermsEdit = evaluateSystem(manifest, fx.dir, undefined, records)
      const terms1 = afterTermsEdit.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const terms2 = afterTermsEdit.srqs.find((s) => s.id === "SRQ-ALP-002")!

      assert.notEqual(terms1.srqHash, srq1.srqHash, "## Terms edit must update srqHash of SRQ-ALP-001")
      assert.notEqual(terms2.srqHash, srq2.srqHash, "## Terms edit must update srqHash of SRQ-ALP-002")
      assert.equal(terms1.alignmentState, "stale")
      assert.equal(terms2.alignmentState, "stale")

      // Restore spec and edit external linked doc docs/guide.md: SRQ-ALP-001 becomes stale (DOC), SRQ-ALP-002 stays aligned.
      writeFileSync(
        fx.specPath,
        makeSpec({
          termsDef: "comparison of connected nodes",
          srq1Text: "Core shall export a.",
          srq2Text: "Core shall export b.",
          decisionNote: "Initial note.",
        }),
      )
      writeFileSync(join(fx.dir, "docs/guide.md"), "# Guide\n\nUpdated external doc.\n")
      const afterDocEdit = evaluateSystem(manifest, fx.dir, undefined, records)
      const doc1 = afterDocEdit.srqs.find((s) => s.id === "SRQ-ALP-001")!
      const doc2 = afterDocEdit.srqs.find((s) => s.id === "SRQ-ALP-002")!

      assert.equal(doc1.alignmentState, "stale", "external linked doc edit must still stale SRQ-ALP-001")
      assert.equal(doc2.alignmentState, "aligned", "external doc not linked by SRQ-ALP-002 leaves it aligned")
    } finally {
      rmSync(fx.dir, { recursive: true, force: true })
    }
  }
})

test("SRQ-REQ-006 stops ## Terms extraction at an SRQ table header even with no intermediate heading", () => {
  const fx = setupFixture(false)
  try {
    const tableDirectlyAfterTerms = (srq1Text: string) =>
      [
        "# System requirements",
        "",
        "## Terms",
        "",
        "| Term | Meaning |",
        "|---|---|",
        "| **audit** | check |",
        "",
        "| ID | Requirement | Verification | Serves | State |",
        "|---|---|---|---|---|",
        `| SRQ-ALP-001 | ${srq1Text} | Test — test/a.test.ts | UC-ALP-001 | verified |`,
        "| SRQ-ALP-002 | Core shall export b. | Test — test/b.test.ts | UC-ALP-001 | verified |",
        "",
      ].join("\n")

    const manifest = loadSystemManifest(fx.manifestPath)
    writeFileSync(fx.specPath, tableDirectlyAfterTerms("Core shall export a v1."))
    const first = evaluateSystem(manifest, fx.dir).srqs.find((s) => s.id === "SRQ-ALP-002")!

    writeFileSync(fx.specPath, tableDirectlyAfterTerms("Core shall export a v2."))
    const second = evaluateSystem(manifest, fx.dir).srqs.find((s) => s.id === "SRQ-ALP-002")!
    assert.equal(second.srqHash, first.srqHash, "neighbor SRQ hash must stay unchanged when no heading separates ## Terms and SRQ table")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
