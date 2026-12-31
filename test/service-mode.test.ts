import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  evaluateWorkspace,
  loadSystemManifest,
  loadWorkspaceRattorneyConfig,
  STATE_DIR_ENV,
} from "../src/index.js"
import { startTestCockpit } from "./cockpit-fixture.js"

test("the cockpit answers for its own health, without reading the workspace", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-health-"))
  try {
    const server = await startTestCockpit(dir)
    try {
      const response = await fetch(`${server.url}/healthz`)
      assert.equal(response.status, 200)
      assert.deepEqual(await response.json(), { ok: true, service: "reqcoon" })
    } finally {
      await server.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the environment names the service of rattorney and its read-only access", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-rattorney-service-"))
  try {
    // A workspace without a file of its own: the environment alone connects it.
    const config = loadWorkspaceRattorneyConfig(dir, {
      REQCOON_RATTORNEY_URL: "http://127.0.0.1:8787",
      REQCOON_RATTORNEY_READ_TOKEN: "the-read-only-access",
    })
    assert.equal(config?.serviceUrl, "http://127.0.0.1:8787")
    assert.equal(config?.readToken, "the-read-only-access")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a workspace without the service is not connected to rattorney", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-rattorney-service-"))
  try {
    // A service without an access is no service: the access is what the read carries.
    assert.equal(loadWorkspaceRattorneyConfig(dir, { REQCOON_RATTORNEY_URL: "http://127.0.0.1:8787" }), undefined)
    assert.equal(loadWorkspaceRattorneyConfig(dir, { REQCOON_RATTORNEY_READ_TOKEN: "the-access" }), undefined)
    assert.equal(loadWorkspaceRattorneyConfig(dir, {}), undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the writable state of a workspace can live outside it", () => {
  const workspace = mkdtempSync(join(tmpdir(), "reqcoon-state-workspace-"))
  const state = mkdtempSync(join(tmpdir(), "reqcoon-state-dir-"))
  try {
    const manifestDir = join(workspace, ".reqcoon", "projects")
    mkdirSync(manifestDir, { recursive: true })
    const manifestPath = join(manifestDir, "demo.json")
    writeConfig(manifestPath, { system: { id: "demo", root: "../../demo" } })

    const inside = loadSystemManifest(manifestPath)
    assert.equal(inside.paths.reviews, join(workspace, ".reqcoon", "reviews", "demo.json"))

    // The remote server mounts the workspace read-only: the state directory names where the
    // cockpit may write.
    process.env[STATE_DIR_ENV] = state
    try {
      const outside = loadSystemManifest(manifestPath)
      assert.equal(outside.paths.testResults, join(state, "test-results", "demo.json"))
      assert.equal(outside.paths.reviews, join(state, "reviews", "demo.json"))
    } finally {
      delete process.env[STATE_DIR_ENV]
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true })
    rmSync(state, { recursive: true, force: true })
  }
})

test("the cockpit evaluates the manifests it is given and no other", () => {
  const workspace = mkdtempSync(join(tmpdir(), "reqcoon-manifests-"))
  try {
    const manifestDir = join(workspace, ".reqcoon", "projects")
    mkdirSync(manifestDir, { recursive: true })
    const board = join(manifestDir, "board.json")
    writeConfig(board, { system: { id: "board", root: "../../board" } })
    const other = join(manifestDir, "other.json")
    writeConfig(other, { system: { id: "other", root: "../../other" } })

    const all = evaluateWorkspace(workspace)
    assert.deepEqual(
      all.systems.map((system) => system.id).sort(),
      ["board", "other"],
    )

    // The remote server runs one project: the cockpit is told which manifest that is.
    const one = evaluateWorkspace(workspace, [board])
    assert.deepEqual(
      one.systems.map((system) => system.id),
      ["board"],
    )
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})
