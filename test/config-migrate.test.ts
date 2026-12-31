import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { discoverWorkspaceManifests, migrateConfigs, parseLegacyToml } from "../src/index.js"
import { LegacyConfigError } from "../src/core/config/read-config.js"
import { runCli } from "./cli-helpers.js"

/**
 * The migration of the configs of the past.
 *
 * The tool reads the configs of a workspace as JSON. A workspace that still carries the
 * TOML files of the past is refused by every command — the file that is there is not the
 * config the tool reads — and the migration is the way out of that state.
 * Proves TST-REQ-001, TST-REQ-003 — the system requirements whose proof this suite carries.
 */

const LEGACY_WORKSPACE = `[workspace]
projects = ["alpha"]

[rizzstructions]
targets_file = "harness/targets.json"
`

const LEGACY_MANIFEST = `[system]
id = "alpha"
name = "Alpha"
prefix = "ALP"
mode = "internal"

[[links]]
srq = "SRQ-ALP-001"
impl = ["src/a.ts"]
`

/** A workspace that still carries the configs of the past. */
function legacyWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-migrate-"))
  mkdirSync(join(dir, ".reqcoon/projects"), { recursive: true })
  writeFileSync(join(dir, ".reqcoon/workspace.toml"), LEGACY_WORKSPACE)
  writeFileSync(join(dir, ".reqcoon/projects/alpha.toml"), LEGACY_MANIFEST)
  return dir
}

test("the reader of the configs of the past reads the TOML of a registration (WF-REQ-08)", () => {
  const parsed = parseLegacyToml(LEGACY_MANIFEST)
  const system = parsed.system as Record<string, unknown>
  assert.equal(system.id, "alpha")
  assert.equal(system.prefix, "ALP")
  const links = parsed.links as Array<Record<string, unknown>>
  assert.equal(links.length, 1)
  assert.equal(links[0]!.srq, "SRQ-ALP-001")
})

test("the migration writes nothing until it is told to apply", () => {
  const ws = legacyWorkspace()
  try {
    const outcome = migrateConfigs(ws, { apply: false })
    assert.equal(outcome.migrated.length, 2)
    assert.equal(existsSync(join(ws, ".reqcoon/workspace.json")), false)
    assert.equal(existsSync(join(ws, ".reqcoon/projects/alpha.json")), false)
    assert.equal(existsSync(join(ws, ".reqcoon/workspace.toml")), true)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the migration writes the JSON configs and removes the TOML files of the past", () => {
  const ws = legacyWorkspace()
  try {
    const outcome = migrateConfigs(ws, { apply: true })
    assert.equal(outcome.migrated.length, 2)
    assert.equal(existsSync(join(ws, ".reqcoon/workspace.toml")), false)
    assert.equal(existsSync(join(ws, ".reqcoon/projects/alpha.toml")), false)

    const workspace = JSON.parse(readFileSync(join(ws, ".reqcoon/workspace.json"), "utf8")) as {
      workspace: { projects: string[] }
    }
    assert.deepEqual(workspace.workspace.projects, ["alpha"])

    const manifest = JSON.parse(readFileSync(join(ws, ".reqcoon/projects/alpha.json"), "utf8")) as {
      system: { id: string }
    }
    assert.equal(manifest.system.id, "alpha")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a workspace that still carries a TOML config is refused, and the refusal names the way out", () => {
  const ws = legacyWorkspace()
  try {
    assert.throws(
      () => discoverWorkspaceManifests(ws),
      (error: unknown) => {
        assert.ok(error instanceof LegacyConfigError)
        assert.match(error.message, /^REFUSED:/)
        assert.match(error.message, /reqcoon config migrate --apply/)
        return true
      },
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the command of the migration names the files it would write, and writes nothing", async () => {
  const ws = legacyWorkspace()
  try {
    const result = await runCli(["config", "migrate", "--root", ws, "--json"])
    assert.equal(result.code, 0, result.stderr)
    const output = JSON.parse(result.stdout) as {
      applied: boolean
      migrated: Array<{ legacy: string; json: string }>
    }
    assert.equal(output.applied, false)
    assert.equal(output.migrated.length, 2)
    assert.equal(existsSync(join(ws, ".reqcoon/workspace.json")), false)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the command of the migration writes the JSON configs when it is told to apply", async () => {
  const ws = legacyWorkspace()
  try {
    const result = await runCli(["config", "migrate", "--root", ws, "--apply", "--json"])
    assert.equal(result.code, 0, result.stderr)
    const output = JSON.parse(result.stdout) as { applied: boolean }
    assert.equal(output.applied, true)
    assert.equal(existsSync(join(ws, ".reqcoon/workspace.json")), true)
    assert.equal(existsSync(join(ws, ".reqcoon/projects/alpha.json")), true)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
