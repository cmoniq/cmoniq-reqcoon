/**
 * The selection of the Cockpit: a click on a node selects it, and the button of the card
 * opens its window.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { click, renderCockpitInDom } from "./dom.js"
import { makeReviewWorkspace } from "./review-workspace.js"
import { writeConfig } from "./write-config.js"

test("a click on a node selects it; the button of the card opens its window (WF-REQ-01)", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // The card carries a button of its own: the details of that card.
    assert.match(html, /class="[^"]*\bnode-open\b" data-kind=/)
    assert.match(html, /<button xmlns="http:\/\/www\.w3\.org\/1999\/xhtml" type="button" class="[^"]*\bnode-open\b"/)
    assert.match(script, /svg\.querySelectorAll\("\.node-open"\)\.forEach/)
    assert.match(script, /openEntityWindow\(btn\.dataset\.kind, curSystem\(\), btn\.dataset\.id\)/)

    // A click on the card lights it up and opens nothing.
    const start = script.indexOf("const selectCard = () => {")
    const body = script.slice(start, script.indexOf("};", start) + 2)
    assert.ok(start > -1, "the card must have a selection of its own")
    assert.ok(!/openEntityWindow/.test(body), "a click on the card must not open a window")
    assert.match(body, /selectedNode = \{ kind: clickedKind, id: clickedId, graphKey: clickedKey \}/)

    // The button of the card is no background of the canvas: a click on it
    // neither drags the canvas nor clears the selection.
    assert.match(script, /e\.target\.closest\("\.node-card, \.node-open, \.full-graph-btn"\)/)

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

function makeBranchingWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-selection-"))
  mkdirSync(join(dir, ".specify/intent"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/core.ts"), "export const v = 1\n")

  writeFileSync(join(dir, ".specify/intent/PRQ-SEL-001.md"), "# PRQ-SEL-001 — Primary branch\n")
  writeFileSync(join(dir, ".specify/intent/PRQ-SEL-002.md"), "# PRQ-SEL-002 — Secondary branch\n")
  writeFileSync(
    join(dir, ".specify/use-cases/UC-SEL-001.md"),
    "# UC-SEL-001 — First flow\n**Required by:** PRQ-SEL-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-SEL-002.md"),
    "# UC-SEL-002 — Sibling flow\n**Required by:** PRQ-SEL-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-SEL-003.md"),
    "# UC-SEL-003 — Other branch flow\n**Required by:** PRQ-SEL-002\n",
  )
  writeFileSync(
    join(dir, ".specify/system-requirements/sel.md"),
    `${SRQ_HEADER}` +
      `| SRQ-SEL-001 | First sibling requirement. | Test — test/core.test.ts | UC-SEL-001 | verified |\n` +
      `| SRQ-SEL-002 | Second sibling requirement. | Test — test/core.test.ts | UC-SEL-001 | verified |\n` +
      `| SRQ-SEL-003 | Sibling UC requirement. | Test — test/core.test.ts | UC-SEL-002 | verified |\n` +
      `| SRQ-SEL-004 | Other PRQ requirement. | Test — test/core.test.ts | UC-SEL-003 | verified |\n`,
  )
  writeConfig(join(dir, "alignment.json"), {
    system: { id: "sel", name: "Selection", prefix: "SEL", tracked_impl: ["src"] },
    links: [
      { srq: "SRQ-SEL-001", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
      { srq: "SRQ-SEL-002", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
      { srq: "SRQ-SEL-003", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
      { srq: "SRQ-SEL-004", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
    ],
  })
  return dir
}

function cardOf(window: Window & typeof globalThis, kind: string, id: string): Element {
  const card = window.document.querySelector(`.node-card[data-kind="${kind}"][data-id="${id}"]`)
  assert.ok(card, `card ${kind}:${id} must remain rendered on the canvas`)
  return card
}

function dimClassOf(window: Window & typeof globalThis, kind: string, id: string): "full" | "dim-near" | "dim-far" {
  const cl = cardOf(window, kind, id).classList
  const near = cl.contains("dim-near")
  const far = cl.contains("dim-far")
  assert.ok(!(near && far), `${kind}:${id} must not carry both dim-near and dim-far`)
  return near ? "dim-near" : far ? "dim-far" : "full"
}

const ALL_NODES: ReadonlyArray<readonly [string, string]> = [
  ["PRQ", "PRQ-SEL-001"],
  ["PRQ", "PRQ-SEL-002"],
  ["UC", "UC-SEL-001"],
  ["UC", "UC-SEL-002"],
  ["UC", "UC-SEL-003"],
  ["SRQ", "SRQ-SEL-001"],
  ["SRQ", "SRQ-SEL-002"],
  ["SRQ", "SRQ-SEL-003"],
  ["SRQ", "SRQ-SEL-004"],
]

test("SRQ-REQ-032: selecting a node applies 2-tier dimming while keeping all cards visible, and deselecting restores full opacity", () => {
  const dir = makeBranchingWorkspace()
  const window = renderCockpitInDom(dir)
  try {
    for (const [kind, id] of ALL_NODES) {
      assert.equal(dimClassOf(window, kind, id), "full", `initial ${kind}:${id} must be full opacity`)
      assert.equal(cardOf(window, kind, id).classList.contains("selected"), false)
    }

    // Select SRQ-SEL-001: active lineage at tier 0, same-parent sibling at dim-near, other branches at dim-far.
    click(window, cardOf(window, "SRQ", "SRQ-SEL-001"))
    assert.equal(cardOf(window, "SRQ", "SRQ-SEL-001").classList.contains("selected"), true)
    assert.equal(dimClassOf(window, "PRQ", "PRQ-SEL-001"), "full")
    assert.equal(dimClassOf(window, "UC", "UC-SEL-001"), "full")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-001"), "full")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-002"), "dim-near")
    assert.equal(dimClassOf(window, "UC", "UC-SEL-002"), "dim-far")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-003"), "dim-far")
    assert.equal(dimClassOf(window, "PRQ", "PRQ-SEL-002"), "dim-far")
    assert.equal(dimClassOf(window, "UC", "UC-SEL-003"), "dim-far")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-004"), "dim-far")

    // Clicking .node-open keeps selection intact.
    const openBtn = cardOf(window, "SRQ", "SRQ-SEL-001").querySelector(".node-open")
    assert.ok(openBtn, "card must expose .node-open detail button")
    click(window, openBtn)
    assert.equal(cardOf(window, "SRQ", "SRQ-SEL-001").classList.contains("selected"), true)

    // Select parent UC-SEL-001: ancestor PRQ + UC + both child SRQs stay full, sibling UC gets dim-near, others get dim-far.
    click(window, cardOf(window, "UC", "UC-SEL-001"))
    assert.equal(cardOf(window, "UC", "UC-SEL-001").classList.contains("selected"), true)
    assert.equal(dimClassOf(window, "PRQ", "PRQ-SEL-001"), "full")
    assert.equal(dimClassOf(window, "UC", "UC-SEL-001"), "full")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-001"), "full")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-002"), "full")
    assert.equal(dimClassOf(window, "UC", "UC-SEL-002"), "dim-near")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-003"), "dim-far")
    assert.equal(dimClassOf(window, "PRQ", "PRQ-SEL-002"), "dim-far")
    assert.equal(dimClassOf(window, "UC", "UC-SEL-003"), "dim-far")
    assert.equal(dimClassOf(window, "SRQ", "SRQ-SEL-004"), "dim-far")

    // Clicking the currently selected card again clears selection and restores all cards to full opacity.
    click(window, cardOf(window, "UC", "UC-SEL-001"))
    for (const [kind, id] of ALL_NODES) {
      assert.equal(dimClassOf(window, kind, id), "full", `deselected ${kind}:${id} must reset to full opacity`)
      assert.equal(cardOf(window, kind, id).classList.contains("selected"), false)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
