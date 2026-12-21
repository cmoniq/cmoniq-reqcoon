import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  loadSystemManifest,
  loadWorkspaceRizzstructionsConfig,
} from "../src/index.js"

/**
 * The optional link between the two tools.
 *
 * Reqcoon and `rizzstructions` never import each other: they meet through the files of the
 * workspace registry and of the project manifests. A workspace that declares nothing stays
 * exactly as it was — the section is optional in both directions.
 * Proves TST-REQ-018 — the system requirements whose proof this suite carries.
 */

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-rizz-"))
  mkdirSync(join(dir, ".reqcoon/projects"), { recursive: true })
  return dir
}

/** The config of a project, as the JSON configs of a workspace hold it. */
const PROJECT_CONFIG = {
  system: {
    id: "alpha",
    name: "Alpha",
    prefix: "ALP",
    mode: "internal",
    root: "../../alpha-repo",
  },
  paths: {
    base: "docs/requirements",
  },
}

/** The config of a project with its own rizzstructions target. */
function projectConfig(target: string): Record<string, unknown> {
  return { ...PROJECT_CONFIG, rizzstructions: { target } }
}

test("a workspace without the rizzstructions section is not connected", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/workspace.json"), {
      workspace: {
        projects: ["alpha"]
      }
    })
    assert.equal(loadWorkspaceRizzstructionsConfig(ws), undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a workspace without a registry file at all is not connected", () => {
  const ws = workspace()
  try {
    assert.equal(loadWorkspaceRizzstructionsConfig(ws), undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the rizzstructions section of the workspace names the targets file and the studio", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/workspace.json"), {
      workspace: {
        projects: ["alpha"]
      },
      rizzstructions: {
        targets_file: "02_configs/opencode/simon-harness/.opencode/targets.json",
        ui_url: "http://127.0.0.1:4174"
      }
    })
    const config = loadWorkspaceRizzstructionsConfig(ws)
    assert.equal(config?.targetsFile, "02_configs/opencode/simon-harness/.opencode/targets.json")
    assert.equal(config?.uiUrl, "http://127.0.0.1:4174")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a rizzstructions section without a targets file connects nothing", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/workspace.json"), {
      workspace: {
        projects: ["alpha"]
      },
      rizzstructions: {
        ui_url: "http://127.0.0.1:4174"
      }
    })
    assert.equal(loadWorkspaceRizzstructionsConfig(ws), undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a project manifest without the section carries no project handbook", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.equal(manifest.rizzstructions, undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a project manifest names the project handbook that belongs to it", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), projectConfig("harness"))
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.deepEqual(manifest.rizzstructions, { target: "harness" })
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("an empty rizzstructions section leaves the project handbook id to the project", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), { ...PROJECT_CONFIG, rizzstructions: {} })
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.deepEqual(manifest.rizzstructions, {})
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
