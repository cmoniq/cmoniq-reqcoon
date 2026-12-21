import assert from "node:assert/strict"
import { writeConfig } from "./write-config.js"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest, type SystemManifest } from "../src/index.js"
import { auditReportFor, alignmentReviewRecord, emptyRecords, type ReviewSeed } from "./records-helper.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"

/**
 * The fixture of the report tests — a project of three requirements and the records of
 * the service of the records.
 *
 * The fixture is shared, so that every test of the engine sees the same world: the
 * requirements, the links, the files and the records that hold the reviews and the audits.
 */

export const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"
export const SRQ_ROWS = `${SRQ_HEADER}| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |\n| SRQ-ALP-002 | Core exports b. | Test — test/a.test.ts | UC-ALP-001 | verified |\n| SRQ-ALP-003 | Future feature. | Test — pending | UC-ALP-001 | open |\n`

export interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
  /**
   * The records of the service of the records.
   *
   * The report reads the reviews from there and from nowhere else, so a test that wants
   * a review puts it into these records.
   */
  records: WorkspaceRecords
}

export function setupFixture(options?: { mode?: "internal" | "external" }): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-report-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "src/b.ts"), "export const b = 1\n")
  writeFileSync(join(dir, "src/shared.ts"), "export const shared = 1\n")
  writeFileSync(join(dir, "src/orphan.ts"), "export const stray = 1\n")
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

  const mode = options?.mode ?? "internal"
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode,
      tracked_impl: ["src"],
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts", "src/shared.ts"],
        tests: ["test/a.test.ts"],
        docs: ["docs/req.md"],
      },
      {
        srq: "SRQ-ALP-002",
        impl: ["src/b.ts", "src/shared.ts"],
        tests: ["test/a.test.ts"],
        docs: ["docs/req.md"],
      },
    ],
  })

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")), records: emptyRecords() }
}

/**
 * The reviews of the built requirements — the act of a human looking at them.
 *
 * The reviews live in the service of the records: the test puts them into the records of
 * the fixture, and the report reads them from there. A review is the decision of the
 * human; it never becomes the baseline of the agentic state.
 */
export function review(
  fx: Fixture,
  options: { status?: "fulfilled" | "violated"; srqIds?: readonly string[] } = {},
): void {
  const report = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
  const srqIds = options.srqIds
  const targets = srqIds
    ? report.srqs.filter((s) => srqIds.includes(s.id))
    : report.srqs.filter((s) => s.docState === "verified" || s.docState === "implemented")
  const seeds: ReviewSeed[] = targets.map((s) => ({
    system: fx.manifest.id,
    srq: s.id,
    status: options.status ?? "fulfilled",
    reviewedAt: new Date().toISOString(),
    reviewer: "test",
    srqHash: s.srqHash,
    implHash: s.implHash,
    testHash: s.testHash,
    docHash: s.docHash,
  }))
  fx.records = {
    ...fx.records,
    alignmentReviews: [...fx.records.alignmentReviews, ...seeds.map(alignmentReviewRecord)],
  }
}

/**
 * The audits of the built requirements — the act of the agent looking at them.
 *
 * The audit is the baseline of the agentic state: it says what the machine found about
 * the files of today. The audit is built from the hashes of the engine itself, so that
 * it speaks about the files of the moment it was made.
 */
export function audit(fx: Fixture, srqIds?: readonly string[]): void {
  const report = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
  const targets = srqIds
    ? report.srqs.filter((s) => srqIds.includes(s.id))
    : report.srqs.filter((s) => s.docState === "verified" || s.docState === "implemented")
  const audits = targets.map((s) => auditReportFor(s, { system: fx.manifest.id, result: "aligned" }))
  fx.records = { ...fx.records, auditReports: [...fx.records.auditReports, ...audits] }
}

/**
 * A requirement set whose requirements an AI drafted.
 *
 * The provenance is metadata: the requirements still get the truthful automated state —
 * one is broken, the other is not built yet.
 */
export function setupAiDraftFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-aidraft-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src/b.ts"), "export const b = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep the core reliable\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Purpose:** The core stays verified.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/system-requirements/core.md"),
    `---\ndraft_state: ai-generated\nai_reason: "Drafted from the source code."\n---\n${SRQ_HEADER}` +
      `| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |\n` +
      `| SRQ-ALP-002 | Core exports b. | Test — test/a.test.ts | UC-ALP-001 | planned |\n`,
  )
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal"
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/missing.ts"],
        tests: ["test/a.test.ts"]
      },
      {
        srq: "SRQ-ALP-002",
        impl: ["src/b.ts"],
        tests: ["test/a.test.ts"]
      }
    ]
  })

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")), records: emptyRecords() }
}

/** A requirement of the fixture, as the report shows it, with the report around it. */
export function srqNode(fx: Fixture, id: string) {
  const report = evaluateSystem(fx.manifest, undefined, undefined, fx.records)
  const node = report.srqs.find((s) => s.id === id)
  assert.ok(node, `${id} must be part of the report`)
  return { node, report }
}
