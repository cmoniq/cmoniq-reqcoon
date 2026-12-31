/**
 * Full 4-command lifecycle tests for reqcoon: init, update, doctor --json, uninstall --purge.
 */
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const CLI = fileURLToPath(new URL("../src/cli.js", import.meta.url))

function makeMachine() {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-lifecycle-"))
  const home = join(root, "home")
  const xdgConfig = join(home, ".config")
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "",
    HOME: home,
    XDG_CONFIG_HOME: xdgConfig,
    XDG_STATE_HOME: join(home, ".local", "state"),
    CMONIQ_TOOLS_FILE: join(xdgConfig, "cmoniq", "cmoniq-tools.json"),
    CMON_LOG_DIR: join(root, "logs"),
  }
  mkdirSync(join(home, ".claude", "plugins"), { recursive: true })
  return {
    root,
    home,
    xdgConfig,
    env,
    registryPath: env.CMONIQ_TOOLS_FILE!,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

function run(env: NodeJS.ProcessEnv, args: readonly string[]) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env })
}

test("reqcoon init, doctor --json, update, and uninstall --purge obey the 4-command contract (WF-REQ-13)", () => {
  const machine = makeMachine()
  try {
    const beforeDoctor = run(machine.env, ["doctor", "--ide", "claude-code", "--json"])
    assert.equal(beforeDoctor.status, 1)
    const beforePayload = JSON.parse(beforeDoctor.stdout) as {
      command: string
      ok: boolean
      checks: Array<{ name: string; ok: boolean; remediation?: string }>
    }
    assert.equal(beforePayload.command, "doctor")
    assert.equal(beforePayload.ok, false)
    const regCheck = beforePayload.checks.find((c) => c.name === "registry")
    assert.equal(regCheck?.ok, false)
    assert.equal(regCheck?.remediation, "reqcoon init --yes")

    const preview = run(machine.env, ["init", "--ide", "claude-code", "--json"])
    assert.equal(preview.status, 0, preview.stderr)
    assert.equal(existsSync(machine.registryPath), false, "init without --yes must not write registry")

    const init = run(machine.env, ["init", "--yes", "--ide", "claude-code", "--json"])
    assert.equal(init.status, 0, init.stderr)

    const healthy = run(machine.env, ["doctor", "--ide", "claude-code", "--json"])
    assert.equal(healthy.status, 0, healthy.stderr)
    const healthyPayload = JSON.parse(healthy.stdout) as { ok: boolean }
    assert.equal(healthyPayload.ok, true)

    const update = run(machine.env, ["update", "--ide", "claude-code", "--json"])
    assert.equal(update.status, 0, update.stderr)
    const updatePayload = JSON.parse(update.stdout) as { command: string; ok: boolean }
    assert.equal(updatePayload.command, "update")
    assert.equal(updatePayload.ok, true)

    const userConfig = join(machine.xdgConfig, "reqcoon", "config.json")
    mkdirSync(join(machine.xdgConfig, "reqcoon"), { recursive: true })
    writeFileSync(userConfig, '{"ok":true}\n', "utf8")

    const refusedIde = run(machine.env, ["uninstall", "--ide", "claude-code", "--json"])
    assert.equal(refusedIde.status, 2)
    assert.match(refusedIde.stderr, /unknown flag: --ide/)

    const uninstallKeep = run(machine.env, ["uninstall", "--json"])
    assert.equal(uninstallKeep.status, 0, uninstallKeep.stderr)
    assert.equal(existsSync(userConfig), true, "uninstall without --purge must keep user config")
    const afterKeep = JSON.parse(readFileSync(machine.registryPath, "utf8")) as { tools: Record<string, unknown> }
    assert.equal(afterKeep.tools["reqcoon"], undefined)

    const uninstallPurge = run(machine.env, ["uninstall", "--purge", "--json"])
    assert.equal(uninstallPurge.status, 0, uninstallPurge.stderr)
    const purgePayload = JSON.parse(uninstallPurge.stdout) as { purged: string[] }
    assert.deepEqual(purgePayload.purged, [userConfig])
    assert.equal(existsSync(userConfig), false, "uninstall --purge must remove user config")
  } finally {
    machine.cleanup()
  }
})
