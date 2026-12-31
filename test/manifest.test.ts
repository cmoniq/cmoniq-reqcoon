import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { discoverWorkspaceManifests, loadSystemManifest } from "../src/index.js"
import { writeConfig } from "./write-config.js"

/**
 * The manifest decides what the engine looks at and what it believes.
 * A wrong manifest is a wrong report — so the reading of it is pinned here.
 * Proves TST-REQ-001, TST-REQ-003 — the system requirements whose proof this suite carries.
 */

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-manifest-"))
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
    description: "The # sign stays part of this description",
  },
  paths: {
    base: "docs/requirements",
  },
  coverage: {
    tracked_impl: ["src"],
  },
}

/** The config of a project with another id, and maybe another mode. */
function projectConfig(id: string, mode = "internal"): Record<string, unknown> {
  return {
    ...PROJECT_CONFIG,
    system: { ...PROJECT_CONFIG.system, id, mode },
  }
}

test("discovers the projects of the central .reqcoon registry (WF-REQ-08)", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    writeConfig(join(ws, ".reqcoon/projects/beta.json"), projectConfig("beta"))

    const found = discoverWorkspaceManifests(ws)
    assert.equal(found.length, 2)
    assert.equal(found[0], join(ws, ".reqcoon/projects/alpha.json"))
    assert.equal(found[1], join(ws, ".reqcoon/projects/beta.json"))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("orders the projects as the workspace registry names them and appends the rest", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    writeConfig(join(ws, ".reqcoon/projects/beta.json"), projectConfig("beta"))
    writeConfig(join(ws, ".reqcoon/projects/gamma.json"), projectConfig("gamma"))
    writeConfig(join(ws, ".reqcoon/workspace.json"), {
      workspace: {
        projects: ["beta", "alpha"]
      }
    })

    const found = discoverWorkspaceManifests(ws)
    assert.deepEqual(
      found.map((p) => p.split("/").pop()),
      ["beta.json", "alpha.json", "gamma.json"],
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("keeps the mode of a project: internal owns the tree, external reads a slice", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    writeConfig(join(ws, ".reqcoon/projects/beta.json"), projectConfig("beta", "external"))

    assert.equal(loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json")).mode, "internal")
    assert.equal(loadSystemManifest(join(ws, ".reqcoon/projects/beta.json")).mode, "external")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("refuses a manifest without an id and skips links without a requirement", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/broken.json"), {
      system: {
        name: "No id"
      }
    })
    assert.throws(
      () => loadSystemManifest(join(ws, ".reqcoon/projects/broken.json")),
      /missing \[system\]\.id/,
    )

    writeConfig(join(ws, ".reqcoon/projects/partial.json"), {
      system: {
        id: "partial"
      },
      links: [
        {
          impl: ["src/a.ts"]
        },
        {
          srq: "SRQ-PAR-001",
          impl: ["src/b.ts"]
        }
      ],
      dependencies: [
        {
          kind: "uses"
        }
      ]
    })
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/partial.json"))
    assert.equal(manifest.links.length, 1)
    assert.equal(manifest.links[0]!.srq, "SRQ-PAR-001")
    assert.equal(manifest.dependencies.length, 0)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reads a multi-line array", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), {
      system: {
        id: "alpha"
      },
      links: [
        {
          srq: "SRQ-ALP-001",
          impl: ["src/core.ts", "src/extra.ts"],
          tests: ["test/core.test.ts"]
        }
      ]
    })
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.deepEqual(manifest.links[0]!.impl, ["src/core.ts", "src/extra.ts"])
    assert.deepEqual(manifest.links[0]!.tests, ["test/core.test.ts"])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("keeps a # inside a quoted string and drops a comment outside of it", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), {
      system: {
        id: "alpha",
        description: "tracks #42 requirements"
      }
    })
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.equal(manifest.description, "tracks #42 requirements")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reads the optional [tests] section of a project", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), {
      system: {
        id: "alpha",
        root: "../../alpha-repo"
      },
      tests: {
        command: "npm test",
        timeout: 120,
        cases: [
          {
            srq: "SRQ-ALP-001",
            command: "npm run test:one"
          }
        ]
      }
    })
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.ok(manifest.tests)
    assert.equal(manifest.tests.command, "npm test")
    assert.equal(manifest.tests.timeoutSeconds, 120)
    assert.equal(manifest.tests.cases.length, 1)
    assert.equal(manifest.tests.cases[0]!.srq, "SRQ-ALP-001")
    assert.equal(manifest.tests.cases[0]!.command, "npm run test:one")
    // The command runs in the project root, not in the registry directory.
    assert.equal(manifest.tests.cwd, manifest.rootDir)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a project without a [tests] section declares no functional tests", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.equal(manifest.tests, undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("keeps the reviews and the test results of a central project outside of the project", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.equal(manifest.paths.reviews, join(ws, ".reqcoon/reviews/alpha.json"))
    assert.equal(manifest.paths.testResults, join(ws, ".reqcoon/test-results/alpha.json"))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("defaults project requirement paths to .specify when [paths] is omitted", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), {
      system: {
        id: "alpha",
        root: "../../alpha-repo"
      }
    })
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.deepEqual(manifest.paths.intent, [
      join(manifest.rootDir, ".specify"),
      join(manifest.rootDir, ".specify/intent"),
    ])
    assert.deepEqual(manifest.paths.epics, [join(manifest.rootDir, ".specify/epics")])
    assert.deepEqual(manifest.paths.useCases, [join(manifest.rootDir, ".specify/use-cases")])
    assert.deepEqual(manifest.paths.requirements, [join(manifest.rootDir, ".specify/system-requirements")])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
