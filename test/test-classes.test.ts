import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  evaluateSystem,
  loadSystemManifest,
  writeTestResultFile,
  type SystemManifest,
} from "../src/index.js"

/**
 * The class of a test and the release a verdict belongs to.
 *
 * A test proves a requirement with the code alone (`unit_test`) or on the running
 * board (`deployment_test`), and a verdict only speaks for the revision it was produced
 * at. Both are pinned here: a report that mixes the two lies about what was checked.
 * Proves TST-REQ-038, TST-REQ-057 — the system requirements whose proof this suite carries.
 */

const SRQ_ROWS = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | The core exports a. | Test — test/unit.test.ts | UC-ALP-001 | verified |
`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
}

function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-classes-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/unit.test.ts"), "console.log('unit')\n")
  writeFileSync(join(dir, "test/deploy.test.ts"), "console.log('deploy')\n")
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
    tests: {
      command: "node -e \"process.exit(0)\"",
      class: "unit_test",
      cases: [
        {
          srq: "SRQ-ALP-001",
          command: "node -e \"process.exit(0)\"",
          class: "deployment_test"
        }
      ]
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        unit_tests: ["test/unit.test.ts"],
        deployment_tests: ["test/deploy.test.ts"]
      }
    ]
  })

  const manifest = loadSystemManifest(join(dir, "alignment.json"))
  return { dir, manifest }
}

/** Write the record of the release the copy of the workspace holds. */
function writeRelease(fx: Fixture, tag: string, revision: string): void {
  mkdirSync(join(fx.dir, ".alignment"), { recursive: true })
  writeFileSync(
    join(fx.dir, ".alignment/release.json"),
    `${JSON.stringify({ tag, revision, refreshedAt: new Date().toISOString() }, null, 2)}\n`,
  )
}

test("the manifest reads the class of a run and of a case (WF-REQ-08)", () => {
  const fx = setupFixture()
  try {
    assert.ok(fx.manifest.tests, "the manifest declares a test command")
    assert.equal(fx.manifest.tests.class, "unit_test")
    assert.equal(fx.manifest.tests.cases.length, 1)
    assert.equal(fx.manifest.tests.cases[0]!.class, "deployment_test")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a test without a class is a test of the code", () => {
  const fx = setupFixture()
  try {
    const link = fx.manifest.links.find((l) => l.srq === "SRQ-ALP-001")
    assert.ok(link)
    assert.deepEqual(link.unit_tests, ["test/unit.test.ts"])
    assert.deepEqual(link.deployment_tests, ["test/deploy.test.ts"])
    // The older spelling `tests` is the code class.
    assert.deepEqual(link.tests, [])
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the linked test artefacts carry their class", () => {
  const fx = setupFixture()
  try {
    const report = evaluateSystem(fx.manifest)
    const row = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.ok(row, "the requirement is part of the report")
    const unit = row.tests.find((f) => f.path === "test/unit.test.ts")
    const deploy = row.tests.find((f) => f.path === "test/deploy.test.ts")
    assert.equal(unit?.class, "unit_test")
    assert.equal(deploy?.class, "deployment_test")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the report names the release the copy of the workspace holds", () => {
  const fx = setupFixture()
  try {
    writeRelease(fx, "release/abc1234", "abc1234def5678")
    const report = evaluateSystem(fx.manifest)
    assert.deepEqual(report.release, { tag: "release/abc1234", revision: "abc1234def5678" })
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a copy that names no release leaves the report without one", () => {
  const fx = setupFixture()
  try {
    const report = evaluateSystem(fx.manifest)
    assert.equal(report.release, undefined)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the verdict carries the class of the run that produced it", () => {
  const fx = setupFixture()
  try {
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: "alpha",
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "passed",
      exitCode: 0,
      durationMs: 10,
      output: "",
      class: "unit_test",
      cases: [],
    })
    const report = evaluateSystem(fx.manifest)
    const row = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.ok(row)
    assert.equal(row.testStatus, "passed")
    assert.equal(row.testClass, "unit_test")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a verdict of another release does not judge this one", () => {
  const fx = setupFixture()
  try {
    writeRelease(fx, "release/abc1234", "abc1234def5678")
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: "alpha",
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "passed",
      exitCode: 0,
      durationMs: 10,
      output: "",
      class: "unit_test",
      release: { tag: "release/old9999", revision: "old9999aaa" },
      cases: [],
    })
    const report = evaluateSystem(fx.manifest)
    const row = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.ok(row)
    assert.equal(row.testStatus, "unknown")
    const finding = report.findings.find((f) => f.kind === "stale-test-result")
    assert.ok(finding, "the report says that the verdict belongs to another release")
    assert.match(finding.message, /release\/old9999/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a verdict of the release judged applies", () => {
  const fx = setupFixture()
  try {
    writeRelease(fx, "release/abc1234", "abc1234def5678")
    writeTestResultFile(fx.manifest.paths.testResults, {
      schemaVersion: 1,
      system: "alpha",
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "passed",
      exitCode: 0,
      durationMs: 10,
      output: "",
      class: "unit_test",
      release: { tag: "release/abc1234", revision: "abc1234def5678" },
      cases: [],
    })
    const report = evaluateSystem(fx.manifest)
    const row = report.srqs.find((s) => s.id === "SRQ-ALP-001")
    assert.ok(row)
    assert.equal(row.testStatus, "passed")
    assert.equal(report.findings.find((f) => f.kind === "stale-test-result"), undefined)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
