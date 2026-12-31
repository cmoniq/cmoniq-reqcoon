import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  canonicalJson,
  discoverProjectElements,
  evaluateWorkspace,
  sha256Hex,
} from "../src/index.js"

/**
 * The declarative element discovery of `[[coverage.elements]]`.
 *
 * A project that is built from configuration files has named parts — a skill, a tool, a
 * cron job, a channel. The contract of this test file: the parts are found, each part
 * carries its own hash, a use case claims a part by its exact id, and a part nobody
 * claims is reported without ever blocking anything.
 * Proves TST-REQ-011, TST-REQ-019 — the system requirements whose proof this suite carries.
 */

const SRQ_TABLE = [
  "| ID | Requirement | Verification | Serves | State |",
  "|---|---|---|---|---|",
  "| SRQ-ALP-001 | The core stays honest. | Test — test/a.test.ts | UC-ALP-001 | verified |",
  "",
].join("\n")

/** The configuration tree the elements are discovered in. */
function writeElementTree(dir: string): void {
  mkdirSync(join(dir, "home/skills/alpha"), { recursive: true })
  mkdirSync(join(dir, "home/skills/nested/beta"), { recursive: true })
  writeFileSync(join(dir, "home/skills/alpha/SKILL.md"), "# alpha\n")
  writeFileSync(join(dir, "home/skills/nested/beta/SKILL.md"), "# beta\n")
  writeFileSync(join(dir, "home/SOUL.md"), "# soul\n")
  writeFileSync(
    join(dir, "home/tools.json"),
    JSON.stringify({ tools: ["read_file", "web_search"] }, null, 2),
  )
  writeFileSync(
    join(dir, "home/jobs.json"),
    JSON.stringify(
      {
        jobs: [
          { id: "j1", name: "daily", prompt: "daily work" },
          { id: "j2", name: "weekly", prompt: "weekly work" },
        ],
      },
      null,
      2,
    ),
  )
  writeFileSync(
    join(dir, "home/channels.json"),
    JSON.stringify({ platforms: { whatsapp: [{ id: "a" }], matrix: [] } }, null, 2),
  )
}

/** One documentation page that lists the parts of a project. */
interface DocumentationPage {
  /** The path of the page, relative to the root of the project. */
  readonly page: string
  /** What the page writes. */
  readonly content: string
}

/**
 * A workspace whose use case claims `skill:alpha` and `tool:read_file`.
 *
 * The optional pages are the documentation that lists the parts of the project: the
 * registration names them, and they hold the exact id of every part they list.
 */
function writeWorkspace(
  dir: string,
  mode: "internal" | "external",
  documentation: readonly DocumentationPage[] = [],
): void {
  mkdirSync(join(dir, "docs/requirements/epics"), { recursive: true })
  mkdirSync(join(dir, "docs/requirements/use-cases"), { recursive: true })
  mkdirSync(join(dir, "docs/requirements/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/app.ts"), "export const app = 1\n")
  writeFileSync(join(dir, "docs/requirements/intent.md"), "# PRQ-ALP-001 — Keep the agent honest\n")
  writeFileSync(
    join(dir, "docs/requirements/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Honesty\n**Purpose:** The agent stays honest.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, "docs/requirements/use-cases/UC-ALP-001.md"),
    [
      "# UC-ALP-001 — Every skill is documented",
      "**Required by:** PRQ-ALP-001",
      "**Epic:** EPI-ALP-001",
      "**Realised by:** the skills and the tools the agent has:",
      "",
      "- `skill:alpha`",
      "- `tool:read_file`",
      "",
    ].join("\n"),
  )
  writeFileSync(join(dir, "docs/requirements/system-requirements/core.md"), SRQ_TABLE)
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode,
    },
    paths: {
      base: "docs/requirements",
    },
    coverage: {
      ...(documentation.length ? { element_docs: documentation.map((doc) => doc.page) } : {}),
      elements: [
        {
          kind: "skill",
          glob: "home/skills/**/SKILL.md",
          name_from: "parent_dir",
        },
        {
          kind: "tool",
          file: "home/tools.json",
          json_path: "tools[]",
        },
      ],
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/app.ts"],
        docs: ["docs/requirements/system-requirements/core.md"],
      },
    ],
  })
  for (const doc of documentation) {
    const abs = join(dir, doc.page)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, doc.content)
  }
}

function makeTempDir(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

test("a glob element is named after the directory that holds it (WF-REQ-08)", () => {
  const dir = makeTempDir("reqcoon-elements-glob-")
  try {
    writeElementTree(dir)
    const elements = discoverProjectElements(dir, [
      { kind: "skill", glob: "home/skills/**/SKILL.md", nameFrom: "parent_dir" },
    ])

    assert.deepEqual(
      elements.map((e) => e.id),
      ["skill:alpha", "skill:beta"],
    )
    assert.deepEqual(
      elements.map((e) => e.sourceFile),
      ["home/skills/alpha/SKILL.md", "home/skills/nested/beta/SKILL.md"],
    )
    assert.equal(elements[0]!.sha256, sha256Hex("# alpha\n"))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the three json path forms name their elements exactly", () => {
  const dir = makeTempDir("reqcoon-elements-json-")
  try {
    writeElementTree(dir)
    const elements = discoverProjectElements(dir, [
      { kind: "tool", file: "home/tools.json", jsonPath: "tools[]" },
      { kind: "cron", file: "home/jobs.json", jsonPath: "jobs[].name" },
      { kind: "channel", file: "home/channels.json", jsonPath: "platforms.*" },
    ])

    assert.deepEqual(
      elements.map((e) => e.id),
      [
        "channel:matrix",
        "channel:whatsapp",
        "cron:daily",
        "cron:weekly",
        "tool:read_file",
        "tool:web_search",
      ],
    )
    // Every element carries a hash of its own slice, not of the whole file.
    assert.equal(new Set(elements.map((e) => e.sha256)).size, elements.length)
    const daily = elements.find((e) => e.id === "cron:daily")!
    assert.equal(daily.sha256, sha256Hex(canonicalJson({ id: "j1", name: "daily", prompt: "daily work" })))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("changing one json entry changes only the hash of that entry", () => {
  const dir = makeTempDir("reqcoon-elements-mutate-")
  try {
    writeElementTree(dir)
    const spec = [{ kind: "cron", file: "home/jobs.json", jsonPath: "jobs[].name" }]
    const before = discoverProjectElements(dir, spec)

    const jobs = JSON.parse(readFileSync(join(dir, "home/jobs.json"), "utf8")) as {
      jobs: Array<{ id: string; name: string; prompt: string }>
    }
    jobs.jobs[0].prompt = "daily work, changed"
    writeFileSync(join(dir, "home/jobs.json"), JSON.stringify(jobs, null, 2))
    const after = discoverProjectElements(dir, spec)

    const hashOf = (rows: typeof before, id: string) => rows.find((e) => e.id === id)!.sha256
    assert.notEqual(hashOf(before, "cron:daily"), hashOf(after, "cron:daily"))
    assert.equal(hashOf(before, "cron:weekly"), hashOf(after, "cron:weekly"))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a claimed element is no orphan, an unclaimed one is reported", () => {
  const dir = makeTempDir("reqcoon-elements-claim-")
  try {
    writeElementTree(dir)
    writeWorkspace(dir, "internal")
    const report = evaluateWorkspace(dir)
    const system = report.systems.find((s) => s.id === "alpha")!

    const elements = system.elements ?? []
    const claimed = elements.find((e) => e.id === "skill:alpha")!
    assert.equal(claimed.orphan, false)
    assert.deepEqual(claimed.claimedBy, ["UC-ALP-001"])

    const orphan = elements.find((e) => e.id === "skill:beta")!
    assert.equal(orphan.orphan, true)
    assert.deepEqual(orphan.claimedBy, [])

    const findings = system.findings.filter((f) => f.kind === "orphan-impl" && f.nodeId === "skill:beta")
    assert.equal(findings.length, 1)
    assert.equal(findings[0]!.severity, "warning")
    assert.equal(findings[0]!.path, "home/skills/nested/beta/SKILL.md")
    // An unclaimed element is a warning, never an incident: Reqcoon never blocks a commit.
    assert.equal(system.findings.filter((f) => f.severity === "incident").length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("an external project reports no orphan element", () => {
  const dir = makeTempDir("reqcoon-elements-external-")
  try {
    writeElementTree(dir)
    writeWorkspace(dir, "external")
    const report = evaluateWorkspace(dir)
    const system = report.systems.find((s) => s.id === "alpha")!

    assert.equal(system.elements, undefined)
    assert.equal(system.findings.filter((f) => f.kind === "orphan-impl").length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a part that the named pages do not list is shown, and a listed one is not", () => {
  const dir = makeTempDir("reqcoon-elements-docs-")
  try {
    writeElementTree(dir)
    writeWorkspace(dir, "internal", [
      {
        page: "docs/parts.md",
        content: [
          "# The parts of Alpha",
          "",
          "- `skill:alpha` — the skill that starts the day.",
          "- `tool:web_search` — the tool that searches the web.",
          "",
        ].join("\n"),
      },
    ])
    const report = evaluateWorkspace(dir)
    const system = report.systems.find((s) => s.id === "alpha")!

    const elements = system.elements ?? []
    assert.equal(elements.find((e) => e.id === "skill:alpha")!.documented, true)
    assert.equal(elements.find((e) => e.id === "skill:beta")!.documented, false)

    // The page names `skill:alpha` and `tool:web_search`; the other two parts are shown.
    // A part that a use case claims is shown as well: the documentation is the list
    // that every part belongs to.
    const undocumented = system.findings.filter((f) => f.kind === "undocumented-element")
    assert.deepEqual(undocumented.map((f) => f.nodeId).sort(), ["skill:beta", "tool:read_file"])
    const beta = undocumented.find((f) => f.nodeId === "skill:beta")!
    assert.equal(beta.severity, "warning")
    assert.equal(beta.path, "home/skills/nested/beta/SKILL.md")
    // A part that the documentation misses is a warning, never an incident.
    assert.equal(system.findings.filter((f) => f.severity === "incident").length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the check with the use cases keeps working, and a part is shown once", () => {
  const dir = makeTempDir("reqcoon-elements-docs-claim-")
  try {
    writeElementTree(dir)
    writeWorkspace(dir, "internal", [
      {
        page: "docs/parts.md",
        content: "# The parts of Alpha\n\n- `skill:alpha`\n- `tool:web_search`\n",
      },
    ])
    const report = evaluateWorkspace(dir)
    const system = report.systems.find((s) => s.id === "alpha")!

    // `skill:beta` is claimed by no use case and named by no page: it is shown once,
    // as the part that the documentation misses.
    const beta = system.findings.filter((f) => f.nodeId === "skill:beta")
    assert.equal(beta.length, 1)
    assert.equal(beta[0]!.kind, "undocumented-element")

    // `tool:web_search` is named by the documentation but claimed by no use case: the
    // check with the use cases still works.
    const webSearch = system.findings.filter((f) => f.nodeId === "tool:web_search")
    assert.equal(webSearch.length, 1)
    assert.equal(webSearch[0]!.kind, "orphan-impl")
    assert.equal(webSearch[0]!.severity, "warning")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a documentation page that is not there is reported", () => {
  const dir = makeTempDir("reqcoon-elements-docs-missing-")
  try {
    writeElementTree(dir)
    writeWorkspace(dir, "internal", [{ page: "docs/parts.md", content: "# The parts of Alpha\n" }])
    rmSync(join(dir, "docs/parts.md"))
    const report = evaluateWorkspace(dir)
    const system = report.systems.find((s) => s.id === "alpha")!

    // A page that cannot be read names no part, so the reason is named instead of
    // leaving every part of the project looking unnamed.
    const missing = system.findings.filter(
      (f) => f.kind === "broken-link" && f.path === "docs/parts.md",
    )
    assert.equal(missing.length, 1)
    assert.equal(missing[0]!.severity, "warning")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
