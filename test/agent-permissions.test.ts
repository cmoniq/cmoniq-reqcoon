import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { readCmoniqToolsRegistry } from "@cmoniq/cmoniq-config"
import { registerReqcoonPermissions } from "../src/core/agent-permissions.js"

/**
 * The entry of reqcoon in the registry of the tools of the machine.
 *
 * The entry names the permissions an agent needs to use reqcoon, so that the plan of the
 * settings of the agent reads them from the tool that needs them. The record touches nothing
 * else: every other field of the entry and every other tool of the registry stay as they are.
 */

/** A machine of its own: a home, a config folder and a registry of the tools. */
function newMachine(): { root: string; registryPath: string } {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-registry-"))
  const registryPath = join(root, "cmoniq", "cmoniq-tools.json")
  mkdirSync(join(root, "home"), { recursive: true })
  return { root, registryPath }
}

/** Write a registry of the tools of the machine. */
function writeRegistry(registryPath: string, tools: Record<string, unknown>): void {
  mkdirSync(dirname(registryPath), { recursive: true })
  writeFileSync(registryPath, JSON.stringify({ version: 1, tools }), "utf8")
}

test("the entry of reqcoon names the permissions an agent needs", () => {
  const machine = newMachine()
  try {
    writeRegistry(machine.registryPath, { reqcoon: { governedBy: "rizzstructions" } })

    assert.equal(registerReqcoonPermissions({}, machine.registryPath), true)

    const entry = readCmoniqToolsRegistry(machine.registryPath).tools["reqcoon"]!
    assert.deepEqual(entry.agentPermissions, [{ kind: "mcp", resource: "reqcoon/*", effect: "allow" }])
    assert.equal(entry.governedBy, "rizzstructions", "the governor stays")
  } finally {
    rmSync(machine.root, { recursive: true, force: true })
  }
})

test("an entry that already names the permissions is not written again", () => {
  const machine = newMachine()
  try {
    writeRegistry(machine.registryPath, {
      reqcoon: { agentPermissions: [{ kind: "mcp", resource: "reqcoon/*", effect: "allow" }] },
    })
    const before = readFileSync(machine.registryPath, "utf8")

    assert.equal(registerReqcoonPermissions({}, machine.registryPath), false)
    assert.equal(readFileSync(machine.registryPath, "utf8"), before, "the registry was written again")
  } finally {
    rmSync(machine.root, { recursive: true, force: true })
  }
})

test("a registry without an entry of reqcoon is left alone", () => {
  const machine = newMachine()
  try {
    writeRegistry(machine.registryPath, { rizzstructions: { package: "@cmoniq/cmoniq-rizzstructions" } })
    const before = readFileSync(machine.registryPath, "utf8")

    assert.equal(registerReqcoonPermissions({}, machine.registryPath), false)
    assert.equal(readFileSync(machine.registryPath, "utf8"), before, "the registry was written again")
  } finally {
    rmSync(machine.root, { recursive: true, force: true })
  }
})
