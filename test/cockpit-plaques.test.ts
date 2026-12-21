/**
 * The plaques of the Cockpit: the one of `rizzstructions` that marks the governed nodes
 * and the one of a project that separates inspecting from loading.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeProjectorWorkspace } from "./cockpit-markup.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("rizzstructions highlights governed plaques cleanly and graph cards are PRQ/EPI/UC/SRQ only", () => {
  const dir = makeProjectorWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // Option A bidirectional highlighting between Rules Bar and project plaques.
    assert.match(script, /function renderRizzRulesBar\(\)/)
    assert.match(script, /function applyRizzGraphHighlight\(\)/)
    assert.match(html, /\.sys-circle-g\.sys-rizz-match \.sys-plaque/)
    assert.match(html, /\.sys-circle-g\.sys-rizz-dim \{ opacity:/)

    // Graph cards are the tiers of the chain — VIS, PRQ, EPI, UC, SRQ — and nothing else:
    // zero IMPL/TEST/DOC graph cards and zero card scroll stickers.
    assert.match(script, /const tiers = \["VIS", "PRQ", "EPI", "UC", "SRQ"\];/)
    assert.ok(!html.includes('id="fileModeBar"'), "file tier filter bar must be removed")
    assert.ok(!html.includes("node-scroll-cue"), "scroll guides must be camera-anchored, never attached to cards")

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a project plaque separates preselect (inspect) from select (load) and keeps the view", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // Clicking a plaque preselects (inspects) it without closing the drawer;
    // the inline Load icon button or double-click loads it into the workspace and closes the drawer.
    assert.match(script, /const preselectProject = \(\) => \{/)
    assert.match(script, /inspectedSystemId = el\.dataset\.sys/)
    assert.match(script, /const selectProject = \(\) => \{/)
    assert.match(script, /selectedSystemId = el\.dataset\.sys/)
    assert.match(script, /setDrawerOpen\(false\)/)
    assert.match(script, /data-load-sys=/)
    assert.ok(
      !/const selectProject = \(\) => \{[^}]*viewMode =/.test(script),
      "the plaque must not switch the view of the reader",
    )
    assert.match(html, /aria-label="\$\{esc\("Select the project " \+ displayName\)\}"/)

    // The plaque must not open the window of the project: that window belongs
    // to the Details button of the drawer.
    assert.ok(
      !/const inspect = \(\) => openProjectWindow\(el\.dataset\.sys\)/.test(script),
      "the plaque must not open the window of the project",
    )

    // The confusing separate drive button is gone.
    assert.ok(!/sys-drive-g/.test(script), "the cryptic drive button must be gone")

    // The button of the drawer names the project it belongs to and opens its window.
    assert.match(html, /id="projectDetailsBtn"[^>]*aria-label="Details of the selected project"/)
    assert.match(script, /detailsBtn\.setAttribute\("aria-label"/)
    assert.match(script, /projectDetailsBtn"\)\?\.addEventListener\("click", \(\) => openProjectWindow\(inspectedSystemId \|\| selectedSystemId\)\)/)

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
