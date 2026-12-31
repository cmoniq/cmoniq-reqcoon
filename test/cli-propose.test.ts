import test, { beforeEach } from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { useTestCache } from "./cache-env.js"
import { offlineStore } from "../src/records/offline-cache.js"
import { RECORDS_COLLECTION, collectUniqueAcross } from "../src/store/offline/outbox.js"
import { readSrqDir } from "../src/core/parser.js"
import { hashSrqDefinition } from "../src/core/hash.js"
import { localRecordsPath } from "../src/records/local-records.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import type { RecordsProposalRecord } from "../src/records/proposal-model.js"

/**
 * The command that proposes a change of a requirement.
 *
 * The agents and the command line propose; the developer decides (SRQ-REQ-049,
 * SRQ-REQ-072). The command names the target, the exact new text and the reason, and the
 * service of the records keeps the proposal. Without the service the proposal goes into
 * the local store of the workspace — the place of the records when no service is there.
 *
 * The workspace is invented and the cache is the one of the test: the store of the machine
 * is never touched.
 */

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js")

// Every test gets a cache of its own: the outbox of the machine is the outbox of the
// developer, and a test that wrote into it would leave a proposal behind.
beforeEach(() => {
  useTestCache()
})

/** What the command answered. */
interface CliResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

/** Run the command line of Reqcoon. */
function runCli(args: readonly string[]): Promise<CliResult> {
  return new Promise<CliResult>((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
    })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8")
    })
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8")
    })
    child.on("error", reject)
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }))
  })
}

/** A workspace with one project and one requirement. */
function setupWorkspace(): string {
  const workspace = mkdtempSync(join(tmpdir(), "reqcoon-propose-"))
  const project = join(workspace, "alpha-repo")
  mkdirSync(join(workspace, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(project, "docs/requirements/system-requirements"), { recursive: true })
  mkdirSync(join(project, "src"), { recursive: true })

  writeFileSync(join(project, "src/a.ts"), "export const a = 1\n")
  writeFileSync(
    join(project, "docs/requirements/system-requirements/core.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-ALP-001 | The core keeps its promise. | Test | UC-001 | verified |\n",
  )
  writeConfig(join(workspace, ".reqcoon/projects/alpha.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", mode: "internal", root: "../../alpha-repo" },
    paths: { base: "docs/requirements" },
    coverage: { tracked_impl: ["src"] },
  })
  writeConfig(join(workspace, ".reqcoon/workspace.json"), { workspace: { projects: ["alpha"] } })
  return workspace
}

/** The proposals that wait in the local outbox of the workspace. */
function queuedProposals(workspaceRoot: string) {
  const store = offlineStore({ workspaceRoot })
  return collectUniqueAcross(store.listOutboxes(), RECORDS_COLLECTION)
    .map(({ entry }) => entry)
    .filter((entry) => (entry.latest as { kind?: string } | undefined)?.kind === "proposal")
}

/** The proposals that the local store of the workspace holds. */
async function storedProposals(workspaceRoot: string): Promise<readonly RecordsProposalRecord[]> {
  const store = new SqliteRecordsStore(localRecordsPath(workspaceRoot))
  await store.init()
  const page = await store.list({ kind: "proposal", limit: 50 })
  store.close()
  return page.records as readonly RecordsProposalRecord[]
}

test("the command proposes a change and the proposal goes into the local store (WF-REQ-07)", async () => {
  const workspace = setupWorkspace()
  try {
    const answer = await runCli([
      "propose",
      "--root",
      workspace,
      "--target",
      "SRQ-ALP-001",
      "--text",
      "The core keeps every promise it makes.",
      "--reason",
      "The wording does not say what the code does.",
    ])
    assert.equal(answer.code, 0, answer.stderr)
    assert.match(answer.stdout, /stored/, "no service was there")

    // Without a service the local store of the workspace is the place of the records.
    const path = localRecordsPath(workspace)
    assert.equal(existsSync(path), true, "the local store of the workspace was not made")
    const proposals = await storedProposals(workspace)
    assert.equal(proposals.length, 1, "the proposal is in the local store")
    assert.equal(queuedProposals(workspace).length, 0, "the proposal waits for no service")
    const proposal = proposals[0]
    assert.ok(proposal)
    assert.equal(proposal.target, "SRQ-ALP-001")
    assert.equal(proposal.newText, "The core keeps every promise it makes.")
    assert.equal(proposal.reason, "The wording does not say what the code does.")

    // The facts of the proposal are the hash of the text it was made on: the text of the
    // requirement as it is in the workspace today.
    const rows = readSrqDir(
      [join(workspace, "alpha-repo/docs/requirements/system-requirements")],
      workspace,
    )
    const row = rows.find((entry) => entry.id === "SRQ-ALP-001")
    assert.ok(row)
    assert.equal(proposal.facts, hashSrqDefinition(row))
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a proposal without a reason is refused", async () => {
  const workspace = setupWorkspace()
  try {
    const answer = await runCli([
      "propose",
      "--root",
      workspace,
      "--target",
      "SRQ-ALP-001",
      "--text",
      "The core keeps every promise it makes.",
    ])
    assert.equal(answer.code, 2)
    assert.match(answer.stderr, /reason/)
    assert.equal(queuedProposals(workspace).length, 0, "nothing was proposed")
    assert.equal((await storedProposals(workspace)).length, 0, "nothing was proposed")
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a proposal about a requirement nobody knows is refused", async () => {
  const workspace = setupWorkspace()
  try {
    const answer = await runCli([
      "propose",
      "--root",
      workspace,
      "--target",
      "SRQ-ALP-999",
      "--text",
      "The core keeps every promise it makes.",
      "--reason",
      "The wording does not say what the code does.",
    ])
    assert.equal(answer.code, 2)
    assert.match(answer.stderr, /SRQ-ALP-999/)
    assert.equal(queuedProposals(workspace).length, 0, "nothing was proposed")
    assert.equal((await storedProposals(workspace)).length, 0, "nothing was proposed")
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})
