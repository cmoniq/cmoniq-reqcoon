import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, describe, it } from "node:test"
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  upsertCmoniqToolEntry,
} from "@cmoniq/cmoniq-config"
import { runLifecycleCommand } from "../src/cli-lifecycle.js"

const CLI = fileURLToPath(new URL("../src/cli.js", import.meta.url))
const home = mkdtempSync(join(tmpdir(), "reqcoon-lifecycle-"))
const ideEnv: NodeJS.ProcessEnv = {
  HOME: home,
  XDG_CONFIG_HOME: join(home, ".config"),
  XDG_STATE_HOME: join(home, ".local", "state"),
  CMONIQ_TOOLS_FILE: join(home, ".config", "cmoniq", "cmoniq-tools.json"),
  OPENCODE_CONFIG_DIR: join(home, ".config", "opencode"),
  CLAUDE_CONFIG_DIR: join(home, ".claude"),
  ANTIGRAVITY_HOME: join(home, ".gemini", "antigravity"),
  CODEX_HOME: join(home, ".codex"),
}
const skillFolder = join(home, ".config", "opencode", "skills")
const skillFile = join(skillFolder, "req-house-style", "SKILL.md")
const registryPath = cmoniqToolsPath(ideEnv)

after(() => {
  rmSync(home, { recursive: true, force: true })
})

function run(args: readonly string[], cwd?: string) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    encoding: "utf8",
    cwd,
    env: { ...process.env, ...ideEnv },
  })
  return { code: result.status ?? -1, stdout: result.stdout, stderr: result.stderr }
}

describe("reqcoon init and reqcoon uninstall lifecycle (WF-REQ-13)", () => {
  it("previews init without --yes and writes nothing", () => {
    const preview = run(["init", "--ide", "opencode", "--json"])
    assert.equal(preview.code, 0, preview.stderr)
    const report = JSON.parse(preview.stdout) as {
      ok: boolean
      applied: boolean
      skills: { written: string[] }
    }
    assert.equal(report.ok, true)
    assert.equal(report.applied, false)
    assert.ok(report.skills.written.includes(skillFile))
    assert.equal(existsSync(skillFile), false)
    assert.equal(readCmoniqToolsRegistry(registryPath).tools["reqcoon"], undefined)
  })

  it("writes nothing when --dry-run is combined with --yes", () => {
    const dry = run(["init", "--yes", "--dry-run", "--ide", "opencode", "--json"])
    assert.equal(dry.code, 0, dry.stderr)
    const report = JSON.parse(dry.stdout) as { applied: boolean }
    assert.equal(report.applied, false)
    assert.equal(existsSync(skillFile), false)
  })

  it("registers reqcoon with agent permissions and installs compiled skills with --yes", () => {
    upsertCmoniqToolEntry(registryPath, "other-tool", {
      package: "@cmoniq/cmoniq-other",
      enabled: true,
    })

    const applied = run(["init", "--yes", "--ide", "opencode", "--json"])
    assert.equal(applied.code, 0, applied.stderr)
    const report = JSON.parse(applied.stdout) as {
      ok: boolean
      applied: boolean
      skills: { written: string[] }
    }
    assert.equal(report.ok, true)
    assert.equal(report.applied, true)
    assert.ok(report.skills.written.includes(skillFile))
    assert.equal(existsSync(skillFile), true)

    const registry = readCmoniqToolsRegistry(registryPath)
    const entry = registry.tools["reqcoon"]
    assert.ok(entry)
    assert.equal(entry.package, "@cmoniq/cmoniq-reqcoon")
    assert.equal(entry.enabled, true)
    assert.deepEqual(entry.agentPermissions, [{ kind: "mcp", resource: "reqcoon/*", effect: "allow" }])
    assert.deepEqual(registry.tools["other-tool"], {
      package: "@cmoniq/cmoniq-other",
      enabled: true,
    })
  })

  it("refuses unknown IDE names with exit code 2", () => {
    const badInit = run(["init", "--ide", "emacs"])
    assert.equal(badInit.code, 2)
    assert.match(badInit.stderr, /^REFUSED:/)
    assert.match(badInit.stderr, /opencode/)
  })

  it("refuses the flag the uninstall level does not take", () => {
    const badUninstall = run(["uninstall", "--ide", "opencode"])
    assert.equal(badUninstall.code, 2)
    assert.match(badUninstall.stderr, /^REFUSED:/)
    assert.match(badUninstall.stderr, /unknown flag: --ide/)
    assert.match(badUninstall.stderr, /flags of this level: --purge, --dry-run, --json/)
  })

  it("refuses a flag the lifecycle command does not take in the API as well", async () => {
    const code = await runLifecycleCommand("uninstall", ["--ide", "opencode"], async () => {}, ideEnv)
    assert.equal(code, 2)
  })

  it("previews uninstall on --dry-run and removes skills + registry entry while preserving project files", () => {
    const workspace = join(home, "repo")
    const specFile = join(workspace, ".specify", "req.md")
    const reqcoonCfg = join(workspace, ".reqcoon", "workspace.json")
    const devSkill = join(skillFolder, "my-custom-skill", "SKILL.md")
    mkdirSync(dirname(specFile), { recursive: true })
    mkdirSync(dirname(reqcoonCfg), { recursive: true })
    mkdirSync(dirname(devSkill), { recursive: true })
    writeFileSync(specFile, "# spec\n")
    writeFileSync(reqcoonCfg, "{}\n")
    writeFileSync(devSkill, "# developer skill\n")

    const dry = run(["uninstall", "--dry-run", "--json"], workspace)
    assert.equal(dry.code, 0, dry.stderr)
    const dryReport = JSON.parse(dry.stdout) as {
      ok: boolean
      dryRun: boolean
      registryRemoved: boolean
      removed: string[]
    }
    assert.equal(dryReport.ok, true)
    assert.equal(dryReport.dryRun, true)
    assert.equal(dryReport.registryRemoved, false)
    assert.ok(dryReport.removed.includes(skillFile))
    assert.equal(existsSync(skillFile), true)
    assert.ok(readCmoniqToolsRegistry(registryPath).tools["reqcoon"])

    const removed = run(["uninstall", "--json"], workspace)
    assert.equal(removed.code, 0, removed.stderr)
    const report = JSON.parse(removed.stdout) as {
      ok: boolean
      dryRun: boolean
      registryRemoved: boolean
      removed: string[]
    }
    assert.equal(report.ok, true)
    assert.equal(report.dryRun, false)
    assert.equal(report.registryRemoved, true)
    assert.ok(report.removed.includes(skillFile))
    assert.equal(existsSync(skillFile), false)
    assert.equal(existsSync(devSkill), true)
    assert.equal(existsSync(specFile), true)
    assert.equal(existsSync(reqcoonCfg), true)

    const registry = readCmoniqToolsRegistry(registryPath)
    assert.equal(registry.tools["reqcoon"], undefined)
    assert.deepEqual(registry.tools["other-tool"], {
      package: "@cmoniq/cmoniq-other",
      enabled: true,
    })

    const again = run(["uninstall", "--json"], workspace)
    assert.equal(again.code, 0, again.stderr)
    const againReport = JSON.parse(again.stdout) as { registryRemoved: boolean; removed: string[] }
    assert.equal(againReport.registryRemoved, false)
    assert.deepEqual(againReport.removed, [])
  })

  it("ships neutral developer wording without hardcoded personal names in CLI help, req-house-style, and workflow-house-style", () => {
    const help = run(["--help"])
    assert.equal(help.code, 0, help.stderr)
    assert.doesNotMatch(help.stdout, /\bSimon\b/)
    for (const skillId of ["req-house-style", "workflow-house-style"] as const) {
      const compiledSkill = readFileSync(
        fileURLToPath(new URL(`../../skills/${skillId}/SKILL.md`, import.meta.url)),
        "utf8",
      )
      assert.doesNotMatch(compiledSkill, /\bSimon\b/)
      assert.doesNotMatch(compiledSkill, /06_agents_working_directory/)
      if (skillId === "workflow-house-style") {
        assert.doesNotMatch(compiledSkill, /05_documentation|08_devOps_projects/)
        assert.match(compiledSkill, /dependencies\[\]/)
        assert.match(compiledSkill, /reqcoon workflows/)
      }
    }
    const compiledRizzplay = JSON.parse(
      readFileSync(fileURLToPath(new URL("../../rizzplay/reqcoon.json", import.meta.url)), "utf8"),
    ) as {
      skills?: Array<{ id: string }>
      conditionalInstructions?: Array<{ id: string }>
    }
    assert.ok(compiledRizzplay.skills?.some((s) => s.id === "workflow-house-style"))
    assert.ok(compiledRizzplay.conditionalInstructions?.some((c) => c.id === "reqcoon-before-workflows-edit"))
  })
})
