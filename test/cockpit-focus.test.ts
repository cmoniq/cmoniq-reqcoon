/**
 * The focus of the Cockpit: it dims the other nodes in two tiers without hiding them.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("the focus dims other nodes in two tiers without hiding them, and clear-focus stands in the corner", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // Selecting a card keeps siblings & other branches on canvas and applies two-tier transparency:
    // tier 1 (dim-near) for children of the same parent, tier 2 (dim-far) for other parents & branches.
    assert.match(script, /const dimTierOf = new Map\(\);/)
    assert.match(script, /activeParent && parentOf\.get\(k\) === activeParent/)
    assert.match(html, /\.lc-card-ticket\.is-dim-near \{ opacity:/)
    assert.match(html, /\.lc-card-ticket\.is-dim-far \{ opacity:/)

    // Camera directional scroll overlay (direction-only, zero card names) + non-overlapping detail windows.
    assert.match(html, /id="camOverlay" class="cam-overlay"/)
    assert.match(script, /function renderCamOverlay\(\)/)
    assert.match(script, /function scrollNeighborsFor\(model, key\)/)
    assert.match(script, /function placeDetailWindow\(win, spec\)/)
    assert.ok(!html.includes("strip-conns"), "redundant strip-conns block must be removed")

    // Selecting a card reorganizes the lineage smoothly in place without jumping the camera.
    assert.match(script, /renderChainGraph\(false\)/)
    assert.match(script, /function focusGraphStart\(\) \{/)

    // The way back: a button over the canvas, shown while the focus lasts.
    assert.match(html, /id="fullGraphBtn" class="[^"]*\bfull-graph-btn\b" type="button" hidden/)
    assert.match(script, /fullBtn\.hidden = !graph\.isFocused/)
    assert.match(script, /getElementById\("fullGraphBtn"\)\.addEventListener\("click", \(\) => \{[\s\S]{0,120}selectedNode = null/)
    assert.match(script, /renderAll\(true\)/)

    // The button is no background of the canvas: a click on it neither drags
    // the canvas nor clears the selection by accident.
    assert.match(script, /e\.target\.closest\("\.node-card, \.node-open, \.full-graph-btn"\)/)

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
