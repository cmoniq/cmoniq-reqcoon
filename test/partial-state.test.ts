import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest, type SystemManifest } from "../src/index.js"

/**
 * The documented state `partial` — a requirement that is required, and only partly built.
 *
 * The state was added to the vocabulary on the developer's decision of 2026-11-30 (D57). A row that
 * carries it says in its verification what is there and what is missing. The engine must
 * neither call the state unknown nor treat the row as completely built: without the agentic
 * state of reqoncile there is nothing that says the rest of it exists.
 */

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"
const SRQ_ROWS = `${SRQ_HEADER}| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |\n| SRQ-ALP-003 | Future feature. | Partly built: the export is there, the audit is not. | UC-ALP-001 | partial |\n`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
}

/** A small requirement set whose third requirement is only partly built. */
function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-partial-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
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
  writeFileSync(join(dir, ".specify/system-requirements/core.md"), SRQ_ROWS)

  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"]
      }
    ]
  })

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")) }
}

test("a partly built requirement is not a completely built one", () => {
  const fx = setupFixture()
  try {
    const report = evaluateSystem(fx.manifest)
    const node = report.srqs.find((s) => s.id === "SRQ-ALP-003")
    assert.ok(node, "the partly built requirement must be part of the report")
    assert.equal(node.alignmentState, "unimplemented", "a partly built requirement is not implemented")
    assert.equal(
      report.findings.some((f) => f.kind === "invalid-state"),
      false,
      "the state is known",
    )
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
