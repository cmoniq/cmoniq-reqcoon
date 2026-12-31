import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { rizzplayPath, writeStoredRizzplay, type Rizzplay } from "@cmoniq/cmoniq-rizzler"
import {
  createReqcoonSessionTool,
  evaluateWorkspace,
  findStartedWorkflows,
  loadBundledReqcoonContributionRefs,
  loadWorkspaceWorkflows,
  renderWorkflowSteps,
  startedActions,
} from "../src/index.js"

/** Steps of a workflow at its step commands (SRQ-REQ-098) and the check of pointers (SRQ-REQ-099). */

const REQCOON_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const BUNDLED_RIZZPLAY = resolve(REQCOON_ROOT, "rizzplay/reqcoon.json")
const SIBLING_RIZZSTRUCTIONS = resolve(REQCOON_ROOT, "../rizzstructions/dist/src/index.js")
const MCP_TOOL = "mcp__tracker__close_task"

const APP_STEP_COMMANDS = "`git commit`, `tracker commit` -> step 1; `tracker land` -> steps 2-3"
const APP_STEP_2 = "Land as in Steps 2-3 of `WF-TRK-01`"
const APP_RECOVERY = "**The landing stops:** Follow the recovery branches of `WF-TRK-01` → rejoin Step 1."

function workflowText(id: string, title: string, stepCommands: string, rows: readonly string[], recovery: readonly string[]): string {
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

/** A workspace with the project `app`, whose landing points to the workflow of the project `tracker`. */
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
      ["hooks | Commit with a task tag | Commit exists", `land | ${texts.step2 ?? APP_STEP_2} | Landed`, "services | Refresh the services | Services are current"],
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

function linesFor(root: string, tool: string, command?: string): readonly string[] | undefined {
  const workflows = loadWorkspaceWorkflows(root)
  return renderWorkflowSteps(findStartedWorkflows(workflows, startedActions(tool, command)), workflows)?.lines
}

test("SRQ-REQ-098: a step command gives its steps, the steps they point to and every recovery branch, word for word (WF-REQ-06, WF-REQ-08)", () => {
  const { root, remove } = makeWorkspace()
  try {
    const landing = [
      "WF-APP-01 — Land the app",
      "2. land | Land as in Steps 2-3 of `WF-TRK-01` | Landed",
      "3. services | Refresh the services | Services are current",
      "WF-TRK-01 — Land a branch",
      "2. lock | Take the land lock | Locked",
      "3. push | Push without force | Pushed",
      "If something goes wrong (WF-APP-01):",
      "- **The landing stops:** Follow the recovery branches of `WF-TRK-01` → rejoin Step 1.",
      "If something goes wrong (WF-TRK-01):",
      "- **Conflict:** Keeps the backup → resolve it.",
    ]
    assert.deepEqual(linesFor(root, "Bash", "tracker land"), landing)
    assert.deepEqual(linesFor(root, "Bash", "cd /x && node /opt/tracker/dist/src/cli.js land > out.log 2>&1"), landing)
    assert.equal(linesFor(root, "Bash", "git -C /repo commit -m x")?.[1], "1. hooks | Commit with a task tag | Commit exists")
    assert.equal(linesFor(root, MCP_TOOL)?.[1], "3. push | Push without force | Pushed")

    for (const command of ["git status", "tracker landing", "echo tracker land", "grep 'git commit' x"]) {
      assert.equal(linesFor(root, "Bash", command), undefined, command)
    }
    assert.equal(linesFor(root, "Read"), undefined)
  } finally {
    remove()
  }
})

test("SRQ-REQ-098: a long step arrives with every word, and a text without room names the place of the rest", () => {
  const long = Array.from({ length: 300 }, (_, index) => `word${index}`).join(" ")
  const whole = makeWorkspace({ step2: long })
  const tooLong = makeWorkspace({ recovery: `**Long:** ${long} ${long} ${long} ${long}` })
  try {
    const lines = linesFor(whole.root, "Bash", "tracker land")!
    assert.ok(lines.every((line) => Buffer.byteLength(line, "utf8") <= 512))
    assert.ok(lines.join(" ").includes(long))
    assert.equal(linesFor(tooLong.root, "Bash", "tracker land")!.at(-1), "The text goes on in app/WORKFLOWS.md:1")
  } finally {
    whole.remove()
    tooLong.remove()
  }
})

test("SRQ-REQ-099: the workflow check names every step command and pointer without a target", () => {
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

test(
  "SRQ-REQ-098 E2E: a live rizzstructions gives the steps before the command runs, once, and again after a lost report or a summary",
  { skip: existsSync(SIBLING_RIZZSTRUCTIONS) ? false : "built sibling rizzstructions missing" },
  async () => {
    const { startRizzstructionsService } = (await import(pathToFileURL(SIBLING_RIZZSTRUCTIONS).href)) as {
      startRizzstructionsService: (options: Record<string, unknown>) => Promise<{ url: string; close(): Promise<void> }>
    }
    const { root, remove } = makeWorkspace()
    const dir = mkdtempSync(join(tmpdir(), "reqcoon-steps-live-"))
    const configDir = join(dir, "playbook")
    mkdirSync(configDir)
    writeFileSync(join(configDir, "targets.json"), JSON.stringify({ general: { reminders: [] }, targets: {} }))
    const registry = join(dir, "cmoniq-tools.json")
    const env = {
      ...process.env,
      XDG_STATE_HOME: join(dir, "state"),
      CMONIQ_TOOLS_FILE: registry,
      RIZZSTRUCTIONS_CONFIG_DIR: configDir,
      RIZZSTRUCTIONS_STATE_DIR: join(dir, "rizz-state"),
    }
    const play = JSON.parse(readFileSync(BUNDLED_RIZZPLAY, "utf8")) as Rizzplay
    const stored = rizzplayPath(env, "reqcoon", "any")
    writeStoredRizzplay(stored, {
      tool: "reqcoon",
      surface: "any",
      inputHash: play.inputHash,
      compiledAt: new Date().toISOString(),
      rizzplay: play,
    })
    writeFileSync(
      registry,
      JSON.stringify({
        version: 1,
        tools: {
          reqcoon: {
            package: "@cmoniq/cmoniq-reqcoon",
            enabled: true,
            governedBy: "rizzstructions",
            rizzdeck: join(REQCOON_ROOT, "rizzdeck"),
            rizzplays: [stored],
          },
        },
      }),
    )
    const service = await startRizzstructionsService({
      configDir,
      historyDir: join(dir, "history"),
      port: 0,
      announce: false,
      env,
    })
    try {
      const session = "steps-session"
      const ide = "claude-code"
      let events = 0
      const post = async (route: string, body: Record<string, unknown>): Promise<Record<string, any>> => {
        const response = await fetch(`${service.url}${route}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ program: ide, session, ...body }),
        })
        assert.equal(response.status, 200)
        return (await response.json()) as Record<string, any>
      }
      // Every call is a new process in a real session, so every call gets a new tool.
      const run = async (command: string, sayStatus: "emitted" | "failed" = "emitted"): Promise<string> => {
        const tool = createReqcoonSessionTool({
          env,
          workspaceRoot: root,
          stateDir: join(dir, "reqcoon-state"),
          serviceUrl: service.url,
          contentRefs: loadBundledReqcoonContributionRefs(BUNDLED_RIZZPLAY),
        })
        await tool.handle({ kind: "tool.before", ide, sessionId: session, tool: "Bash", command, cwd: root })
        const eventId = `event-${(events += 1)}`
        const answer = await post("/event", {
          moments: ["pre-tool"],
          commitMode: "handoff",
          eventId,
          eventKind: "tool.before",
          overrides: { tool: "Bash", command },
        })
        if (answer.handoff?.awaitsConfirmation) {
          await post("/handoff", { eventId, epoch: answer.handoff.epoch, sayStatus, sayBoundary: "stdout-write" })
        }
        return (answer.deliveries as readonly { text: string }[]).map((delivery) => delivery.text).join("\n")
      }

      assert.equal(await run("git status"), "")
      assert.match(await run("git commit -m x", "failed"), /1\. hooks \| Commit with a task tag/)
      assert.match(await run("git commit -m x"), /1\. hooks \| Commit with a task tag/, "a lost text comes again")
      assert.equal(await run("git commit -m y"), "", "the session has the steps")

      const landing = await run("tracker land")
      assert.match(landing, /2\. lock \| Take the land lock \| Locked/)
      assert.doesNotMatch(landing, /1\. hooks/)
      assert.equal(await run("tracker land"), "")

      const tool = createReqcoonSessionTool({ env, workspaceRoot: root, stateDir: join(dir, "reqcoon-state"), serviceUrl: service.url })
      await tool.handle({ kind: "compaction.after", ide, sessionId: session })
      await post("/event", { moments: ["compaction"], eventKind: "compaction.after" })
      assert.match(await run("tracker land"), /2\. lock \| Take the land lock/, "a summary drops the steps")
    } finally {
      await service.close()
      remove()
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
