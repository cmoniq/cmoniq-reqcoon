import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { evaluateWorkspace } from "../src/index.js"

/** Workflow step-command and cross-workflow pointer validation (SRQ-REQ-099). */

const MCP_TOOL = "mcp__tracker__close_task"
const APP_STEP_COMMANDS = "`git commit`, `tracker commit` -> step 1; `tracker land` -> steps 2-3"
const APP_STEP_2 = "Land as in Steps 2-3 of `WF-TRK-01`"
const APP_RECOVERY = "**The landing stops:** Follow the recovery branches of `WF-TRK-01` → rejoin Step 1."

function workflowText(
  id: string,
  title: string,
  stepCommands: string,
  rows: readonly string[],
  recovery: readonly string[],
): string {
  return [
    `## \`${id}\` — ${title}`,
    "",
    "- **Kind:** `dev`",
    `- **Traces to:** \`SRQ-${id.slice(3, 6)}-001\``,
    "- **Actor & surfaces:** Agent",
    "- **Trigger:** Work is ready",
    "- **Interaction budget:** `1`",
    "- **Success criterion:** Landed",
    `- **Proof:** \`test/${id}.test.ts\` (\`${id}\`)`,
    `- **Step commands:** ${stepCommands}`,
    "",
    "| Step | Surface | Action | State & Output | Next |",
    "|---|---|---|---|---|",
    ...rows.map((row, index) => `| ${index + 1} | ${row} | Next |`),
    "",
    "- **Recovery & edge branches:**",
    ...recovery.map((branch) => `  - ${branch}`),
    "",
  ].join("\n")
}

interface Texts {
  readonly stepCommands?: string
  readonly step2?: string
  readonly recovery?: string
}

/** A workspace with project `app` whose landing points to project `tracker`'s workflow. */
function makeWorkspace(texts: Texts = {}): { readonly root: string; remove(): void } {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-steps-"))
  const addProject = (id: string, prefix: string, workflow: string): void => {
    mkdirSync(join(root, id, ".specify", "system-requirements"), { recursive: true })
    mkdirSync(join(root, id, "test"), { recursive: true })
    mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
    writeFileSync(
      join(root, id, ".specify", "system-requirements", `${id}.md`),
      `| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-${prefix}-001 | Text. | Test | — | implemented |\n`,
    )
    writeFileSync(join(root, id, "test", `WF-${prefix}-01.test.ts`), `// WF-${prefix}-01\n`)
    writeFileSync(join(root, id, "WORKFLOWS.md"), workflow)
    writeFileSync(
      join(root, ".reqcoon", "projects", `${id}.json`),
      JSON.stringify({ system: { id, name: id, prefix, root: `../../${id}` }, paths: { workflows: "WORKFLOWS.md" } }),
    )
  }
  addProject(
    "app",
    "APP",
    workflowText(
      "WF-APP-01",
      "Land the app",
      texts.stepCommands ?? APP_STEP_COMMANDS,
      [
        "hooks | Commit with a task tag | Commit exists",
        `land | ${texts.step2 ?? APP_STEP_2} | Landed`,
        "services | Refresh the services | Services are current",
      ],
      [texts.recovery ?? APP_RECOVERY],
    ),
  )
  addProject(
    "tracker",
    "TRK",
    workflowText(
      "WF-TRK-01",
      "Land a branch",
      `\`tracker land\` -> steps 2-3; \`${MCP_TOOL}\` -> step 3`,
      ["ledger | Approve the commit | Approved", "lock | Take the land lock | Locked", "push | Push without force | Pushed"],
      ["**Conflict:** Keeps the backup → resolve it."],
    ),
  )
  return { root, remove: () => rmSync(root, { recursive: true, force: true }) }
}

test("SRQ-REQ-099: the workflow check names every step command and pointer without a target (WF-REQ-08)", () => {
  const messagesFor = (texts: Texts): string[] => {
    const { root, remove } = makeWorkspace(texts)
    try {
      const app = evaluateWorkspace(root).systems.find((system) => system.id === "app")!
      return app.findings.filter((entry) => entry.nodeId === "WF-APP-01").map((entry) => entry.message)
    } finally {
      remove()
    }
  }
  assert.deepEqual(messagesFor({}), [])
  assert.deepEqual(messagesFor({ step2: "As in Step 1 of `WF-TRK-09`" }), [
    "WF-APP-01: step 2 points to WF-TRK-09, which no workflow file of the workspace defines",
  ])
  assert.deepEqual(messagesFor({ step2: "As in Steps 3-4 of `WF-TRK-01`" }), [
    "WF-APP-01: step 2 points to step 4 of WF-TRK-01, which that workflow does not have",
  ])
  assert.deepEqual(messagesFor({ recovery: "**Stop:** See `WF-TRK-09`." }), [
    "WF-APP-01: a recovery branch points to WF-TRK-09, which no workflow file of the workspace defines",
  ])
  assert.deepEqual(messagesFor({ stepCommands: "`tracker land` -> steps 2-5" }), [
    'WF-APP-01: Step commands "tracker land" names step 4, 5, which the workflow does not have',
  ])
  assert.deepEqual(messagesFor({ stepCommands: "tracker land: 2" }), [
    'WF-APP-01: malformed Step commands entry "tracker land: 2" (expected "`<command>` -> steps <n>-<m>")',
  ])
})
