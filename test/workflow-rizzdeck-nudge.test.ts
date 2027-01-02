import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { rizzplayPath, writeStoredRizzplay, type Rizzplay } from "@cmoniq/cmoniq-rizzler"
import {
  clearWorkflowNudgeDismissal,
  collectUnwiredWorkflowNudges,
  createReqcoonSessionTool,
  discoverWorkspaceManifests,
  loadBundledReqcoonContributionRefs,
  loadSystemManifest,
  parseNudgeSnoozeDurationMs,
  readActiveWorkflowNudgeDismissals,
  upsertWorkflowNudgeDismissal,
  WORKFLOW_RIZZDECK_NUDGE_CONTRIBUTION_REF,
  workflowNudgeDismissalsPath,
} from "../src/index.js"

/**
 * Snoozeable/silenceable rizzdeck-creation nudges for unwired workflow Step commands
 * (`SRQ-REQ-102`, `WF-REQ-06`, `WF-REQ-08`).
 */

const THIS_DIR = dirname(fileURLToPath(import.meta.url))
const REQCOON_ROOT = resolve(THIS_DIR, "../..")
const CLI_PATH = resolve(THIS_DIR, "..", "src", "cli.js")
const BUNDLED_RIZZPLAY = resolve(REQCOON_ROOT, "rizzplay/reqcoon.json")
const SIBLING_RIZZSTRUCTIONS = resolve(REQCOON_ROOT, "../rizzstructions/dist/src/index.js")

interface WorkspaceFixture {
  readonly root: string
  readonly stateDir: string
  readonly alphaWorkflowPath: string
  readonly betaWorkflowPath: string
  readonly env: NodeJS.ProcessEnv
  cleanup(): void
}

function makeWorkflowSection(
  id: string,
  prefix: string,
  title: string,
  stepCommands?: string,
): string {
  return [
    `## \`${id}\` — ${title}`,
    "",
    "- **Kind:** `cli`",
    `- **Traces to:** \`SRQ-${prefix}-001\``,
    "- **Actor & surfaces:** Developer · CLI",
    "- **Trigger:** Developer runs the tool",
    "- **Interaction budget:** `1` command",
    "- **Success criterion:** Completes cleanly",
    `- **Proof:** \`test/${id}.test.ts\` (\`${id}\`)`,
    ...(stepCommands ? [`- **Step commands:** ${stepCommands}`] : []),
    "",
    "| Step | Surface | Action | State & Output | Next |",
    "|---|---|---|---|---|",
    `| 1 | CLI | Run \`${prefix.toLowerCase()} deploy\` | Deployed | Done |`,
    "",
    "- **Recovery & edge branches:**",
    "  - **Failure:** Fix input and rejoin Step 1.",
    "",
  ].join("\n")
}

function createFixture(options: { readonly wireAlpha01?: boolean; readonly wireAlpha02ViaSlice?: boolean } = {}): WorkspaceFixture {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-nudge-"))
  const stateDir = join(root, ".state")
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(stateDir, { recursive: true })

  const addProject = (id: string, prefix: string, wfContent: string): string => {
    const projectDir = join(root, "projects", id)
    mkdirSync(join(projectDir, ".specify", "system-requirements"), { recursive: true })
    mkdirSync(join(projectDir, "test"), { recursive: true })
    writeFileSync(
      join(projectDir, ".specify", "system-requirements", `${id}.md`),
      `| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-${prefix}-001 | Text. | Test | — | implemented |\n`,
    )
    writeFileSync(join(projectDir, "test", `WF-${prefix}-01.test.ts`), `// WF-${prefix}-01\n`)
    writeFileSync(join(projectDir, "test", `WF-${prefix}-02.test.ts`), `// WF-${prefix}-02\n`)
    writeFileSync(join(projectDir, "test", `WF-${prefix}-03.test.ts`), `// WF-${prefix}-03\n`)
    const wfPath = join(projectDir, "WORKFLOWS.md")
    writeFileSync(wfPath, wfContent)
    writeFileSync(
      join(root, ".reqcoon", "projects", `${id}.json`),
      JSON.stringify({
        system: { id, name: id, prefix, root: `../../projects/${id}` },
        paths: { workflows: "WORKFLOWS.md" },
      }),
    )
    return wfPath
  }

  const alphaWorkflowPath = addProject(
    "alpha",
    "ALP",
    [
      "# Alpha Workflows",
      "",
      makeWorkflowSection("WF-ALP-01", "ALP", "Deploy alpha", "`alpha deploy` -> step 1"),
      makeWorkflowSection("WF-ALP-02", "ALP", "Inspect alpha", "`alpha inspect` -> step 1"),
      makeWorkflowSection("WF-ALP-03", "ALP", "Workflow without step commands"),
    ].join("\n"),
  )

  const betaWorkflowPath = addProject(
    "beta",
    "BET",
    [
      "# Beta Workflows",
      "",
      makeWorkflowSection("WF-BET-01", "BET", "Run beta", "`beta run` -> step 1"),
    ].join("\n"),
  )

  if (options.wireAlpha01 || options.wireAlpha02ViaSlice) {
    const deckDir = join(root, "projects", "alpha", "rizzdeck")
    mkdirSync(deckDir, { recursive: true })
    writeFileSync(
      join(deckDir, "rizzdeck.json"),
      JSON.stringify({
        schemaVersion: 1,
        tool: "alpha",
        version: "0.1.0",
        workflows: "../WORKFLOWS.md",
        ...(options.wireAlpha02ViaSlice
          ? {
              skills: [
                {
                  id: "use-alpha",
                  title: "Use alpha",
                  sections: [{ id: "inspect", heading: "Inspect", slices: [{ workflow: "WF-ALP-02" }] }],
                },
              ],
            }
          : {}),
        ...(options.wireAlpha01
          ? {
              conditionalInstructions: [{ id: "alpha-deploy", workflow: "WF-ALP-01" }],
            }
          : {}),
      }),
    )
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    XDG_STATE_HOME: join(root, ".xdg-state"),
    REQCOON_STATE_DIR: stateDir,
  }

  return {
    root,
    stateDir,
    alphaWorkflowPath,
    betaWorkflowPath,
    env,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

function runReqcoonCli(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  try {
    const stdout = execFileSync(process.execPath, [CLI_PATH, ...args], {
      encoding: "utf8",
      env,
      stdio: ["ignore", "pipe", "pipe"],
    })
    return { status: 0, stdout, stderr: "" }
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string }
    return {
      status: typeof e.status === "number" ? e.status : 1,
      stdout: String(e.stdout ?? ""),
      stderr: String(e.stderr ?? ""),
    }
  }
}

test("SRQ-REQ-102: detects unwired workflows with Step commands while excluding compiled workflows and workflows without Step commands (WF-REQ-08)", () => {
  const fixture = createFixture({ wireAlpha01: true, wireAlpha02ViaSlice: true })
  try {
    const manifests = discoverWorkspaceManifests(fixture.root).map(loadSystemManifest)
    const nudges = collectUnwiredWorkflowNudges({ workspaceRoot: fixture.root, manifests })
    assert.deepEqual(
      nudges.map((n) => `${n.project}:${n.workflow}`),
      ["beta:WF-BET-01"],
    )
    assert.equal(nudges[0]!.snoozeCommand, "reqcoon workflows nudge dismiss --workflow WF-BET-01 --for 7d")
    assert.equal(nudges[0]!.silenceCommand, "reqcoon workflows nudge dismiss --workflow WF-BET-01 --silence")
    assert.equal(nudges[0]!.silenceProjectCommand, "reqcoon workflows nudge dismiss --project beta --silence")
  } finally {
    fixture.cleanup()
  }
})

test("SRQ-REQ-102: dismissal store persists mode 0600, honors --for/--until/--silence/--clear, and expires snoozes cleanly", () => {
  const fixture = createFixture()
  try {
    assert.equal(parseNudgeSnoozeDurationMs("30m"), 30 * 60_000)
    assert.equal(parseNudgeSnoozeDurationMs("12h"), 12 * 3_600_000)
    assert.equal(parseNudgeSnoozeDurationMs("7d"), 7 * 86_400_000)
    assert.equal(parseNudgeSnoozeDurationMs("2w"), 14 * 86_400_000)
    assert.equal(parseNudgeSnoozeDurationMs("0d"), undefined)
    assert.equal(parseNudgeSnoozeDurationMs("-3h"), undefined)
    assert.equal(parseNudgeSnoozeDurationMs("500d"), undefined)
    assert.equal(parseNudgeSnoozeDurationMs("soon"), undefined)

    const t0 = new Date("2027-01-01T12:00:00.000Z")
    const snoozeUntil = "2027-01-01T18:00:00.000Z"
    const res1 = upsertWorkflowNudgeDismissal(
      { stateDir: fixture.stateDir },
      { targetKind: "workflow", targetId: "wf-alp-01", mode: "snooze", until: snoozeUntil },
      t0,
    )
    assert.equal(res1.ok, true)
    const filePath = workflowNudgeDismissalsPath({ stateDir: fixture.stateDir })
    assert.equal(existsSync(filePath), true)
    assert.equal(statSync(filePath).mode & 0o777, 0o600)

    const res2 = upsertWorkflowNudgeDismissal(
      { stateDir: fixture.stateDir },
      { targetKind: "project", targetId: "beta", mode: "silence" },
      t0,
    )
    assert.equal(res2.ok, true)

    const manifests = discoverWorkspaceManifests(fixture.root).map(loadSystemManifest)
    const activeAtT1 = readActiveWorkflowNudgeDismissals({ stateDir: fixture.stateDir }, new Date("2027-01-01T14:00:00.000Z"))
    const nudgesAtT1 = collectUnwiredWorkflowNudges({
      workspaceRoot: fixture.root,
      manifests,
      dismissals: activeAtT1,
      now: new Date("2027-01-01T14:00:00.000Z"),
    })
    assert.deepEqual(
      nudgesAtT1.map((n) => `${n.project}:${n.workflow}`),
      ["alpha:WF-ALP-02"],
    )

    // After snooze expires, WF-ALP-01 returns while silenced project beta stays suppressed.
    const tExpired = new Date("2027-01-01T19:00:00.000Z")
    const activeExpired = readActiveWorkflowNudgeDismissals({ stateDir: fixture.stateDir }, tExpired)
    const nudgesExpired = collectUnwiredWorkflowNudges({
      workspaceRoot: fixture.root,
      manifests,
      dismissals: activeExpired,
      now: tExpired,
    })
    assert.deepEqual(
      nudgesExpired.map((n) => `${n.project}:${n.workflow}`),
      ["alpha:WF-ALP-01", "alpha:WF-ALP-02"],
    )

    // Clearing project silence restores beta immediately.
    const cleared = clearWorkflowNudgeDismissal({ stateDir: fixture.stateDir }, "project", "beta", tExpired)
    assert.equal(cleared.removed, 1)
    const nudgesRestored = collectUnwiredWorkflowNudges({
      workspaceRoot: fixture.root,
      manifests,
      dismissals: cleared.active,
      now: tExpired,
    })
    assert.deepEqual(
      nudgesRestored.map((n) => `${n.project}:${n.workflow}`),
      ["alpha:WF-ALP-01", "alpha:WF-ALP-02", "beta:WF-BET-01"],
    )
  } finally {
    fixture.cleanup()
  }
})

test("SRQ-REQ-102 CLI: reqcoon workflows and --check stay non-blocking (exit 0) and nudge dismiss handles --for/--until/--silence/--clear and refusals (WF-REQ-08)", () => {
  const fixture = createFixture()
  try {
    // 1. Plain-text and JSON `workflows --check` exit 0 even with unwired workflows.
    const textCheck = runReqcoonCli(["workflows", "--check", "--root", fixture.root], fixture.env)
    assert.equal(textCheck.status, 0, textCheck.stderr)
    assert.match(textCheck.stdout, /Rizzdeck nudges \(non-blocking/)
    assert.match(textCheck.stdout, /WF-ALP-01/)
    assert.match(textCheck.stdout, /reqcoon workflows nudge dismiss --workflow WF-ALP-01 --for 7d/)

    const jsonCheck = runReqcoonCli(["workflows", "--check", "--json", "--root", fixture.root], fixture.env)
    assert.equal(jsonCheck.status, 0, jsonCheck.stderr)
    const parsedInitial = JSON.parse(jsonCheck.stdout) as { ok: boolean; nudges: readonly { workflow: string; project: string }[] }
    assert.equal(parsedInitial.ok, true)
    assert.deepEqual(
      parsedInitial.nudges.map((n) => `${n.project}:${n.workflow}`),
      ["alpha:WF-ALP-01", "alpha:WF-ALP-02", "beta:WF-BET-01"],
    )

    // 2. Snooze WF-ALP-01 with --for 7d.
    const snoozeFor = runReqcoonCli(
      ["workflows", "nudge", "dismiss", "--workflow", "WF-ALP-01", "--for", "7d", "--json"],
      fixture.env,
    )
    assert.equal(snoozeFor.status, 0, snoozeFor.stderr)
    assert.equal(JSON.parse(snoozeFor.stdout).action, "snooze")

    // 3. Snooze WF-ALP-02 with --until <future ISO>.
    const futureIso = new Date(Date.now() + 2 * 86_400_000).toISOString()
    const snoozeUntil = runReqcoonCli(
      ["workflows", "nudge", "dismiss", "--workflow", "WF-ALP-02", "--until", futureIso, "--json"],
      fixture.env,
    )
    assert.equal(snoozeUntil.status, 0, snoozeUntil.stderr)

    // 4. Silence project beta with --silence.
    const silenceBeta = runReqcoonCli(
      ["workflows", "nudge", "dismiss", "--project", "beta", "--silence"],
      fixture.env,
    )
    assert.equal(silenceBeta.status, 0, silenceBeta.stderr)
    assert.match(silenceBeta.stdout, /Silenced workflow rizzdeck nudges for project beta/)

    // 5. All nudges are now suppressed.
    const suppressedCheck = runReqcoonCli(["workflows", "--check", "--json", "--root", fixture.root], fixture.env)
    assert.equal(suppressedCheck.status, 0, suppressedCheck.stderr)
    assert.deepEqual(JSON.parse(suppressedCheck.stdout).nudges, [])

    // 6. --clear restores project beta nudges.
    const clearBeta = runReqcoonCli(
      ["workflows", "nudge", "dismiss", "--project", "beta", "--clear", "--json"],
      fixture.env,
    )
    assert.equal(clearBeta.status, 0, clearBeta.stderr)
    assert.equal(JSON.parse(clearBeta.stdout).removed, 1)

    const afterClear = runReqcoonCli(["workflows", "--json", "--root", fixture.root], fixture.env)
    assert.equal(afterClear.status, 0, afterClear.stderr)
    assert.deepEqual(
      (JSON.parse(afterClear.stdout).nudges as readonly { workflow: string }[]).map((n) => n.workflow),
      ["WF-BET-01"],
    )

    // 7. Invalid flag combinations exit 2.
    assert.equal(runReqcoonCli(["workflows", "nudge", "dismiss", "--silence"], fixture.env).status, 2)
    assert.equal(
      runReqcoonCli(["workflows", "nudge", "dismiss", "--project", "beta", "--workflow", "WF-BET-01", "--silence"], fixture.env)
        .status,
      2,
    )
    assert.equal(
      runReqcoonCli(["workflows", "nudge", "dismiss", "--workflow", "WF-BET-01", "--for", "7d", "--silence"], fixture.env).status,
      2,
    )
    assert.equal(
      runReqcoonCli(["workflows", "nudge", "dismiss", "--workflow", "WF-BET-01", "--for", "bogus"], fixture.env).status,
      2,
    )
    assert.equal(
      runReqcoonCli(["workflows", "nudge", "dismiss", "--workflow", "WF-BET-01", "--until", "2020-01-01T00:00:00Z"], fixture.env)
        .status,
      2,
    )
  } finally {
    fixture.cleanup()
  }
})

test(
  "SRQ-REQ-102 E2E: low-priority session nudge triggers on WORKFLOWS.md read/edit (tool.after), ignores tool.before, and withdraws once dismissed (WF-REQ-06)",
  { skip: existsSync(SIBLING_RIZZSTRUCTIONS) ? false : "built sibling rizzstructions missing" },
  async () => {
    const { startRizzstructionsService } = (await import(pathToFileURL(SIBLING_RIZZSTRUCTIONS).href)) as {
      startRizzstructionsService: (options: Record<string, unknown>) => Promise<{ url: string; close(): Promise<void> }>
    }
    const fixture = createFixture({ wireAlpha01: true })
    const dir = mkdtempSync(join(tmpdir(), "reqcoon-nudge-live-"))
    const configDir = join(dir, "playbook")
    mkdirSync(configDir)
    writeFileSync(join(configDir, "targets.json"), JSON.stringify({ general: { reminders: [] }, targets: {} }))
    const registry = join(dir, "cmoniq-tools.json")
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      XDG_STATE_HOME: join(dir, "state"),
      REQCOON_STATE_DIR: fixture.stateDir,
      CMONIQ_TOOLS_FILE: registry,
      RIZZSTRUCTIONS_CONFIG_DIR: configDir,
      RIZZSTRUCTIONS_STATE_DIR: join(dir, "rizz-state"),
    }

    const play = JSON.parse(readFileSync(BUNDLED_RIZZPLAY, "utf8")) as Rizzplay
    // Verify SRQ-REQ-098 workflow-steps is completely gone and workflow-rizzdeck-nudge is low-priority tool.after/prompt.
    assert.equal(play.contributions?.some((c) => c.ref === "reqcoon/workflow-steps"), false)
    const nudgeContribution = play.contributions?.find((c) => c.ref === WORKFLOW_RIZZDECK_NUDGE_CONTRIBUTION_REF)
    assert.ok(nudgeContribution, "expected compiled reqcoon/workflow-rizzdeck-nudge contribution")
    assert.equal(nudgeContribution.priority, "low")
    assert.equal(nudgeContribution.on.includes("tool.before"), false)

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
      const session = "nudge-session"
      const ide = "claude-code"
      let eventSeq = 0
      const post = async (route: string, body: Record<string, unknown>): Promise<Record<string, any>> => {
        const response = await fetch(`${service.url}${route}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ program: ide, session, ...body }),
        })
        assert.equal(response.status, 200)
        return (await response.json()) as Record<string, any>
      }

      const makeTool = () =>
        createReqcoonSessionTool({
          env,
          workspaceRoot: fixture.root,
          stateDir: fixture.stateDir,
          serviceUrl: service.url,
          contentRefs: loadBundledReqcoonContributionRefs(BUNDLED_RIZZPLAY),
        })

      // 1. tool.before produces zero workflow-step or nudge publications (SRQ-REQ-098 retired).
      await makeTool().handle({
        kind: "tool.before",
        ide,
        sessionId: session,
        tool: "Bash",
        command: "alpha inspect",
        cwd: fixture.root,
      })
      const beforeRes = await post("/event", {
        moments: ["pre-tool"],
        eventId: `ev-${(eventSeq += 1)}`,
        eventKind: "tool.before",
        overrides: { tool: "Bash", command: "alpha inspect" },
      })
      assert.equal((beforeRes.deliveries as readonly unknown[]).length, 0)

      // 2. tool.after reading WORKFLOWS.md publishes the low-priority nudge naming unwired WF-ALP-02 (not wired WF-ALP-01).
      await makeTool().handle({
        kind: "tool.after",
        ide,
        sessionId: session,
        tool: "Read",
        input: { filePath: fixture.alphaWorkflowPath },
        result: "",
        cwd: fixture.root,
      })
      const afterRead = await post("/event", {
        moments: ["post-tool"],
        eventId: `ev-${(eventSeq += 1)}`,
        eventKind: "tool.after",
        overrides: { tool: "Read" },
      })
      const readText = (afterRead.deliveries as readonly { text: string }[]).map((d) => d.text).join("\n")
      assert.match(readText, /WF-ALP-02/)
      assert.doesNotMatch(readText, /WF-ALP-01/)
      assert.match(readText, /reqcoon workflows nudge dismiss --workflow WF-ALP-02 --for 7d/)

      // 3. Re-reading the same file does not spam duplicate nudges in the same session.
      await makeTool().handle({
        kind: "tool.after",
        ide,
        sessionId: session,
        tool: "Read",
        input: { filePath: fixture.alphaWorkflowPath },
        result: "",
        cwd: fixture.root,
      })
      const repeatRead = await post("/event", {
        moments: ["post-tool"],
        eventId: `ev-${(eventSeq += 1)}`,
        eventKind: "tool.after",
        overrides: { tool: "Read" },
      })
      assert.equal((repeatRead.deliveries as readonly unknown[]).length, 0)

      // 4. Dismissing WF-ALP-02 suppresses the nudge on subsequent edit of WORKFLOWS.md and withdraws active contribution.
      const dismissed = upsertWorkflowNudgeDismissal(
        { stateDir: fixture.stateDir },
        { targetKind: "workflow", targetId: "WF-ALP-02", mode: "silence" },
      )
      assert.equal(dismissed.ok, true)

      await makeTool().handle({
        kind: "tool.after",
        ide,
        sessionId: session,
        tool: "Edit",
        input: { filePath: fixture.alphaWorkflowPath },
        result: "",
        cwd: fixture.root,
      })
      const afterEdit = await post("/event", {
        moments: ["post-tool"],
        eventId: `ev-${(eventSeq += 1)}`,
        eventKind: "tool.after",
        overrides: { tool: "Edit" },
      })
      const editText = (afterEdit.deliveries as readonly { text: string }[]).map((d) => d.text).join("\n")
      assert.doesNotMatch(editText, /WF-ALP-02/)
    } finally {
      await service.close()
      fixture.cleanup()
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
