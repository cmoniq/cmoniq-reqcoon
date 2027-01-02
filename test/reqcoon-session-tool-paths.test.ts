/**
 * Regression test proving `createReqcoonSessionTool` extracts Claude Code's `event.path` and
 * `event.input.file_path` on `tool.after` edits and reads (`SRQ-REQ-081`).
 */
import { strict as assert } from "node:assert"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import type { ChainReport } from "../src/guidance/chain-report.js"
import {
  CHAIN_PROPAGATION_CONTRIBUTION_REF,
  type ReqcoonContributionStateRequest,
} from "../src/guidance/reqcoon-contributions.js"
import { createReqcoonSessionTool } from "../src/guidance/reqcoon-session-tool.js"

function writeToolsRegistry(dir: string): NodeJS.ProcessEnv {
  const cfgDir = join(dir, "config")
  const cmoniqDir = join(cfgDir, "cmoniq")
  mkdirSync(cmoniqDir, { recursive: true })
  const toolsFile = join(cmoniqDir, "cmoniq-tools.json")
  writeFileSync(
    toolsFile,
    JSON.stringify({
      version: 1,
      tools: { reqcoon: { package: "@cmoniq/cmoniq-reqcoon", enabled: true } },
    }),
    "utf8",
  )
  return { ...process.env, XDG_CONFIG_HOME: cfgDir, CMONIQ_TOOLS_FILE: toolsFile }
}

test("reqcoon session tool extracts Claude Code event.path and input.file_path on tool.after edits and reads", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-claude-path-"))
  try {
    const wsRoot = join(dir, "workspace")
    const stateDir = join(dir, "state")
    mkdirSync(join(wsRoot, "src"), { recursive: true })
    mkdirSync(join(wsRoot, "test"), { recursive: true })
    writeFileSync(join(wsRoot, "src", "retry.ts"), "export const retry = 3\n", "utf8")
    writeFileSync(join(wsRoot, "src", "orphan.ts"), "export const orphan = true\n", "utf8")
    writeFileSync(join(wsRoot, "test", "retry.test.ts"), "export {}\n", "utf8")

    const report: ChainReport = {
      workspaceRoot: wsRoot,
      systems: [
        {
          id: "demo",
          name: "demo",
          mode: "internal",
          rootDir: wsRoot,
          manifestPath: join(wsRoot, ".reqcoon", "projects", "demo.json"),
          srqs: [
            {
              id: "SRQ-DMO-001",
              requirement: "Retry up to three times.",
              impl: [{ path: "src/retry.ts", exists: true }],
              tests: [{ path: "test/retry.test.ts", exists: true }],
            },
          ],
          reverseImpl: [
            { path: "src/retry.ts", exists: true, srqs: ["SRQ-DMO-001"], orphan: false },
            { path: "src/orphan.ts", exists: true, srqs: [], orphan: true },
          ],
        },
      ],
    }

    const published: ReqcoonContributionStateRequest[] = []
    const tool = createReqcoonSessionTool({
      env: writeToolsRegistry(dir),
      workspaceRoot: wsRoot,
      report,
      stateDir,
      contentRefs: {
        chainPropagation: { ref: CHAIN_PROPAGATION_CONTRIBUTION_REF, digest: "test-digest" },
      },
      publisher: {
        readHeldContract: async () => undefined,
        readContributionStatus: async () => undefined,
        publishContribution: async (req) => {
          published.push(req)
          return true
        },
      },
    })

    // 1. Claude Code Edit carrying event.path + input.file_path -> surfaces SRQ-DMO-001 + linked test.
    await tool.handle({
      kind: "tool.after",
      ide: "claude-code",
      sessionId: "ses-cc-1",
      tool: "Edit",
      path: join(wsRoot, "src", "retry.ts"),
      input: { file_path: join(wsRoot, "src", "retry.ts") },
      result: "ok",
      cwd: wsRoot,
    })
    assert.equal(published.length, 1, "Claude Code Edit with event.path + file_path must publish chain propagation")
    const first = published[0]?.contribute
    assert.ok(first && "facts" in first)
    const firstText = JSON.stringify(first.facts)
    assert.match(firstText, /SRQ-DMO-001/)
    assert.match(firstText, /test\/retry\.test\.ts/)

    // 2. Claude Code Read on orphan file -> stays silent (no new publication).
    await tool.handle({
      kind: "tool.after",
      ide: "claude-code",
      sessionId: "ses-cc-1",
      tool: "Read",
      path: join(wsRoot, "src", "orphan.ts"),
      input: { file_path: join(wsRoot, "src", "orphan.ts") },
      result: "ok",
      cwd: wsRoot,
    })
    assert.equal(published.length, 1, "orphan Read must stay silent")

    // 3. Claude Code Edit with input.file_path only (no event.path) on orphan -> warns with manifest.
    await tool.handle({
      kind: "tool.after",
      ide: "claude-code",
      sessionId: "ses-cc-1",
      tool: "Edit",
      input: { file_path: join(wsRoot, "src", "orphan.ts") },
      result: "ok",
      cwd: wsRoot,
    })
    assert.equal(published.length, 2, "orphan Edit with input.file_path must publish orphan warning")
    const second = published[1]?.contribute
    assert.ok(second && "facts" in second)
    assert.match(JSON.stringify(second.facts), /demo\.json/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
