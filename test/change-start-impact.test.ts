import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  expectedRecordId,
  lookupChangeStart,
  RECORDS_SCHEMA_VERSION,
  reqcoonSearch,
  searchRequirements,
  sha256Text,
  type RattorneyOngoing,
  type RecordsSystemVersionRecord,
  type WorkspaceRecords,
} from "../src/index.js"
import { runCli } from "./cli-helpers.js"
import { useTestCache } from "./cache-env.js"
import { writeConfig } from "./write-config.js"
import { emptyRecords } from "./records-helper.js"

/**
 * Proves TST-REQ-022 / SRQ-REQ-022:
 * Reverse lookup for changed test/doc files and automatic change-start lookup (`lookupChangeStart`
 * and `reqcoon impact`) returning every affected requirement, its full chain, and all linked artefacts.
 */

test.beforeEach(() => {
  useTestCache()
})

function git(cwd: string, args: string[]): void {
  const res = spawnSync("git", ["-C", cwd, "-c", "core.hooksPath=/dev/null", ...args], {
    encoding: "utf8",
  })
  assert.equal(res.status, 0, `git ${args.join(" ")} failed: ${res.stderr}`)
}

function makeVersionRecord(
  system: string,
  commitHex: string,
  name: string,
  nodes: readonly { readonly id: string; readonly kind: string; readonly hash: string; readonly text?: string; readonly links?: readonly string[] }[],
): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    name,
    commits: [{ repository: system, commit: commitHex }],
    snapshot: { nodes },
  }
  return { ...base, id: expectedRecordId(base) }
}

function setupImpactWorkspace(): { readonly ws: string; readonly projDir: string } {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-impact-"))
  const projDir = join(ws, "repos", "alpha")
  mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "vision"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "intent"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "epics"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(projDir, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(projDir, "src"), { recursive: true })
  mkdirSync(join(projDir, "test"), { recursive: true })
  mkdirSync(join(projDir, "docs"), { recursive: true })
  mkdirSync(join(projDir, "config"), { recursive: true })

  writeFileSync(join(projDir, "src", "a.ts"), "export const a = 1\n")
  writeFileSync(join(projDir, "src", "b.ts"), "export const b = 2\n")
  writeFileSync(join(projDir, "test", "a.unit.test.ts"), "export const unitPass = true\n")
  writeFileSync(join(projDir, "test", "a.deploy.test.ts"), "export const deployPass = true\n")
  writeFileSync(join(projDir, "test", "b.unit.test.ts"), "export const bPass = true\n")
  writeFileSync(join(projDir, "docs", "guide.md"), "# Alpha Guide\n\nExplains alpha A.\n")
  writeFileSync(join(projDir, "docs", "other.md"), "# Other Guide\n")
  writeFileSync(join(projDir, "config", "rules.json"), '{"mode":"strict"}\n')

  writeFileSync(
    join(projDir, ".specify", "vision", "VIS-ALP-001.md"),
    "# VIS-ALP-001 — Keep alpha trustworthy\n\nVision statement.\n",
  )
  writeFileSync(
    join(projDir, ".specify", "intent", "PRQ-ALP-001.md"),
    "# PRQ-ALP-001 — Keep alpha verified end-to-end\n**Vision:** VIS-ALP-001\n\nPrimary intent.\n",
  )
  writeFileSync(
    join(projDir, ".specify", "intent", "PRQ-ALP-002.md"),
    "# PRQ-ALP-002 — Keep sibling module independent\n**Vision:** VIS-ALP-001\n\nSibling intent.\n",
  )
  writeFileSync(
    join(projDir, ".specify", "epics", "EPI-ALP-001.md"),
    "# EPI-ALP-001 — Alpha verification chain\n**Purpose:** Verify chain A.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(projDir, ".specify", "use-cases", "UC-ALP-001.md"),
    "# UC-ALP-001 — Verify module A\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n**Realised by:** `src/a.ts`\n",
  )
  writeFileSync(
    join(projDir, ".specify", "use-cases", "UC-ALP-002.md"),
    "# UC-ALP-002 — Verify sibling module B\n**Required by:** PRQ-ALP-002\n**Realised by:** `src/b.ts`\n",
  )
  writeFileSync(
    join(projDir, ".specify", "system-requirements", "core.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-ALP-001 | Alpha A shall enforce ref:config/rules.json. | Test — test/a.unit.test.ts | UC-ALP-001 | verified |\n" +
      "| SRQ-ALP-002 | Alpha B shall remain isolated. | Test — test/b.unit.test.ts | UC-ALP-002 | implemented |\n",
  )

  writeConfig(join(ws, ".reqcoon", "projects", "alpha.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal",
      root: "../../repos/alpha",
    },
    coverage: {
      tracked_impl: ["src"],
    },
    tests: {
      command: "npm test",
      cases: [
        { srq: "SRQ-ALP-001", command: "node --test dist/test/a.unit.test.js" },
        { srq: "SRQ-ALP-002", command: "node --test dist/test/b.unit.test.js" },
      ],
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.unit.test.ts", "test/a.deploy.test.ts"],
        docs: ["docs/guide.md"],
      },
      {
        srq: "SRQ-ALP-002",
        impl: ["src/b.ts"],
        tests: ["test/b.unit.test.ts"],
        docs: ["docs/other.md"],
      },
    ],
  })

  git(ws, ["init", "-q"])
  git(ws, ["config", "user.email", "test@localhost"])
  git(ws, ["config", "user.name", "Test"])
  git(ws, ["add", "."])
  git(ws, ["commit", "-q", "-m", "initial"])

  return { ws, projDir }
}

test("SRQ-REQ-022: reverse lookup resolves changed test and documentation files, and change-start lookup automatically resolves Git changes and active rattorney work with full chains and artefacts (WF-REQ-05)", async () => {
  const fx = setupImpactWorkspace()
  try {
    // 1. Reverse lookup for changed test files (unit + deployment) and documentation pages (project-relative and workspace-relative).
    const byUnitTest = searchRequirements(fx.ws, { path: "test/a.unit.test.ts" })
    assert.ok(byUnitTest.matches.some((m) => m.id === "SRQ-ALP-001"))
    assert.ok(byUnitTest.matches.some((m) => m.id === "UC-ALP-001"))
    assert.ok(byUnitTest.matches.some((m) => m.id === "PRQ-ALP-001"))

    const byDeployTestWsRel = searchRequirements(fx.ws, { path: "repos/alpha/test/a.deploy.test.ts" })
    assert.ok(byDeployTestWsRel.matches.some((m) => m.id === "SRQ-ALP-001"))

    const byDoc = searchRequirements(fx.ws, { path: "docs/guide.md" })
    assert.ok(byDoc.matches.some((m) => m.id === "SRQ-ALP-001"))
    assert.ok(byDoc.matches.some((m) => m.id === "UC-ALP-001"))
    assert.ok(byDoc.matches.some((m) => m.id === "PRQ-ALP-001"))
    assert.ok(!byDoc.matches.some((m) => m.id === "SRQ-ALP-002"))

    // MCP reqcoonSearch reverse lookup on test and document files in snapshot (including repo-prefixed paths).
    const snapVersion = makeVersionRecord("alpha", "c".repeat(40), "1.0.0", [
      {
        id: "SRQ-ALP-001",
        kind: "requirement",
        hash: sha256Text("SRQ-ALP-001"),
        text: "Alpha A shall enforce rules.",
        links: ["test/a.unit.test.ts", "docs/guide.md"],
      },
      { id: "test/a.unit.test.ts", kind: "test", hash: sha256Text("t") },
      { id: "docs/guide.md", kind: "document", hash: sha256Text("d") },
    ])
    const snapRecords: WorkspaceRecords = { ...emptyRecords(), systemVersions: [snapVersion] }
    const mcpByTest = reqcoonSearch(
      { workspaceRoot: fx.ws, records: snapRecords, allowProjects: ["alpha"] },
      { project: "alpha", path: "repos/alpha/test/a.unit.test.ts", kind: "test" },
    )
    assert.deepEqual(mcpByTest.results.map((r) => r.id), ["SRQ-ALP-001"])
    const mcpByDoc = reqcoonSearch(
      { workspaceRoot: fx.ws, records: snapRecords, allowProjects: ["alpha"] },
      { project: "alpha", path: "docs/guide.md", kind: "document" },
    )
    assert.deepEqual(mcpByDoc.results.map((r) => r.id), ["SRQ-ALP-001"])

    // 2. Automatic change-start detection from Git working tree: edit ONLY a test file and a doc page!
    writeFileSync(join(fx.projDir, "test", "a.deploy.test.ts"), "export const deployPass = false\n")
    writeFileSync(join(fx.projDir, "docs", "guide.md"), "# Alpha Guide\n\nUpdated guide.\n")

    const impact = lookupChangeStart(fx.ws)
    assert.ok(impact.sources.gitPaths.includes("repos/alpha/test/a.deploy.test.ts"))
    assert.ok(impact.sources.gitPaths.includes("repos/alpha/docs/guide.md"))

    const affectedIds = impact.affected.map((a) => a.id)
    assert.ok(affectedIds.includes("SRQ-ALP-001"), `expected SRQ-ALP-001 in ${JSON.stringify(affectedIds)}`)
    assert.ok(affectedIds.includes("UC-ALP-001"))
    assert.ok(affectedIds.includes("EPI-ALP-001"))
    assert.ok(affectedIds.includes("PRQ-ALP-001"))
    assert.ok(affectedIds.includes("VIS-ALP-001"))
    // Sibling SRQ-ALP-002 is untouched and must NOT be pulled in by SRQ-ALP-001's file changes.
    assert.ok(!affectedIds.includes("SRQ-ALP-002"))

    const srqEntry = impact.affected.find((a) => a.id === "SRQ-ALP-001")!
    assert.deepEqual(srqEntry.chain.visions.map((v) => v.id), ["VIS-ALP-001"])
    assert.deepEqual(srqEntry.chain.prqs.map((p) => p.id), ["PRQ-ALP-001"])
    assert.deepEqual(srqEntry.chain.epics.map((e) => e.id), ["EPI-ALP-001"])
    assert.deepEqual(srqEntry.chain.ucs.map((u) => u.id), ["UC-ALP-001"])
    assert.deepEqual(srqEntry.artefacts.impl.map((f) => f.path), ["src/a.ts"])
    assert.deepEqual(srqEntry.artefacts.tests.map((f) => f.path), ["test/a.deploy.test.ts", "test/a.unit.test.ts"])
    assert.deepEqual(srqEntry.artefacts.docs.map((f) => f.path), ["docs/guide.md"])
    assert.deepEqual(srqEntry.artefacts.references.map((f) => f.path), ["config/rules.json"])
    assert.equal(srqEntry.testsInfo?.projectCommand, "npm test")

    // 3. Automatic change-start lookup with active rattorney ongoing work (session paths + cited requirement IDs).
    const ongoing: RattorneyOngoing = {
      available: true,
      records: [
        {
          id: "msg-1",
          session: "sess-1",
          receivedAt: "2026-12-01T12:00:00.000Z",
          paths: ["repos/alpha/docs/other.md"],
          requests: [
            {
              id: "req-1",
              title: "Update sibling module B",
              phase: "working",
              requirements: [{ project: "alpha", prqs: [], ucs: [], srqs: ["SRQ-ALP-002"] }],
            },
          ],
        },
      ],
    }
    const impactWithRattorney = lookupChangeStart(fx.ws, { includeGit: false, rattorneyOngoing: ongoing })
    assert.ok(impactWithRattorney.sources.rattorneyIds.includes("SRQ-ALP-002"))
    assert.ok(impactWithRattorney.affected.some((a) => a.id === "SRQ-ALP-002"))
    assert.ok(impactWithRattorney.affected.some((a) => a.id === "UC-ALP-002"))
    assert.ok(impactWithRattorney.affected.some((a) => a.id === "PRQ-ALP-002"))

    // 4. CLI `reqcoon impact --root <ws>` text & JSON outputs.
    const cliText = await runCli(["impact", "--root", fx.ws])
    assert.equal(cliText.code, 0, cliText.stderr)
    assert.match(cliText.stdout, /SRQ-ALP-001/)
    assert.match(cliText.stdout, /Chain: VIS=VIS-ALP-001 -> PRQ=PRQ-ALP-001 -> EPI=EPI-ALP-001 -> UC=UC-ALP-001/)
    assert.match(cliText.stdout, /TESTS: test\/a\.deploy\.test\.ts, test\/a\.unit\.test\.ts/)
    assert.match(cliText.stdout, /DOCS: docs\/guide\.md/)

    const cliJson = await runCli(["impact", "--root", fx.ws, "--json"])
    assert.equal(cliJson.code, 0, cliJson.stderr)
    const impactJson = JSON.parse(cliJson.stdout) as { affected: Array<{ id: string }> }
    assert.ok(impactJson.affected.some((a) => a.id === "SRQ-ALP-001"))
  } finally {
    rmSync(fx.ws, { recursive: true, force: true })
  }
})
