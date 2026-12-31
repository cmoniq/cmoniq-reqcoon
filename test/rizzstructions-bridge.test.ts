import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  evaluateWorkspace,
  loadProjectInstructionSet,
  loadSystemManifest,
  renderCockpitHtml,
} from "../src/index.js"

/**
 * The read-only instruction surface of Reqcoon.
 *
 * The bridge reads the registry of `rizzstructions` and checks the files it names; it
 * never writes them. A workspace that declares no `[rizzstructions]` section stays exactly
 * as it was.
 * Proves TST-REQ-018 — the system requirements whose proof this suite carries.
 */

/** The config of a project, as the JSON configs of a workspace hold it. */
const PROJECT_CONFIG = {
  system: {
    id: "alpha",
    name: "Alpha",
    prefix: "ALP",
    mode: "internal",
    root: ".",
  },
  paths: {
    base: "docs/requirements",
  },
}

/** The config of a project with another id and its own rizzstructions target. */
function projectConfig(id: string, target: string): Record<string, unknown> {
  return {
    ...PROJECT_CONFIG,
    system: { ...PROJECT_CONFIG.system, id },
    rizzstructions: { target },
  }
}

const REGISTRY = {
  general: {
    description: "Global rules for the workspace harness.",
    alwaysSkills: ["follow-project-conventions", "absent-skill"],
    reminders: [
      { id: "precise", title: "PRECISE CHANGES", enabled: true },
      { id: "retired", title: "RETIRED", enabled: false },
    ],
  },
  domains: {
    "web-design": {
      description: "Web design principles.",
      rules: "domains/web-design/AGENTS.md",
      skills: ["design-craft", "absent-domain-skill"],
      conditionalInstructions: [{ id: "c1", label: "c1" }],
    },
    "game-design": {
      description: "Game design principles.",
      skills: [],
    },
  },
  targets: {
    alpha: {
      rules: "targets/alpha/AGENTS.md",
      skills: ["known-skill", "shared-skill"],
      conditionalInstructions: [{ id: "c1", label: "c1" }],
      mcpServers: [{ name: "srv" }],
      domains: ["web-design"],
    },
    beta: {
      scopes: {
        develop: {
          rules: "targets/beta/AGENTS.md",
          skills: ["known-skill"],
          conditionalInstructions: [{ id: "c2", label: "c2" }],
        },
        use: {
          name: "redmine",
          rules: "targets/beta/USE.md",
          skills: ["shared-skill", "absent-skill"],
          conditionalInstructions: [{ id: "c3", label: "c3" }],
          mcpServers: [{ name: "srv2" }],
        },
      },
    },
  },
}

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-rizz-bridge-"))
  mkdirSync(join(dir, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(dir, "harness/targets/alpha/skills/known-skill"), { recursive: true })
  mkdirSync(join(dir, "harness/targets/beta"), { recursive: true })
  mkdirSync(join(dir, "harness/skills/shared-skill"), { recursive: true })
  mkdirSync(join(dir, "harness/skills/follow-project-conventions"), { recursive: true })
  mkdirSync(join(dir, "harness/domains/web-design/skills/design-craft"), { recursive: true })
  writeFileSync(join(dir, "harness/targets/alpha/AGENTS.md"), "# rules\n")
  writeFileSync(join(dir, "harness/targets/beta/AGENTS.md"), "# rules\n")
  writeFileSync(join(dir, "harness/targets/alpha/skills/known-skill/SKILL.md"), "# skill\n")
  writeFileSync(join(dir, "harness/skills/shared-skill/SKILL.md"), "# shared skill\n")
  writeFileSync(join(dir, "harness/skills/follow-project-conventions/SKILL.md"), "# always skill\n")
  writeFileSync(join(dir, "harness/domains/web-design/AGENTS.md"), "# domain rules\n")
  writeFileSync(join(dir, "harness/domains/web-design/skills/design-craft/SKILL.md"), "# domain skill\n")
  writeFileSync(join(dir, "harness/targets.json"), JSON.stringify(REGISTRY, null, 2))
  return dir
}

function connect(dir: string, projectId: string): void {
  writeConfig(join(dir, ".reqcoon/workspace.json"), {
    workspace: {
      projects: [projectId],
    },
    rizzstructions: {
      targets_file: "harness/targets.json",
      ui_url: "http://127.0.0.1:4174",
    },
  })
  writeConfig(join(dir, ".reqcoon/projects", `${projectId}.json`), PROJECT_CONFIG)
}

test("a workspace without the rizzstructions section carries no project handbook", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/workspace.json"), {
      workspace: {
        projects: ["alpha"]
      }
    })
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    assert.equal(loadProjectInstructionSet(ws, manifest), undefined)
    const report = evaluateWorkspace(ws)
    assert.equal(report.systems[0]!.instructionSet, undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a legacy flat target fills the develop card and has no use card", () => {
  const ws = workspace()
  try {
    connect(ws, "alpha")
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    const set = loadProjectInstructionSet(ws, manifest)
    assert.ok(set)
    assert.equal(set!.linked, true)
    assert.equal(set!.targetId, "alpha")
    assert.equal(set!.use, undefined)
    assert.equal(set!.develop!.scope, "develop")
    assert.equal(set!.develop!.rulesExists, true)
    assert.equal(set!.develop!.rulesPath, "harness/targets/alpha/AGENTS.md")
    assert.deepEqual(
      set!.develop!.skills.map((s) => s.id),
      ["known-skill", "shared-skill"],
    )
    assert.equal(set!.develop!.skills.every((s) => s.exists), true)
    assert.equal(set!.develop!.instructionCount, 1)
    assert.equal(set!.develop!.mcpServerCount, 1)
    assert.deepEqual(set!.missingFiles, [])
    assert.equal(set!.uiUrl, "http://127.0.0.1:4174/#target=alpha")
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a scoped target fills both cards and names the files that are missing", () => {
  const ws = workspace()
  try {
    connect(ws, "beta")
    writeConfig(join(ws, ".reqcoon/projects/beta.json"), projectConfig("beta", "beta"))
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/beta.json"))
    const set = loadProjectInstructionSet(ws, manifest)
    assert.ok(set)
    assert.equal(set!.linked, true)
    assert.equal(set!.develop!.scope, "develop")
    assert.equal(set!.develop!.rulesExists, true)
    assert.deepEqual(
      set!.develop!.skills.map((s) => s.id),
      ["known-skill"],
    )
    assert.equal(set!.use!.scope, "use")
    assert.equal(set!.use!.rulesExists, false)
    assert.equal(set!.use!.instructionCount, 1)
    assert.equal(set!.use!.mcpServerCount, 1)
    assert.deepEqual(
      set!.use!.skills.map((s) => s.id),
      ["shared-skill", "absent-skill"],
    )
    assert.equal(set!.use!.skills[0]!.exists, true)
    assert.equal(set!.use!.skills[1]!.exists, false)
    assert.ok(set!.missingFiles.includes("harness/targets/beta/skills/absent-skill/SKILL.md"))
    assert.ok(set!.missingFiles.includes("harness/targets/beta/USE.md"))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a project that names no project handbook is not linked", () => {
  const ws = workspace()
  try {
    connect(ws, "alpha")
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), projectConfig("alpha", "ghost"))
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    const set = loadProjectInstructionSet(ws, manifest)
    assert.ok(set)
    assert.equal(set!.linked, false)
    assert.equal(set!.targetId, "ghost")
    assert.equal(set!.develop, undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the Cockpit shows the project handbook with both scope cards and the studio link", () => {
  const ws = workspace()
  try {
    connect(ws, "beta")
    writeConfig(join(ws, ".reqcoon/projects/beta.json"), projectConfig("beta", "beta"))
    const report = evaluateWorkspace(ws)
    const html = renderCockpitHtml(report)
    assert.match(html, /Develop \(Work ON\)/)
    assert.match(html, /Use \(Usage manual\)/)
    assert.match(html, /Edit in Rizzstructions/)
    assert.match(html, /"instructionSet":/)
    assert.match(html, /#target=beta/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a named scope carries its name: the card knows the phrase that reaches it", () => {
  const ws = workspace()
  try {
    connect(ws, "beta")
    writeConfig(join(ws, ".reqcoon/projects/beta.json"), projectConfig("beta", "beta"))
    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/beta.json"))
    const report = loadProjectInstructionSet(ws, manifest)
    // The shared type does not name the scope; the bridge carries it, so the card can show
    // the phrase that reaches it.
    assert.equal((report?.use as { name?: string } | undefined)?.name, "redmine")

    const html = renderCockpitHtml(evaluateWorkspace(ws))
    // The card is drawn by the client-side script, so the phrase is not in the static markup:
    // what the page proves is that the script builds it from the project handbook and the scope name, and
    // that the name reaches the browser in the embedded report.
    assert.match(html, /Reach it with/)
    assert.match(html, /use \$\{esc\(targetId\)\} \$\{esc\(scope\.name\)\}/)
    assert.match(html, /"name":"redmine"/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("reading the project handbook never writes to the registry of rizzstructions", () => {
  const ws = workspace()
  try {
    connect(ws, "alpha")
    const registry = join(ws, "harness/targets.json")
    const before = readFileSync(registry, "utf8")
    const beforeStat = statSync(registry).mtimeMs

    const manifest = loadSystemManifest(join(ws, ".reqcoon/projects/alpha.json"))
    loadProjectInstructionSet(ws, manifest)
    evaluateWorkspace(ws)
    renderCockpitHtml(evaluateWorkspace(ws))

    assert.equal(readFileSync(registry, "utf8"), before)
    assert.equal(statSync(registry).mtimeMs, beforeStat)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the workspace instructions read the always-on layer and the domains", () => {
  const ws = workspace()
  try {
    connect(ws, "alpha")
    const instructions = evaluateWorkspace(ws).workspaceInstructions
    assert.ok(instructions)

    assert.equal(instructions!.uiUrl, "http://127.0.0.1:4174")
    assert.equal(instructions!.general?.description, "Global rules for the workspace harness.")
    assert.deepEqual(
      instructions!.general?.alwaysSkills.map((s) => s.id),
      ["follow-project-conventions", "absent-skill"],
    )
    assert.equal(instructions!.general?.alwaysSkills[0]!.exists, true)
    assert.equal(instructions!.general?.alwaysSkills[1]!.exists, false)
    assert.equal(instructions!.general?.reminderCount, 2)
    assert.equal(instructions!.general?.enabledReminderCount, 1)

    assert.deepEqual(
      instructions!.domains.map((d) => d.id),
      ["web-design", "game-design"],
    )
    const web = instructions!.domains[0]!
    assert.equal(web.description, "Web design principles.")
    assert.equal(web.rulesPath, "harness/domains/web-design/AGENTS.md")
    assert.equal(web.rulesExists, true)
    assert.equal(web.instructionCount, 1)
    assert.equal(web.uiUrl, "http://127.0.0.1:4174/#domain=web-design")
    assert.deepEqual(
      web.skills.map((s) => s.id),
      ["design-craft", "absent-domain-skill"],
    )
    assert.equal(web.skills[0]!.exists, true)
    assert.equal(web.skills[1]!.exists, false)
    // The skill that is not on disk is named, so the reader knows what is missing.
    assert.ok(web.missingFiles.includes("harness/skills/absent-domain-skill/SKILL.md"))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a domain knows the projects that bring it along", () => {
  const ws = workspace()
  try {
    connect(ws, "alpha")
    const instructions = evaluateWorkspace(ws).workspaceInstructions
    assert.ok(instructions)

    const web = instructions!.domains.find((d) => d.id === "web-design")
    assert.ok(web)
    assert.deepEqual(web!.usedByProjects, ["alpha"])

    // A domain that no project handbook carries is not worn by anyone.
    const game = instructions!.domains.find((d) => d.id === "game-design")
    assert.ok(game)
    assert.deepEqual(game!.usedByProjects, [])
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the Cockpit shows the workspace instructions and the domains of a project", () => {
  const ws = workspace()
  try {
    connect(ws, "alpha")
    const html = renderCockpitHtml(evaluateWorkspace(ws))
    assert.match(html, /"workspaceInstructions":/)
    // The docked rules bar above the graph is the region of the workspace instructions.
    assert.match(html, /<div id="rizzRulesBar"[^>]*aria-label="Workspace instructions \(rizzstructions\)"/)
    // The card of a domain links into the studio, and the project names its domains.
    assert.match(html, /#domain=web-design/)
    assert.match(html, /"domains":\["web-design"\]/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a workspace without the rizzstructions section carries no workspace instructions", () => {
  const ws = workspace()
  try {
    writeConfig(join(ws, ".reqcoon/workspace.json"), {
      workspace: {
        projects: ["alpha"]
      }
    })
    writeConfig(join(ws, ".reqcoon/projects/alpha.json"), PROJECT_CONFIG)
    const report = evaluateWorkspace(ws)
    assert.equal(report.workspaceInstructions, undefined)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
