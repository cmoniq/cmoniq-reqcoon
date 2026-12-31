import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readRequirementTextHashes, searchRequirements, showRequirements } from "../src/index.js"
import { handleMcpMessage } from "../src/bridge/mcp-server.js"
import { reqcoonSearch, reqcoonShow } from "../src/bridge/readonly-bridge.js"
import {
  hashRequirementText,
  joinSnapshotRequirementText,
  wordingOfPage,
  wordingOfSnapshotText,
} from "../src/core/requirement-text.js"
import { emptyWorkspace, recordsOf, runCli } from "./bridge-fixture.js"
import { writeConfig } from "./write-config.js"

/**
 * The text hash of a requirement: its id and its wording alone.
 *
 * The hash tells a reader that kept a requirement id whether the requirement still asks
 * for the same thing. It must move with the wording and must not move with the record of
 * the work: a new test note, a new state, a new date of the last check.
 *
 * Proves TST-REQ-088 — the system requirements whose proof this suite carries.
 */

const SRQ_ID = "SRQ-TXT-001"
const UC_ID = "UC-TXT-001"
const SRQ_WORDING = "The engine shall block writes before reading completes."
const UC_BODY = "## The story\n\nA developer wants the writes gated.\n\n> A quote of the body stays part of the page.\n"

interface RowCells {
  readonly requirement: string
  readonly verification: string
  readonly state: string
}

interface UcPage {
  readonly verified: string
  readonly status: string
  readonly body: string
}

function srqTable(row: RowCells): string {
  return (
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
    `| ${SRQ_ID} | ${row.requirement} | ${row.verification} | ${UC_ID} | ${row.state} |\n`
  )
}

function ucPage(page: UcPage): string {
  return (
    `---\ntitle: "${UC_ID} — Gate writes"\ndraft_state: ai-generated\nverified: ${page.verified}\n---\n\n` +
    `# ${UC_ID} — Gate writes\n\n` +
    `> **Status:** ${page.status}\n>\n> **Realised by:** \`src/engine.ts\`\n\n` +
    page.body
  )
}

/** A workspace of one project, with one use case page and one requirement row. */
function writeWorkspace(ws: string, row: RowCells, page: UcPage): void {
  const proj = join(ws, "repos", "txt")
  mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(proj, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(proj, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(proj, "src"), { recursive: true })
  writeFileSync(join(proj, "src", "engine.ts"), "export const engine = true\n")
  writeFileSync(join(proj, ".specify", "use-cases", `${UC_ID}.md`), ucPage(page))
  writeFileSync(join(proj, ".specify", "system-requirements", "core.md"), srqTable(row))
  writeConfig(join(ws, ".reqcoon", "projects", "txt.json"), {
    system: { id: "txt", name: "txt", prefix: "TXT", mode: "internal", root: "../../repos/txt" },
    links: [{ srq: SRQ_ID, impl: ["src/engine.ts"] }],
  })
}

const FIRST_ROW: RowCells = { requirement: SRQ_WORDING, verification: "Test — still to be written.", state: "open" }
const FIRST_PAGE: UcPage = { verified: "2026-12-01", status: "Not built.", body: UC_BODY }

/** The text hashes that the search of the checkout answers, by id. */
function searchedHashes(ws: string): Map<string, string | undefined> {
  const result = searchRequirements(ws, { project: "txt" })
  return new Map(result.matches.map((match) => [match.id, match.textHash]))
}

function withWorkspace(run: (ws: string) => void | Promise<void>): () => Promise<void> {
  return async () => {
    const ws = mkdtempSync(join(tmpdir(), "reqcoon-text-hash-"))
    try {
      await run(ws)
    } finally {
      rmSync(ws, { recursive: true, force: true })
    }
  }
}

test("the text hash is the id and the wording, whatever the line endings and the outer white space (WF-REQ-05)", () => {
  const hash = hashRequirementText(SRQ_ID, SRQ_WORDING)
  assert.equal(hashRequirementText(SRQ_ID, `  ${SRQ_WORDING}\r\n`), hash)
  assert.notEqual(hashRequirementText(SRQ_ID, `${SRQ_WORDING} Also on Sundays.`), hash)
  assert.notEqual(hashRequirementText("SRQ-TXT-002", SRQ_WORDING), hash, "the id belongs to the hash")
})

test("the wording of a page leaves out the front matter and the field block, and keeps every quote of the body", () => {
  const wording = wordingOfPage(ucPage(FIRST_PAGE))
  assert.doesNotMatch(wording, /verified:|draft_state:/)
  assert.doesNotMatch(wording, /\*\*Status:\*\*|\*\*Realised by:\*\*/)
  assert.match(wording, /# UC-TXT-001 — Gate writes/)
  assert.match(wording, /> A quote of the body stays part of the page\./)
})

test("the wording of a snapshot node is its Requirement cell, so the service and the checkout hash alike", () => {
  const nodeText = joinSnapshotRequirementText(SRQ_WORDING, "Test — still to be written.")
  assert.equal(wordingOfSnapshotText(nodeText), SRQ_WORDING)
  assert.equal(wordingOfSnapshotText(SRQ_WORDING), SRQ_WORDING, "a node without a verification is its wording")
})

test(
  "a changed verification, state or check date leaves the text hash; a changed wording moves it",
  withWorkspace((ws) => {
    writeWorkspace(ws, FIRST_ROW, FIRST_PAGE)
    const before = searchedHashes(ws)
    assert.equal(before.get(SRQ_ID), hashRequirementText(SRQ_ID, SRQ_WORDING))
    assert.equal(before.get(UC_ID), hashRequirementText(UC_ID, wordingOfPage(ucPage(FIRST_PAGE))))

    // The record of the work changes: a test note, a state, a date of the last check, a status line.
    writeWorkspace(
      ws,
      { requirement: SRQ_WORDING, verification: "Test — TST-TXT-001: `test/engine.test.ts`.", state: "implemented" },
      { verified: "2026-12-20", status: "Built and verified.", body: UC_BODY },
    )
    const recorded = searchedHashes(ws)
    assert.equal(recorded.get(SRQ_ID), before.get(SRQ_ID))
    assert.equal(recorded.get(UC_ID), before.get(UC_ID))

    // The obligation changes.
    writeWorkspace(
      ws,
      { ...FIRST_ROW, requirement: `${SRQ_WORDING} It shall name the way out.` },
      { ...FIRST_PAGE, body: `${UC_BODY}\nThe developer also wants the way out.\n` },
    )
    const reworded = searchedHashes(ws)
    assert.notEqual(reworded.get(SRQ_ID), before.get(SRQ_ID))
    assert.notEqual(reworded.get(UC_ID), before.get(UC_ID))
  }),
)

test(
  "a show of a list of ids answers the text hash of each one and names the ids it does not hold",
  withWorkspace((ws) => {
    writeWorkspace(ws, FIRST_ROW, FIRST_PAGE)
    const shown = showRequirements(ws, { ids: [SRQ_ID, UC_ID, "SRQ-TXT-404"] })
    const hashes = new Map(shown.items.map((item) => [item.id, item.textHash]))
    assert.equal(hashes.get(SRQ_ID), hashRequirementText(SRQ_ID, SRQ_WORDING))
    assert.equal(hashes.get(UC_ID), searchedHashes(ws).get(UC_ID))
    assert.deepEqual(shown.notFound, ["SRQ-TXT-404"])
  }),
)

test(
  "the command line shows the text hash in the search, the show and their JSON",
  withWorkspace(async (ws) => {
    writeWorkspace(ws, FIRST_ROW, FIRST_PAGE)
    const hash = hashRequirementText(SRQ_ID, SRQ_WORDING)

    const searchText = await runCli(["search", "--root", ws, "--project", "txt", "block"])
    assert.equal(searchText.code, 0, searchText.stderr)
    assert.match(searchText.stdout, new RegExp(`${SRQ_ID} \\(.*\\).* text=${hash}`))

    const searchJson = await runCli(["search", "--root", ws, "--project", "txt", "--json", "block"])
    assert.equal(JSON.parse(searchJson.stdout).matches[0].textHash, hash)

    const showText = await runCli(["show", "--root", ws, SRQ_ID])
    assert.equal(showText.code, 0, showText.stderr)
    assert.match(showText.stdout, new RegExp(`Text hash: ${hash}`))

    const showJson = await runCli(["show", "--root", ws, "--json", SRQ_ID, "SRQ-TXT-404"])
    const parsed = JSON.parse(showJson.stdout)
    assert.equal(parsed.items[0].textHash, hash)
    assert.deepEqual(parsed.notFound, ["SRQ-TXT-404"])
  }),
)

test("the read-only bridge answers the text hash in the search and the show, and names unknown ids", () => {
  const ws = emptyWorkspace()
  try {
    const options = { workspaceRoot: ws, records: recordsOf(), allowProjects: ["maple"] }
    const wording = "The bridge reads the records of the service."
    const hash = hashRequirementText("SRQ-PA-001", wording)

    const found = reqcoonSearch(options, { project: "maple", query: "reads the records" })
    assert.equal(found.results[0]!.textHash, hash)

    const shown = reqcoonShow(options, { ids: ["SRQ-PA-001", "SRQ-PA-404"] })
    assert.equal(shown.requirements[0]!.textHash, hash)
    assert.deepEqual(shown.notFound, ["SRQ-PA-404"])

    // The same answer over the protocol of the MCP server, the way an agent receives it.
    const response = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "reqcoon_show", arguments: { ids: ["SRQ-PA-001", "SRQ-PA-404"] } },
      },
      options,
    )
    const content = (response?.result as { content: Array<{ text: string }> }).content[0]!.text
    const answer = JSON.parse(content) as { requirements: Array<{ textHash: string }>; notFound: string[] }
    assert.equal(answer.requirements[0]!.textHash, hash)
    assert.deepEqual(answer.notFound, ["SRQ-PA-404"])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test(
  "readRequirementTextHashes and `reqcoon show --hashes-only` match showRequirements exactly across SRQ, UC, and PRQ",
  withWorkspace(async (ws) => {
    writeWorkspace(ws, FIRST_ROW, FIRST_PAGE)
    const prqId = "PRQ-TXT-001"
    const prqPath = join(ws, "repos", "txt", ".specify", "intent", `${prqId}.md`)
    mkdirSync(join(ws, "repos", "txt", ".specify", "intent"), { recursive: true })
    writeFileSync(prqPath, `# ${prqId} — Protect writes\n\nAll writes must be gated.\n`)

    // Add a second unrelated project to verify prefix narrowing keeps exact parity.
    const otherProj = join(ws, "repos", "oth")
    mkdirSync(join(otherProj, ".specify", "system-requirements"), { recursive: true })
    writeFileSync(
      join(otherProj, ".specify", "system-requirements", "core.md"),
      "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-OTH-001 | Other rule. | Test | UC-OTH-001 | open |\n",
    )
    writeConfig(join(ws, ".reqcoon", "projects", "oth.json"), {
      system: { id: "oth", name: "oth", prefix: "OTH", mode: "internal", root: "../../repos/oth" },
      links: [],
    })

    const ids = [SRQ_ID, UC_ID, prqId, "SRQ-TXT-404"]
    const full = showRequirements(ws, { ids })
    const fast = readRequirementTextHashes(ws, ids)
    assert.deepEqual(fast.notFound, full.notFound)
    assert.deepEqual(
      fast.items.map((item) => ({ id: item.id, project: item.project, kind: item.kind, textHash: item.textHash })),
      full.items.map((item) => ({ id: item.id, project: item.project, kind: item.kind, textHash: item.textHash })),
    )
    assert.equal(fast.items.find((item) => item.id === prqId)?.sourcePath, prqPath)

    const cliJson = await runCli(["show", "--root", ws, "--hashes-only", "--json", ...ids])
    assert.equal(cliJson.code, 0, cliJson.stderr)
    const parsed = JSON.parse(cliJson.stdout) as { items: Array<{ id: string; textHash: string; sourcePath: string }>; notFound: string[] }
    assert.deepEqual(parsed.notFound, ["SRQ-TXT-404"])
    assert.equal(parsed.items.length, 3)
    assert.equal(parsed.items.find((item) => item.id === SRQ_ID)?.textHash, hashRequirementText(SRQ_ID, SRQ_WORDING))

    const cliText = await runCli(["show", "--root", ws, "--hashes-only", SRQ_ID, "SRQ-TXT-404"])
    assert.equal(cliText.code, 0, cliText.stderr)
    assert.match(cliText.stdout, new RegExp(`${SRQ_ID} ${hashRequirementText(SRQ_ID, SRQ_WORDING)} \\(txt\\)`))
    assert.match(cliText.stdout, /Not found: SRQ-TXT-404/)
  }),
)
