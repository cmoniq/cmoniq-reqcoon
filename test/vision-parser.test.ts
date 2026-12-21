import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest, readVisionDir } from "../src/index.js"

/**
 * The vision tier of a project: the vision statements above the product requirements.
 *
 * A vision statement is a page of its own (`# VIS-<PREFIX>-NNN — Title`) and a product
 * requirement names it upward with `**Vision:**`. These tests pin the behaviour of the
 * reader and of the report: what a vision statement says, how a product requirement links
 * to it, and what the report says when the link points at nothing.
 */

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

interface Fixture {
  readonly dir: string
  readonly manifestPath: string
}

interface FixtureOptions {
  /** The folder the manifest names for the vision statements, relative to the project. */
  readonly visionPath?: string
}

/**
 * A project of two product requirements: one that names a vision statement and one that
 * names none. A product requirement without a vision is a valid product requirement.
 */
function writeFixture(options?: FixtureOptions): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-vision-"))
  const visionDir = options?.visionPath ?? ".specify/vision"
  mkdirSync(join(dir, visionDir), { recursive: true })
  mkdirSync(join(dir, ".specify/intent"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })

  writeFileSync(join(dir, "src/core.ts"), "export const x = 1\n")
  writeFileSync(
    join(dir, visionDir, "VIS-ALP-001.md"),
    "---\ndraft_state: accepted\nverified: 2026-12-01\n---\n# VIS-ALP-001 — Keep the core trustworthy\n",
  )
  writeFileSync(join(dir, visionDir, "VIS-ALP-002.md"), "# VIS-ALP-002 — Grow the team\n")
  writeFileSync(
    join(dir, ".specify/intent/PRQ-ALP-001.md"),
    "# PRQ-ALP-001 — Keep the core reliable\n**Vision:** [VIS-ALP-001](../vision/VIS-ALP-001.md)\n",
  )
  writeFileSync(join(dir, ".specify/intent/PRQ-ALP-002.md"), "# PRQ-ALP-002 — Serve the team well\n")
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-002.md"),
    "# UC-ALP-002 — Run the team flow\n**Required by:** PRQ-ALP-002\n",
  )
  writeFileSync(
    join(dir, ".specify/system-requirements/core.md"),
    `${SRQ_HEADER}| SRQ-ALP-001 | Core exports x. | Test — test/core.test.ts | UC-ALP-001 | verified |\n` +
      `| SRQ-ALP-002 | The team flow works. | Test — test/core.test.ts | UC-ALP-002 | verified |\n`,
  )

  const manifestPath = join(dir, "alignment.json")
  writeConfig(manifestPath, {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", tracked_impl: ["src"] },
    paths: {
      base: ".specify",
      ...(options?.visionPath ? { vision: options.visionPath } : {}),
    },
    links: [
      { srq: "SRQ-ALP-001", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
      { srq: "SRQ-ALP-002", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
    ],
  })

  return { dir, manifestPath }
}

function reportFor(fx: Fixture) {
  return evaluateSystem(loadSystemManifest(fx.manifestPath))
}

test("reads a vision statement: id, title, front matter and file", () => {
  const fx = writeFixture()
  try {
    const { items, duplicates } = readVisionDir(join(fx.dir, ".specify/vision"), fx.dir)
    assert.deepEqual(duplicates, [])
    assert.equal(items.size, 2)

    const vision = items.get("VIS-ALP-001")!
    assert.equal(vision.title, "Keep the core trustworthy")
    assert.equal(vision.draftState, "accepted")
    assert.equal(vision.verifiedDate, "2026-12-01")
    assert.equal(vision.file, ".specify/vision/VIS-ALP-001.md")
    assert.ok(vision.contentHash.length > 0, "a vision statement carries the hash of its text")

    const plain = items.get("VIS-ALP-002")!
    assert.equal(plain.title, "Grow the team")
    assert.equal(plain.draftState, "")
    assert.equal(plain.verifiedDate, "")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reads no bare vision id: a page without a prefix names nothing", () => {
  const fx = writeFixture()
  try {
    writeFileSync(join(fx.dir, ".specify/vision/VIS-003.md"), "# VIS-003 — Without a prefix\n")
    const { items } = readVisionDir(join(fx.dir, ".specify/vision"), fx.dir)
    assert.equal(items.has("VIS-003"), false)
    assert.equal(items.has("VIS-ALP-001"), true)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("links a product requirement upward to the vision statement it names", () => {
  const fx = writeFixture()
  try {
    const report = reportFor(fx)
    const prq = report.prqs.find((p) => p.id === "PRQ-ALP-001")!
    assert.deepEqual(prq.visions, ["VIS-ALP-001"])

    const vision = report.visions.find((v) => v.id === "VIS-ALP-001")!
    assert.ok(vision, "the named vision statement is part of the report")
    assert.deepEqual(vision.prqs.map((p) => p.id), ["PRQ-ALP-001"])
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("keeps a product requirement without a vision valid", () => {
  const fx = writeFixture()
  try {
    const report = reportFor(fx)
    const prq = report.prqs.find((p) => p.id === "PRQ-ALP-002")!
    assert.ok(prq, "a product requirement without a vision is part of the report")
    assert.deepEqual(prq.visions, [])
    assert.deepEqual(report.findings.filter((f) => f.nodeId === "PRQ-ALP-002"), [])
    assert.equal(report.findings.some((f) => f.kind === "unknown-vision"), false)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("exposes the chain VIS to PRQ to UC to SRQ in the report of a project", () => {
  const fx = writeFixture()
  try {
    const report = reportFor(fx)
    const vision = report.visions.find((v) => v.id === "VIS-ALP-001")!
    const prq = vision.prqs[0]!
    assert.equal(prq.id, "PRQ-ALP-001")
    const uc = prq.directUcs[0]!
    assert.equal(uc.id, "UC-ALP-001")
    assert.deepEqual(uc.srqs.map((s) => s.id), ["SRQ-ALP-001"])
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reports a duplicated vision id instead of silently keeping one of them", () => {
  const fx = writeFixture()
  try {
    writeFileSync(join(fx.dir, ".specify/vision/second.md"), "# VIS-ALP-001 — Another statement\n")
    const report = reportFor(fx)
    const finding = report.findings.find((f) => f.kind === "duplicate-id")
    assert.ok(finding, "a duplicated vision id must be reported")
    assert.equal(finding.nodeId, "VIS-ALP-001")
    assert.equal(finding.path, ".specify/vision/second.md")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("names a vision link that points at no vision statement", () => {
  const fx = writeFixture()
  try {
    writeFileSync(
      join(fx.dir, ".specify/intent/PRQ-ALP-003.md"),
      "# PRQ-ALP-003 — A wish without a vision\n**Vision:** VIS-ALP-404\n",
    )
    const report = reportFor(fx)
    const finding = report.findings.find((f) => f.kind === "unknown-vision")
    assert.ok(finding, "a broken vision link must be reported")
    assert.equal(finding.nodeId, "PRQ-ALP-003")
    assert.match(finding.message, /VIS-ALP-404/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reads the vision statements from the folder the manifest names", () => {
  const fx = writeFixture({ visionPath: "docs/vision" })
  try {
    const report = reportFor(fx)
    assert.deepEqual(report.visions.map((v) => v.id), ["VIS-ALP-001", "VIS-ALP-002"])
    assert.equal(report.visions[0]!.file, "docs/vision/VIS-ALP-001.md")
    assert.deepEqual(report.prqs.find((p) => p.id === "PRQ-ALP-001")?.visions, ["VIS-ALP-001"])
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("hashes the content of a vision statement and of a product requirement", () => {
  const fx = writeFixture()
  try {
    const first = reportFor(fx)
    const visionHash = first.visions.find((v) => v.id === "VIS-ALP-001")!.contentHash
    const prqHash = first.prqs.find((p) => p.id === "PRQ-ALP-001")!.contentHash
    assert.ok(visionHash.length > 0)
    assert.ok(prqHash.length > 0)
    assert.notEqual(visionHash, prqHash)

    // The same content has the same hash on every run.
    const second = reportFor(fx)
    assert.equal(second.visions.find((v) => v.id === "VIS-ALP-001")!.contentHash, visionHash)
    assert.equal(second.prqs.find((p) => p.id === "PRQ-ALP-001")!.contentHash, prqHash)

    // A changed text is a new hash.
    writeFileSync(
      join(fx.dir, ".specify/vision/VIS-ALP-001.md"),
      "---\ndraft_state: accepted\nverified: 2026-12-01\n---\n# VIS-ALP-001 — Keep the core trustworthy and fast\n",
    )
    const third = reportFor(fx)
    assert.notEqual(third.visions.find((v) => v.id === "VIS-ALP-001")!.contentHash, visionHash)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("hashes the same text the same way, whatever the line endings are", () => {
  const fx = writeFixture()
  try {
    const lf = reportFor(fx)
    const page = join(fx.dir, ".specify/vision/VIS-ALP-001.md")
    const text = readFileSync(page, "utf8")
    writeFileSync(page, text.split("\n").join("\r\n"))
    const crlf = reportFor(fx)
    assert.equal(crlf.visions.find((v) => v.id === "VIS-ALP-001")!.contentHash, lf.visions[0]!.contentHash)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reads no vision statement from a project that has none", () => {
  const fx = writeFixture()
  try {
    rmSync(join(fx.dir, ".specify/vision"), { recursive: true, force: true })
    // The product requirement names no vision statement either: a project without a
    // vision tier is a project without a vision tier.
    writeFileSync(join(fx.dir, ".specify/intent/PRQ-ALP-001.md"), "# PRQ-ALP-001 — Keep the core reliable\n")
    const report = reportFor(fx)
    assert.deepEqual(report.visions, [])
    assert.deepEqual(report.findings.filter((f) => f.kind === "unknown-vision"), [])
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
