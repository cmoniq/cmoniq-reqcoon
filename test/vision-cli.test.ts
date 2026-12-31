import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { runCli, type CliResult } from "./cli-helpers.js"
import { writeConfig } from "./write-config.js"

/**
 * The vision tier in the command line of Reqcoon: the search, the show and the report.
 *
 * A vision statement (`VIS-<PREFIX>-NNN`) sits above the product requirements: it says what
 * the project is for, and a product requirement names it upward with `**Vision:**`. These
 * tests pin what the command line says about that tier — that a search finds the vision
 * statements, that a show names one of them, and that the chain of a node that is below a
 * vision statement starts at it. A product requirement that names no vision statement stays
 * valid: its chain simply starts at the product requirement.
 */

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

/** The files of the project of the fixture, one per path. */
const FILES: Record<string, string> = {
  ".specify/vision/VIS-ALP-001.md":
    "---\ndraft_state: accepted\nverified: 2026-12-01\n---\n# VIS-ALP-001 — Keep the core trustworthy\n",
  ".specify/vision/VIS-ALP-002.md": "# VIS-ALP-002 — Grow the team\n",
  ".specify/intent/PRQ-ALP-001.md":
    "# PRQ-ALP-001 — Keep the core reliable\n**Vision:** [VIS-ALP-001](../vision/VIS-ALP-001.md)\n",
  ".specify/intent/PRQ-ALP-002.md": "# PRQ-ALP-002 — Serve the team well\n",
  ".specify/use-cases/UC-ALP-001.md": "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n",
  ".specify/use-cases/UC-ALP-002.md": "# UC-ALP-002 — Run the team flow\n**Required by:** PRQ-ALP-002\n",
  ".specify/system-requirements/core.md":
    `${SRQ_HEADER}| SRQ-ALP-001 | Core exports x. | Test — test/core.test.ts | UC-ALP-001 | verified |\n` +
    `| SRQ-ALP-002 | The team flow works. | Test — test/core.test.ts | UC-ALP-002 | verified |\n`,
  "src/core.ts": "export const x = 1\n",
}

/**
 * A workspace of one project with two product requirements: one that names a vision
 * statement and one that names none.
 */
function writeFixture(): string {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-vision-cli-"))
  const project = join(root, "alpha")
  for (const [rel, text] of Object.entries(FILES)) {
    const full = join(project, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, text)
  }
  writeConfig(join(project, "alignment.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", tracked_impl: ["src"] },
    paths: { base: ".specify" },
    links: [
      { srq: "SRQ-ALP-001", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
      { srq: "SRQ-ALP-002", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
    ],
  })
  return root
}

/** The command line in a workspace of the fixture, and the workspace removed afterwards. */
async function inFixture(args: string[]): Promise<CliResult> {
  const root = writeFixture()
  try {
    return await runCli([...args, "--root", root])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** The text a command line of the fixture answered with. */
async function textOf(args: string[]): Promise<string> {
  const result = await inFixture(args)
  assert.equal(result.code, 0, result.stderr)
  return result.stdout
}

/** The json a command line of the fixture answered with. */
async function jsonOf(args: string[]): Promise<Record<string, unknown>> {
  const result = await inFixture(args)
  assert.equal(result.code, 0, result.stderr)
  return JSON.parse(result.stdout) as Record<string, unknown>
}

/** The matches of a search, every one of them a node with its kind and its id. */
function matchesOf(parsed: Record<string, unknown>): { kind: string; id: string; file: string }[] {
  return (parsed.matches ?? []) as { kind: string; id: string; file: string }[]
}

test("the search finds the vision statements of the projects: --kind VIS (WF-REQ-05)", async () => {
  const matches = matchesOf(await jsonOf(["search", "--kind", "VIS", "--json"]))
  assert.deepEqual(
    matches.map((m) => m.id).sort(),
    ["VIS-ALP-001", "VIS-ALP-002"],
    "the search returns the two vision statements of the project",
  )
  assert.deepEqual([...new Set(matches.map((m) => m.kind))], ["VIS"], "a search narrowed to the vision tier")
  assert.ok(
    matches.every((m) => m.file.startsWith(".specify/vision/")),
    "a vision statement is found in the folder of the vision statements",
  )
})

test("the search without a kind of node returns the vision statements too", async () => {
  const kinds = matchesOf(await jsonOf(["search", "--json"])).map((m) => m.kind)
  assert.ok(kinds.includes("VIS"), "the unfiltered search holds the vision statements")
  assert.ok(kinds.includes("SRQ"), "the unfiltered search holds the requirements as well")
})

test("the search narrowed to another kind of node holds no vision statement", async () => {
  const matches = matchesOf(await jsonOf(["search", "--kind", "PRQ", "--json"]))
  assert.ok(matches.length > 0, "the product requirements are found")
  assert.equal(
    matches.some((m) => m.kind === "VIS"),
    false,
    "a search narrowed to the product requirements holds no vision statement",
  )
})

test("the search refuses a kind of node that nobody knows", async () => {
  const result = await inFixture(["search", "--kind", "EPI", "--json"])
  assert.equal(result.code, 2, "the search is refused")
  assert.equal(result.stdout, "", "a refused search writes no result")
  assert.ok(result.stderr.includes("unknown kind of node: EPI"), result.stderr)
  assert.ok(result.stderr.includes("VIS, PRQ, UC, SRQ"), "the refusal names the kinds it knows")
})

test("the show names a vision statement and the product requirements that name it", async () => {
  const stdout = await textOf(["show", "VIS-ALP-001"])
  assert.ok(stdout.includes("=== [alpha] VIS VIS-ALP-001 ==="), stdout)
  assert.ok(stdout.includes("Title: Keep the core trustworthy"), stdout)
  assert.ok(stdout.includes("Draft state: accepted"), stdout)
  assert.ok(stdout.includes("PRQs: PRQ-ALP-001"), "the vision statement names its product requirement")
  assert.ok(stdout.includes(".specify/vision/VIS-ALP-001.md"), "the vision statement names its file")
})

test("the show of a vision statement in json names the tier and the product requirements", async () => {
  const items = (await jsonOf(["show", "VIS-ALP-001", "--json"])).items as {
    kind: string
    id: string
    draftState: string
    prqs?: readonly string[]
  }[]
  assert.equal(items.length, 1)
  assert.equal(items[0]!.kind, "VIS")
  assert.equal(items[0]!.id, "VIS-ALP-001")
  assert.equal(items[0]!.draftState, "accepted")
  assert.deepEqual(items[0]!.prqs, ["PRQ-ALP-001"])
})

test("the chain of a product requirement that names a vision statement starts at it", async () => {
  const stdout = await textOf(["show", "PRQ-ALP-001", "--chain"])
  assert.ok(stdout.includes("--- Chain ---"), stdout)
  assert.ok(
    stdout.includes("VIS:   VIS-ALP-001 — Keep the core trustworthy"),
    `the chain of the product requirement names the vision statement:\n${stdout}`,
  )
  assert.ok(stdout.includes("PRQs:  PRQ-ALP-001 — Keep the core reliable"), stdout)
  assert.ok(stdout.includes("UCs:   UC-ALP-001 — Run the core safely"), stdout)
  assert.ok(stdout.includes("SRQ-ALP-001"), "the chain reaches the requirement below")
  assert.ok(stdout.includes("Vision: VIS-ALP-001"), "the product requirement names its vision statement")
})

test("the chain of a product requirement without a vision statement starts at the product requirement", async () => {
  const stdout = await textOf(["show", "PRQ-ALP-002", "--chain"])
  assert.ok(stdout.includes("--- Chain ---"), stdout)
  assert.equal(
    stdout.includes("VIS:"),
    false,
    `the chain of a product requirement without a vision statement holds no vision line:\n${stdout}`,
  )
  assert.ok(stdout.includes("PRQs:  PRQ-ALP-002 — Serve the team well"), stdout)
  assert.ok(stdout.includes("UCs:   UC-ALP-002 — Run the team flow"), stdout)
})

test("the chain of a use case below a vision statement names it", async () => {
  const stdout = await textOf(["show", "UC-ALP-001", "--chain"])
  assert.ok(
    stdout.includes("VIS:   VIS-ALP-001 — Keep the core trustworthy"),
    `the chain of the use case names the vision statement:\n${stdout}`,
  )
  assert.ok(stdout.includes("UCs:   UC-ALP-001 — Run the core safely"), stdout)
})

test("the chain of a requirement below a vision statement names it", async () => {
  const stdout = await textOf(["show", "SRQ-ALP-001", "--chain"])
  assert.ok(
    stdout.includes("VIS:   VIS-ALP-001 — Keep the core trustworthy"),
    `the chain of the requirement names the vision statement:\n${stdout}`,
  )
  assert.ok(stdout.includes("SRQs (1):"), "the chain reaches the requirement")
})

test("the chain of a vision statement reaches the whole way down", async () => {
  const stdout = await textOf(["show", "VIS-ALP-001", "--chain"])
  assert.ok(stdout.includes("VIS:   VIS-ALP-001 — Keep the core trustworthy"), stdout)
  assert.ok(stdout.includes("PRQs:  PRQ-ALP-001 — Keep the core reliable"), stdout)
  assert.ok(stdout.includes("UCs:   UC-ALP-001 — Run the core safely"), stdout)
  assert.ok(stdout.includes("SRQ-ALP-001"), "the chain of the vision statement reaches the requirement")
  assert.equal(
    stdout.includes("PRQ-ALP-002"),
    false,
    "the chain of a vision statement holds no product requirement that names another one",
  )
})

test("the tree of a product requirement that names a vision statement shows the same chain", async () => {
  const stdout = await textOf(["show", "PRQ-ALP-001", "--tree"])
  assert.ok(
    stdout.includes("VIS:   VIS-ALP-001 — Keep the core trustworthy"),
    `the tree of the product requirement names the vision statement:\n${stdout}`,
  )
})

test("the report of the workspace names the vision statements of every project", async () => {
  const stdout = await textOf(["report"])
  assert.ok(
    stdout.includes("vision: VIS-ALP-001 — Keep the core trustworthy [accepted]"),
    `the report names the vision statement:\n${stdout}`,
  )
  assert.ok(
    stdout.includes("vision: VIS-ALP-002 — Grow the team"),
    `the report names the vision statement without a state:\n${stdout}`,
  )
})

test("the report of the workspace in json holds the vision statements", async () => {
  const systems = (await jsonOf(["report", "--json"])).systems as {
    id: string
    visions: { id: string }[]
  }[]
  assert.deepEqual(
    systems[0]!.visions.map((v) => v.id).sort(),
    ["VIS-ALP-001", "VIS-ALP-002"],
    "the report holds the vision statements of the project",
  )
})
