import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { evaluateWorkspace } from "../src/core/report.js"
import { indexSystem } from "../src/guidance/chain-index.js"
import { renderRequirementIdentification } from "../src/guidance/requirement-identification-policy.js"

/**
 * Runtime contract tests between reqcoon's own chain/requirement guidance and sibling rattorney.
 */

function resolveSiblingDist(packageName: string, relative: string): string | undefined {
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "..",
    packageName,
    relative,
  )
  return existsSync(path) ? path : undefined
}

const SIBLING_DIST = {
  requirementSearch: resolveSiblingDist("rattorney", "dist/src/core/requirement-search.js"),
} as const

test("reqcoon chain-index consumes prqs, unattachedUcs, srqs, and reverseImpl from a live reqcoon report", (t) => {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-users-chain-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))

  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(root, ".specify", "intent"), { recursive: true })
  mkdirSync(join(root, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(root, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(root, "src"), { recursive: true })

  writeFileSync(join(root, "src", "app.ts"), "export const app = 1\n", "utf8")
  writeFileSync(join(root, "src", "orphan.ts"), "export const orphan = 1\n", "utf8")
  writeFileSync(
    join(root, ".specify", "intent", "prq-demo.md"),
    "# PRQ-DMO-001 — Demo outcome\n\nDemo product requirement.\n",
    "utf8",
  )
  writeFileSync(
    join(root, ".specify", "use-cases", "uc.md"),
    "# UC-DMO-001 — Standalone flow\n\nA standalone use case.\n",
    "utf8",
  )
  writeFileSync(
    join(root, ".specify", "system-requirements", "srq.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DMO-001 | Demo capability. | Test | UC-DMO-001 | implemented |\n",
    "utf8",
  )
  writeFileSync(
    join(root, ".reqcoon", "projects", "demo.json"),
    JSON.stringify({
      system: { id: "demo", name: "Demo", prefix: "DMO", root: "../.." },
      coverage: { tracked_impl: ["src"] },
      links: [{ srq: "SRQ-DMO-001", impl: ["src/app.ts"] }],
    }),
    "utf8",
  )

  const report = evaluateWorkspace(root)
  const demoSystem = report.systems.find((s) => s.id === "demo")
  assert.ok(demoSystem, "reqcoon report must include the demo system")
  assert.ok((demoSystem.prqs?.length ?? 0) >= 1, "reqcoon report must populate prqs")
  assert.ok((demoSystem.unattachedUcs?.length ?? 0) >= 1, "reqcoon report must populate unattachedUcs")
  assert.ok((demoSystem.srqs?.length ?? 0) >= 1, "reqcoon report must populate srqs")
  assert.ok((demoSystem.reverseImpl?.length ?? 0) >= 1, "reqcoon report must populate reverseImpl")

  const index = indexSystem(demoSystem)
  assert.equal(index.prqs.has("PRQ-DMO-001"), true, "chain-index must index PRQ-DMO-001 from report.prqs")
  assert.equal(index.ucs.has("UC-DMO-001"), true, "chain-index must index UC-DMO-001 from report.unattachedUcs")
  assert.equal(
    index.byFile.get("src/app.ts")?.some((c) => c.srq.id === "SRQ-DMO-001"),
    true,
    "chain-index must map src/app.ts to SRQ-DMO-001 from report.srqs",
  )
  assert.equal(
    index.orphanFiles.has("src/orphan.ts"),
    true,
    "chain-index must index src/orphan.ts as orphan from report.reverseImpl",
  )
})

test(
  "rattorney detects live reqcoon search/show commands and reqcoon prompts agents with them",
  {
    skip:
      SIBLING_DIST.requirementSearch === undefined
        ? "built sibling package rattorney is not present in this checkout"
        : false,
  },
  async () => {
    const { detectRequirementSearch, readRequirementLookup } = (await import(
      pathToFileURL(SIBLING_DIST.requirementSearch!).href
    )) as {
      detectRequirementSearch: (tool: string, input: Record<string, unknown> | undefined) => boolean
      readRequirementLookup: (
        tool: string,
        input: Record<string, unknown> | undefined,
      ) => { query: string; shownIds?: readonly string[] } | undefined
    }
    assert.equal(detectRequirementSearch("bash", { command: "reqcoon search store" }), true)
    assert.equal(detectRequirementSearch("bash", { command: "reqcoon show SRQ-DMO-001" }), true)
    assert.equal(readRequirementLookup("bash", { command: "reqcoon search store" })?.query, "store")
    assert.deepEqual(readRequirementLookup("bash", { command: "reqcoon show SRQ-DMO-001" })?.shownIds, ["SRQ-DMO-001"])
    assert.equal(readRequirementLookup("bash", { command: 'echo "reqcoon search store"' }), undefined)

    const prompt = renderRequirementIdentification({
      phase: "reading",
      isChatOnly: false,
      requirements: {
        registered: true,
        searched: false,
        projects: ["demo"],
        claimedTask: { id: "t-demo", project: "demo" },
      },
    })
    assert.ok(typeof prompt === "string" && prompt.length > 0, "reqcoon must render requirement guidance")
    assert.match(prompt, /reqcoon\s+search\b/, "rendered requirement guidance must name reqcoon search")
    assert.match(prompt, /reqcoon\s+show\b/, "rendered requirement guidance must name reqcoon show")
  },
)
