import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  handleMcpMessage,
  searchRequirements,
  showRequirements,
  writeTestResultFile,
} from "../src/index.js"

/**
 * Proves TST-REQ-022, TST-REQ-048 — the system requirements whose proof this suite carries.
 */
const __dirname = dirname(fileURLToPath(import.meta.url))
const CLI_PATH = join(__dirname, "..", "src", "cli.js")

function runCli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolvePromise) => {
    execFile(process.execPath, [CLI_PATH, ...args], (err, stdout, stderr) => {
      const code = err && typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : 0
      resolvePromise({ code, stdout, stderr })
    })
  })
}

function setupWorkspace(): string {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-query-"))
  const proj = join(ws, "repos", "rattorney")
  mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(proj, ".specify", "epics"), { recursive: true })
  mkdirSync(join(proj, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(proj, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(proj, "src"), { recursive: true })
  mkdirSync(join(proj, "test"), { recursive: true })

  writeFileSync(join(proj, "src", "engine.ts"), "export const engine = true\n")
  writeFileSync(join(proj, "test", "engine.test.ts"), "console.log('pass')\n")

  writeFileSync(join(proj, ".specify", "intent.md"), "# PRQ-RAT-001 — Bind every edit to a contract\n\nIntent body.\n")
  writeFileSync(
    join(proj, ".specify", "epics", "EPI-RAT-001.md"),
    "# EPI-RAT-001 — Contract lifecycle\n**Purpose:** Keep writes accountable.\n**Required by:** PRQ-RAT-001\n",
  )
  writeFileSync(
    join(proj, ".specify", "use-cases", "UC-RAT-001.md"),
    "# UC-RAT-001 — Gate writes until reading completes\n**Required by:** PRQ-RAT-001\n**Epic:** EPI-RAT-001\n**Realised by:** `src/engine.ts`\n",
  )
  writeFileSync(
    join(proj, ".specify", "system-requirements", "core.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-RAT-001 | The engine shall block writes before reading completes. | Test — test/engine.test.ts | UC-RAT-001 | implemented |\n" +
      "| SRQ-RAT-002 | The engine shall record validation evidence before close. | Test — test/engine.test.ts | UC-RAT-001 | open |\n",
  )

  writeConfig(join(ws, ".reqcoon", "projects", "rattorney.json"), {
    system: {
      id: "rattorney",
      name: "rattorney",
      prefix: "RAT",
      mode: "internal",
      root: "../../repos/rattorney"
    },
    coverage: {
      tracked_impl: ["src"]
    },
    tests: {
      command: "npm test",
      cases: [
        {
          srq: "SRQ-RAT-001",
          command: "node --test dist/test/engine.test.js"
        }
      ]
    },
    links: [
      {
        srq: "SRQ-RAT-001",
        impl: ["src/engine.ts"],
        tests: ["test/engine.test.ts"],
        docs: [".specify/system-requirements/core.md"]
      }
    ]
  })

  writeTestResultFile(join(ws, ".reqcoon", "test-results", "rattorney.json"), {
    schemaVersion: 1,
    system: "rattorney",
    generatedAt: "2026-11-27T21:00:00.000Z",
    command: "npm test",
    status: "passed",
    exitCode: 0,
    durationMs: 120,
    output: "ok",
    cases: [{ srq: "SRQ-RAT-001", status: "passed", exitCode: 0 }],
  })

  return ws
}

test("searchRequirements supports keyword query, kind filter, and reverse file-path lookup (WF-REQ-05)", () => {
  const ws = setupWorkspace()
  try {
    const byKeyword = searchRequirements(ws, { project: "rattorney", query: "block writes" })
    assert.equal(byKeyword.matches.length, 1)
    assert.equal(byKeyword.matches[0]!.id, "SRQ-RAT-001")

    const byPath = searchRequirements(ws, { project: "rattorney", path: "src/engine.ts" })
    const ids = byPath.matches.map((m) => m.id)
    assert.ok(ids.includes("SRQ-RAT-001"))
    assert.ok(ids.includes("UC-RAT-001"))
    assert.ok(ids.includes("PRQ-RAT-001"))

    const srqOnly = searchRequirements(ws, { project: "rattorney", path: "src/engine.ts", kind: "SRQ" })
    assert.deepEqual(srqOnly.matches.map((m) => m.id), ["SRQ-RAT-001"])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("searchRequirements matches every term of the query within one node and ignores the case", () => {
  const ws = setupWorkspace()
  try {
    // Both terms sit in one requirement: that node is found.
    const together = searchRequirements(ws, { project: "rattorney", query: "block writes" })
    assert.deepEqual(together.matches.map((m) => m.id), ["SRQ-RAT-001"])

    // One term in each of two requirements: no node carries both, so nothing is found.
    const spread = searchRequirements(ws, { project: "rattorney", query: "block evidence" })
    assert.equal(spread.matches.length, 0)

    // A single term finds its node, and the match ignores the case.
    const single = searchRequirements(ws, { project: "rattorney", query: "BLOCK" })
    assert.ok(single.matches.map((m) => m.id).includes("SRQ-RAT-001"))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("showRequirements returns verbatim details, full --chain/--tree, and --tests info", () => {
  const ws = setupWorkspace()
  try {
    const res = showRequirements(ws, {
      ids: ["SRQ-RAT-001", "SRQ-MISSING-999"],
      project: "rattorney",
      chain: true,
      tests: true,
    })
    assert.equal(res.items.length, 1)
    assert.deepEqual(res.notFound, ["SRQ-MISSING-999"])

    const item = res.items[0]!
    assert.equal(item.id, "SRQ-RAT-001")
    assert.match(item.requirement ?? "", /block writes/)
    assert.ok(item.chain)
    assert.deepEqual(item.chain.prqs.map((p) => p.id), ["PRQ-RAT-001"])
    assert.deepEqual(item.chain.epics.map((e) => e.id), ["EPI-RAT-001"])
    assert.deepEqual(item.chain.ucs.map((u) => u.id), ["UC-RAT-001"])
    assert.deepEqual(item.chain.srqs.map((s) => s.id), ["SRQ-RAT-001", "SRQ-RAT-002"])

    assert.ok(item.testsInfo)
    assert.equal(item.testsInfo.projectCommand, "npm test")
    assert.deepEqual(item.testsInfo.caseCommands, [
      { srq: "SRQ-RAT-001", command: "node --test dist/test/engine.test.js" },
    ])
    assert.deepEqual(item.testsInfo.linkedTestFiles, [{ path: "test/engine.test.ts", exists: true }])
    assert.equal(item.testsInfo.lastRun?.status, "passed")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("CLI reqcoon search and show (--tree, --tests, --json) and MCP tools work end-to-end", async () => {
  const ws = setupWorkspace()
  try {
    const searchRun = await runCli(["search", "--root", ws, "--project", "rattorney", "--json", "validation", "evidence"])
    assert.equal(searchRun.code, 0, searchRun.stderr)
    const searchJson = JSON.parse(searchRun.stdout) as { matches: Array<{ id: string }> }
    assert.deepEqual(searchJson.matches.map((m) => m.id), ["SRQ-RAT-002"])

    const showRun = await runCli(["show", "SRQ-RAT-001", "--root", ws, "--project", "rattorney", "--tree", "--tests", "--json"])
    assert.equal(showRun.code, 0, showRun.stderr)
    const showJson = JSON.parse(showRun.stdout) as {
      items: Array<{ id: string; chain?: { ucs: Array<{ id: string }> }; testsInfo?: { projectCommand?: string } }>
    }
    assert.equal(showJson.items[0]!.id, "SRQ-RAT-001")
    assert.deepEqual(showJson.items[0]!.chain?.ucs.map((u) => u.id), ["UC-RAT-001"])
    assert.equal(showJson.items[0]!.testsInfo?.projectCommand, "npm test")

    // MCP reqcoon_search & reqcoon_show answer from the records of the service now.
    // The checkout of the workspace is not a source any more: the requirement is in the
    // checkout, and the answers of the bridge do not know it.
    const mcpSearch = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "reqcoon_search", arguments: { project: "rattorney", path: "src/engine.ts", kind: "implementation" } },
      },
      { workspaceRoot: ws, allowProjects: ["rattorney"] },
    )
    const mcpSearchPayload = JSON.parse(
      (mcpSearch?.result as { content: Array<{ text: string }> }).content[0]!.text,
    ) as { results: Array<{ id: string }> }
    assert.deepEqual(mcpSearchPayload.results, [])

    const mcpShow = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: { name: "reqcoon_show", arguments: { project: "rattorney", ids: ["UC-RAT-001"] } },
      },
      { workspaceRoot: ws, allowProjects: ["rattorney"] },
    )
    const mcpShowPayload = JSON.parse(
      (mcpShow?.result as { content: Array<{ text: string }> }).content[0]!.text,
    ) as {
      requirements: Array<{ id: string }>
      states: Array<{ project: string; state: { available: boolean; reason?: string } }>
    }
    assert.deepEqual(mcpShowPayload.requirements, [])
    assert.equal(mcpShowPayload.states[0]!.project, "rattorney")
    assert.equal(mcpShowPayload.states[0]!.state.available, false)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

function withOntology(ws: string) {
  writeFileSync(join(ws, ".reqcoon", "ontology.json"), JSON.stringify({
    version: 1,
    concepts: [{
      id: "reading-gate", label: "Request gate", definition: "Check for a reading.",
      aliases: ["before editing", "engine"], srqs: ["SRQ-RAT-001"],
    }],
    dependsOn: [{ consumer: "SRQ-RAT-001", provider: "SRQ-RAT-002" }],
  }))
}

test("SRQ-REQ-082 search ranks direct concept matches once and respects existing filters", async t => {
  const ws = setupWorkspace()
  t.after(() => rmSync(ws, { recursive: true, force: true }))
  withOntology(ws)
  for (const query of ["reading-gate", "Request gate", " BEFORE   Editing "]) {
    const found = searchRequirements(ws, { query })
    assert.deepEqual(found.matches.map(m => m.id), ["SRQ-RAT-001"])
    assert.deepEqual(found.matches[0]?.matchedOn, ["concept"])
  }
  const query = "before editing"
  for (const options of [{ project: "other" }, { allowProjects: new Set(["other"]) },
    { kind: "UC" as const }, { path: "unrelated.ts" }, { query: query + " unrelated" }]) {
    assert.equal(searchRequirements(ws, { query, ...options }).totalMatches, 0)
  }
  const viaPath = searchRequirements(ws, { query, path: "src/engine.ts" })
  assert.equal(viaPath.matches[0]?.id, "SRQ-RAT-001")
  const both = searchRequirements(ws, { query: "engine", kind: "SRQ", limit: 1 })
  assert.equal(both.totalMatches, 2)
  assert.equal(both.returned, 1)
  assert.ok(both.matches[0]?.matchedOn.includes("concept"))
  const cli = await runCli(["search", "--root", ws, query, "--json"])
  assert.equal(cli.code, 0, cli.stderr)
  assert.deepEqual(JSON.parse(cli.stdout).matches[0].matchedOn, ["concept"])
})

test("optional ontology errors leave ordinary search usable with a diagnostic", t => {
  const ws = setupWorkspace()
  t.after(() => rmSync(ws, { recursive: true, force: true }))
  writeFileSync(join(ws, ".reqcoon", "ontology.json"), "{")
  const found = searchRequirements(ws, { query: "block writes" })
  assert.equal(found.matches[0]?.id, "SRQ-RAT-001")
  assert.match(found.ontologyWarning ?? "", /ontology --check/)
})
