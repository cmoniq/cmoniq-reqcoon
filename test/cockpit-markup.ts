/**
 * The markup of the Cockpit, as the tests read it.
 *
 * The tests of the Cockpit all need the same three things: a rendered page, its style
 * sheet and its client script. They live in a module of their own, so that every test
 * file reads one import instead of copying the helpers.
 */

import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { DEMO_CONFIG } from "./demo-config.js"
import { writeConfig } from "./write-config.js"

/**
 * The Cockpit HTML of a bare workspace: the chrome is the same without any project.
 */
export function renderBareCockpit(): string {
  const dir = mkdtempSync(join(tmpdir(), "align-ui-palette-"))
  try {
    writeConfig(join(dir, "alignment.json"), DEMO_CONFIG)
    return renderCockpitHtml(evaluateWorkspace(dir))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** The style sheet and the client script of a rendered Cockpit. */
export function splitCockpit(html: string): { style: string; script: string } {
  const styleStart = html.indexOf("<style>")
  const styleEnd = html.indexOf("</style>")
  const scriptStart = html.indexOf("<script>")
  const scriptEnd = html.indexOf("</script>")
  assert.ok(styleStart >= 0 && styleEnd > styleStart, "the Cockpit must carry a style sheet")
  assert.ok(scriptStart >= 0 && scriptEnd > scriptStart, "the Cockpit must carry a client script")
  return {
    style: html.slice(styleStart + "<style>".length, styleEnd),
    script: html.slice(scriptStart + "<script>".length, scriptEnd),
  }
}

/** The token table: the only place in the page where a colour is written down. */
export function tokenTable(style: string): string {
  const start = style.indexOf("/* TOKEN TABLE START */")
  const end = style.indexOf("/* TOKEN TABLE END */")
  assert.ok(start >= 0 && end > start, "the palette must be marked as a token table")
  return style.slice(start, end)
}

/**
 * A workspace with the project handbook of rizzstructions connected: the projector
 * has something to project.
 */
export function makeProjectorWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "align-projector-"))
  mkdirSync(join(dir, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(dir, "harness/skills/shared-skill"), { recursive: true })
  mkdirSync(join(dir, "harness/domains/web-design/skills/design-craft"), { recursive: true })
  mkdirSync(join(dir, "harness/domains/testing/skills/test-craft"), { recursive: true })
  writeFileSync(join(dir, "harness/skills/shared-skill/SKILL.md"), "# shared skill\n")
  writeFileSync(join(dir, "harness/domains/web-design/AGENTS.md"), "# domain rules\n")
  writeFileSync(join(dir, "harness/domains/web-design/skills/design-craft/SKILL.md"), "# domain skill\n")
  writeFileSync(join(dir, "harness/domains/testing/AGENTS.md"), "# testing rules\n")
  writeFileSync(join(dir, "harness/domains/testing/skills/test-craft/SKILL.md"), "# testing skill\n")
  writeFileSync(
    join(dir, "harness/targets.json"),
    JSON.stringify(
      {
        general: {
          description: "The rules of the workspace.",
          alwaysSkills: ["shared-skill"],
          reminders: [{ id: "precise", title: "PRECISE CHANGES", enabled: true }],
        },
        domains: {
          "web-design": {
            description: "Web design principles.",
            rules: "domains/web-design/AGENTS.md",
            skills: ["design-craft"],
            conditionalInstructions: [{ id: "c1", label: "c1" }],
          },
          "testing-and-reliability": {
            description: "The craft of testing.",
            rules: "domains/testing/AGENTS.md",
            skills: ["test-craft"],
            conditionalInstructions: [],
          },
        },
        /* The target of alpha brings the domain of web design along; the domain
           of testing governs nobody in this workspace. */
        targets: {
          alpha: { domains: ["web-design"] },
        },
      },
      null,
      2,
    ),
  )
  writeConfig(join(dir, ".reqcoon/workspace.json"), {
    workspace: {
      projects: ["alpha"]
    },
    rizzstructions: {
      targets_file: "harness/targets.json",
      ui_url: "http://127.0.0.1:4174"
    }
  })
  writeConfig(join(dir, ".reqcoon/projects/alpha.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal",
      root: "."
    },
    paths: {
      base: "docs/requirements"
    }
  })
  return dir
}
