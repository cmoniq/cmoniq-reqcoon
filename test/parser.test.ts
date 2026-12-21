import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest, readArtefactDir, readFrontMatter, readSrqDir, VALID_DOC_STATES } from "../src/index.js"

/**
 * The parser is the door to every other truth: what it reads wrong, the report
 * reports wrong. These tests pin the behaviour against the artefact format the
 * requirement set uses: the identifier in the heading, the links in the marker
 * lines, and the requirement rows in the tables.
 * Proves TST-REQ-003 — the system requirements whose proof this suite carries.
 */

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

interface Fixture {
  readonly dir: string
  readonly base: string
}

function writeFixture(options?: { eol?: "\n" | "\r\n"; requirements?: string; useCases?: Record<string, string> }): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-parser-"))
  const base = join(dir, "docs/requirements")
  const eol = options?.eol ?? "\n"
  const lines = (text: string): string => text.split("\n").join(eol)

  mkdirSync(join(base, "epics"), { recursive: true })
  mkdirSync(join(base, "use-cases"), { recursive: true })
  mkdirSync(join(base, "system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/core.ts"), "export const x = 1\n")

  writeFileSync(
    join(base, "intent.md"),
    lines(`---\ndraft_state: accepted\nverified: 2026-11-20\n---\n# PRQ-CORE-001 — Keep the core reliable\n`),
  )
  writeFileSync(
    join(base, "epics/EPI-CORE-001.md"),
    lines(`# EPI-CORE-001 — Core reliability\n**Purpose:** The core stays verified.\n**Required by:** [PRQ-CORE-001](../intent.md)\n`),
  )

  const useCases = options?.useCases ?? {
    "UC-CORE-001": `# UC-CORE-001 — Run the core safely\n**Required by:** [PRQ-CORE-001](../intent.md)\n**Epic:** [EPI-CORE-001](../epics/EPI-CORE-001.md)\n**Realised by:** \`src/core.ts\`\n  \`src/extra.ts\`\n**Needs before it can be realised:** A stable build.\n`,
  }
  for (const [name, content] of Object.entries(useCases)) {
    writeFileSync(join(base, `use-cases/${name}.md`), lines(content))
  }

  const requirements =
    options?.requirements ??
    `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. | Test — test/core.test.ts | UC-CORE-001 | verified |\n`
  writeFileSync(join(base, "system-requirements/core.md"), lines(requirements))

  return { dir, base }
}

function manifestFor(dir: string): string {
  const path = join(dir, "alignment.json")
  writeConfig(path, {
    system: { id: "core", name: "Core", prefix: "CORE", tracked_impl: ["src"] },
    paths: { base: "docs/requirements" },
    links: [{ srq: "SRQ-CORE-001", impl: ["src/core.ts"] }],
  })
  return path
}

test("parses PRQ, EPI and UC artefacts: front matter, links, purpose, realised files and needs", () => {
  const fx = writeFixture()
  try {
    const { items: prqs } = readArtefactDir(fx.base, "PRQ", fx.dir)
    assert.equal(prqs.size, 1)
    const prq = prqs.get("PRQ-CORE-001")!
    assert.equal(prq.title, "Keep the core reliable")
    assert.equal(prq.draftState, "accepted")
    assert.equal(prq.verifiedDate, "2026-11-20")
    assert.equal(prq.file, "docs/requirements/intent.md")

    const { items: epics } = readArtefactDir(join(fx.base, "epics"), "EPI", fx.dir)
    const epi = epics.get("EPI-CORE-001")!
    assert.equal(epi.purpose, "The core stays verified.")
    assert.deepEqual(epi.serves, ["PRQ-CORE-001"])

    const { items: ucs } = readArtefactDir(join(fx.base, "use-cases"), "UC", fx.dir)
    const uc = ucs.get("UC-CORE-001")!
    assert.deepEqual(uc.serves, ["PRQ-CORE-001"])
    assert.deepEqual(uc.epics, ["EPI-CORE-001"])
    // The "Realised by" list continues on the indented lines below it.
    assert.deepEqual(uc.realised, ["src/core.ts", "src/extra.ts"])
    assert.equal(uc.needs, "A stable build.")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reads one SRQ row per requirement and every use case it serves", () => {
  const fx = writeFixture({
    requirements: `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. | Test — test/core.test.ts | UC-CORE-001, UC-CORE-002 | verified |\n`,
    useCases: {
      "UC-CORE-001": "# UC-CORE-001 — First\n**Required by:** PRQ-CORE-001\n",
      "UC-CORE-002": "# UC-CORE-002 — Second\n**Required by:** PRQ-CORE-001\n",
    },
  })
  try {
    const srqs = readSrqDir(join(fx.base, "system-requirements"), fx.dir)
    assert.equal(srqs.length, 1)
    assert.equal(srqs[0]!.id, "SRQ-CORE-001")
    assert.equal(srqs[0]!.requirement, "Core exports x.")
    assert.equal(srqs[0]!.verification, "Test — test/core.test.ts")
    assert.deepEqual(srqs[0]!.serves, ["UC-CORE-001", "UC-CORE-002"])
    assert.equal(srqs[0]!.docState, "verified")
    assert.equal(srqs[0]!.area, "core")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("CRLF and LF artefacts parse to the same thing", () => {
  const lf = writeFixture()
  const crlf = writeFixture({ eol: "\r\n" })
  try {
    const readAll = (fx: Fixture) => {
      const { items: prqs } = readArtefactDir(join(fx.base), "PRQ", fx.dir)
      const { items: epics } = readArtefactDir(join(fx.base, "epics"), "EPI", fx.dir)
      const { items: ucs } = readArtefactDir(join(fx.base, "use-cases"), "UC", fx.dir)
      const srqs = readSrqDir(join(fx.base, "system-requirements"), fx.dir)
      return { prqs, epics, ucs, srqs }
    }
    assert.deepEqual(readAll(crlf), readAll(lf))
  } finally {
    rmSync(lf.dir, { recursive: true, force: true })
    rmSync(crlf.dir, { recursive: true, force: true })
  }
})

test("reports a duplicated artefact id instead of silently keeping one of them", () => {
  const fx = writeFixture()
  try {
    writeFileSync(
      join(fx.base, "use-cases/UC-CORE-002.md"),
      "# UC-CORE-001 — Run the core safely\n**Required by:** PRQ-CORE-001\n",
    )
    const { items, duplicates } = readArtefactDir(join(fx.base, "use-cases"), "UC", fx.dir)
    assert.equal(duplicates.length, 1)
    assert.equal(duplicates[0]!.id, "UC-CORE-001")
    assert.equal(duplicates[0]!.file, "docs/requirements/use-cases/UC-CORE-002.md")
    assert.equal(items.size, 1)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("knows the state vocabulary and names a state outside it", () => {
  const fx = writeFixture({
    requirements: `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. | Test | UC-CORE-001 | banana |\n`,
  })
  try {
    assert.equal(VALID_DOC_STATES.has("banana" as never), false)
    const report = evaluateSystem(loadSystemManifest(manifestFor(fx.dir)))
    const finding = report.findings.find((f) => f.kind === "invalid-state")
    assert.ok(finding, "an unknown state must be reported")
    assert.equal(finding.nodeId, "SRQ-CORE-001")
    assert.match(finding.message, /banana/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("knows the state partial and names no state outside it", () => {
  const fx = writeFixture({
    requirements: `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. | Test — partly built | UC-CORE-001 | partial |\n`,
  })
  try {
    assert.equal(VALID_DOC_STATES.has("partial"), true)
    const report = evaluateSystem(loadSystemManifest(manifestFor(fx.dir)))
    assert.equal(
      report.findings.some((f) => f.kind === "invalid-state"),
      false,
      "a partly built requirement must not be reported as an unknown state",
    )
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reads a row whose cell carries an escaped pipe as one cell", () => {
  const fx = writeFixture({
    requirements: `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. | Test — the command \`reqcoon bridge \\| summary\` | UC-CORE-001 | verified |\n`,
  })
  try {
    const srqs = readSrqDir(join(fx.base, "system-requirements"), fx.dir)
    assert.equal(srqs[0]!.verification, "Test — the command `reqcoon bridge | summary`")
    assert.deepEqual(srqs[0]!.serves, ["UC-CORE-001"])
    assert.equal(srqs[0]!.docState, "verified")
    const report = evaluateSystem(loadSystemManifest(manifestFor(fx.dir)))
    assert.equal(
      report.findings.some((f) => f.kind === "orphan-srq"),
      false,
      "a row with an escaped pipe must still serve its use case",
    )
    assert.equal(
      report.findings.some((f) => f.kind === "invalid-state"),
      false,
      "a row with an escaped pipe must still carry its state",
    )
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("names a requirement whose verification clause is empty", () => {
  const fx = writeFixture({
    requirements: `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. |  | UC-CORE-001 | verified |\n`,
  })
  try {
    const srqs = readSrqDir(join(fx.base, "system-requirements"), fx.dir)
    assert.equal(srqs[0]!.verification, "")
    const report = evaluateSystem(loadSystemManifest(manifestFor(fx.dir)))
    const finding = report.findings.find((f) => f.kind === "empty-verification")
    assert.ok(finding, "an empty verification clause must be reported")
    assert.equal(finding.nodeId, "SRQ-CORE-001")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("names a use case that no requirement serves", () => {
  const fx = writeFixture({
    useCases: {
      "UC-CORE-001": "# UC-CORE-001 — Served\n**Required by:** PRQ-CORE-001\n",
      "UC-CORE-002": "# UC-CORE-002 — Served by nobody\n**Required by:** PRQ-CORE-001\n",
    },
  })
  try {
    const report = evaluateSystem(loadSystemManifest(manifestFor(fx.dir)))
    const finding = report.findings.find((f) => f.kind === "uncovered-uc")
    assert.ok(finding, "an uncovered use case must be reported")
    assert.equal(finding.nodeId, "UC-CORE-002")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("reads the front matter of an artefact", () => {
  assert.deepEqual(readFrontMatter("---\ndraft_state: accepted\nverified: 2026-11-20\n---\n# X\n"), {
    draft_state: "accepted",
    verified: "2026-11-20",
  })
  assert.deepEqual(readFrontMatter("# no front matter\n"), {})
  // A nested block is not a flat key/value pair: the indented line is skipped and the
  // parent key keeps an empty value.
  assert.deepEqual(readFrontMatter("---\nnested:\n  key: value\n---\n# X\n"), { nested: "" })
})

test("parses the artefact format of the requirement set", () => {
  const fx = writeFixture({
    requirements: `${SRQ_HEADER}| SRQ-CORE-001 | Core exports x. | Test — test/core.test.ts | UC-CORE-001, UC-CORE-002 | verified |\n`,
    useCases: {
      "UC-CORE-001":
        "# UC-CORE-001 — First\n**Required by:** PRQ-CORE-001\n**Epic:** EPI-CORE-001\n**Realised by:** `src/core.ts`\n  `src/extra.ts`\n**Needs before it can be realised:** A stable build.\n",
      "UC-CORE-002": "# UC-CORE-002 — Second\n**Required by:** PRQ-CORE-001\n**Epic:** EPI-CORE-001\n",
    },
  })
  try {
    const { items: prqs } = readArtefactDir(fx.base, "PRQ", fx.dir)
    const { items: epics } = readArtefactDir(join(fx.base, "epics"), "EPI", fx.dir)
    const { items: ucs } = readArtefactDir(join(fx.base, "use-cases"), "UC", fx.dir)
    const srqs = readSrqDir(join(fx.base, "system-requirements"), fx.dir)

    // The identifier is in the heading, the title is the text after the dash, and the
    // front matter carries the two dates of the artefact.
    const prq = prqs.get("PRQ-CORE-001")!
    assert.equal(prq.title, "Keep the core reliable")
    assert.equal(prq.file, "docs/requirements/intent.md")
    assert.deepEqual(prq.serves, [])
    assert.deepEqual(prq.epics, [])
    assert.equal(prq.purpose, "")
    assert.deepEqual(prq.realised, [])
    assert.equal(prq.needs, "")
    assert.equal(prq.draftState, "accepted")
    assert.equal(prq.verifiedDate, "2026-11-20")

    // An epic names the product requirement it serves and states its purpose.
    const epic = epics.get("EPI-CORE-001")!
    assert.equal(epic.title, "Core reliability")
    assert.equal(epic.file, "docs/requirements/epics/EPI-CORE-001.md")
    assert.deepEqual(epic.serves, ["PRQ-CORE-001"])
    assert.equal(epic.purpose, "The core stays verified.")
    assert.deepEqual(epic.epics, [])
    assert.deepEqual(epic.realised, [])
    assert.equal(epic.needs, "")

    // A use case names the epic it belongs to and the implementation that carries it.
    // The names of the "Realised by" line continue on the lines below it.
    const first = ucs.get("UC-CORE-001")!
    assert.equal(first.title, "First")
    assert.equal(first.file, "docs/requirements/use-cases/UC-CORE-001.md")
    assert.deepEqual(first.serves, ["PRQ-CORE-001"])
    assert.deepEqual(first.epics, ["EPI-CORE-001"])
    assert.deepEqual(first.realised, ["src/core.ts", "src/extra.ts"])
    assert.equal(first.needs, "A stable build.")
    assert.equal(first.draftState, "")
    assert.equal(first.verifiedDate, "")

    // A use case that names no implementation is a use case nothing carries.
    const second = ucs.get("UC-CORE-002")!
    assert.equal(second.title, "Second")
    assert.deepEqual(second.realised, [])
    assert.equal(second.needs, "")

    // A requirement row is a table row: the cells are the requirement, the
    // verification, the use cases it serves and the state.
    assert.equal(srqs.length, 1)
    const row = srqs[0]!
    assert.equal(row.id, "SRQ-CORE-001")
    assert.equal(row.requirement, "Core exports x.")
    assert.equal(row.verification, "Test — test/core.test.ts")
    assert.deepEqual(row.serves, ["UC-CORE-001", "UC-CORE-002"])
    assert.equal(row.docState, "verified")
    assert.equal(row.area, "core")
    assert.equal(row.file, "docs/requirements/system-requirements/core.md")
    assert.equal(row.draftState, "")
    assert.equal(row.verifiedDate, "")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("parses project-prefixed PRQ, EPI, and UC ids alongside SRQ rows without breaking chains", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-parser-prefixed-"))
  const base = join(dir, ".specify")
  try {
    mkdirSync(join(base, "intent"), { recursive: true })
    mkdirSync(join(base, "epics"), { recursive: true })
    mkdirSync(join(base, "use-cases"), { recursive: true })
    mkdirSync(join(base, "system-requirements"), { recursive: true })
    mkdirSync(join(dir, "src"), { recursive: true })
    writeFileSync(join(dir, "src/index.ts"), "export const ok = true\n")
    writeFileSync(join(base, "intent/PRQ-RFL-001.md"), "# PRQ-RFL-001 — Reflect on requirements live\n")
    writeFileSync(
      join(base, "epics/EPI-RFL-001.md"),
      "# EPI-RFL-001 — Live reflection\n**Required by:** [PRQ-RFL-001](../intent/PRQ-RFL-001.md)\n",
    )
    writeFileSync(
      join(base, "use-cases/UC-RFL-001.md"),
      "# UC-RFL-001 — Inspect governing SRQs\n**Required by:** [PRQ-RFL-001](../intent/PRQ-RFL-001.md)\n**Epic:** [EPI-RFL-001](../epics/EPI-RFL-001.md)\n",
    )
    writeFileSync(
      join(base, "system-requirements/reqflect.md"),
      `${SRQ_HEADER}| SRQ-RFL-001 | Resolve SRQ chain. | Test — TST-RFL-001 | UC-RFL-001 | verified |\n`,
    )
    const manifestPath = join(dir, "alignment.json")
    writeConfig(manifestPath, {
      system: { id: "reqflect", name: "reqflect", prefix: "RFL" },
      coverage: { tracked_impl: ["src"] },
      links: [{ srq: "SRQ-RFL-001", impl: ["src/index.ts"] }],
    })
    const { items: epics } = readArtefactDir(join(base, "epics"), "EPI", dir)
    const { items: ucs } = readArtefactDir(join(base, "use-cases"), "UC", dir)
    assert.deepEqual(epics.get("EPI-RFL-001")?.serves, ["PRQ-RFL-001"])
    assert.deepEqual(ucs.get("UC-RFL-001")?.serves, ["PRQ-RFL-001"])
    assert.deepEqual(ucs.get("UC-RFL-001")?.epics, ["EPI-RFL-001"])
    const report = evaluateSystem(loadSystemManifest(manifestPath))
    assert.deepEqual(report.srqs[0]?.serves, ["UC-RFL-001"])
    assert.equal(report.findings.some((f) => f.kind === "orphan-srq" || f.kind === "uncovered-uc"), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("reads no bare id: a page without a prefix and a bare reference name nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-parser-bare-"))
  const base = join(dir, ".specify/use-cases")
  try {
    mkdirSync(base, { recursive: true })
    writeFileSync(join(base, "UC-001.md"), "# UC-001 — A use case without a prefix\n")
    writeFileSync(join(base, "UC-CORE-002.md"), "# UC-CORE-002 — Bare references\n**Required by:** PRQ-001\n**Epic:** EPI-001\n")
    const { items } = readArtefactDir(base, "UC", dir)
    assert.equal(items.has("UC-001"), false)
    assert.deepEqual(items.get("UC-CORE-002")?.serves, [])
    assert.deepEqual(items.get("UC-CORE-002")?.epics, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
