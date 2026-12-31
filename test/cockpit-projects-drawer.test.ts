/**
 * The projects drawer of the Cockpit and the rules bar of `rizzstructions` that docks
 * above the graph.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeProjectorWorkspace } from "./cockpit-markup.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("the projects drawer hangs from the top edge and docks the rizzstructions rules bar cleanly above the graph (WF-REQ-01)", () => {
  const dir = makeProjectorWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))

    // The drawer is centred via inset/auto-margin without fighting .lc-drawer-shell.edge-top transforms,
    // and enforces >= 44px pull-tab touch height only on coarse touch pointers (keeping IDE side panes compact).
    assert.match(html, /id="projectsDrawer"/)
    assert.match(html, /min\(96vw, 1560px\)/)
    assert.match(html, /\.projects-drawer-shell \{[^}]*left: 0; right: 0; margin-inline: auto;/)
    assert.match(html, /@media \(pointer: coarse\) \{[\s\S]*?\.lc-drawer-shell\.edge-top \.projects-tab \{[^}]*min-height: 44px;/)
    assert.match(html, /id="drawerBackdrop"/)
    assert.match(html, /id="projectsDrawerBtn"[^>]*aria-expanded="false"/)

    // The docked Rules Bar sits cleanly above .drawer-body without overlapping the graph.
    assert.match(html, /id="rizzRulesBar"/)
    const barStart = html.indexOf('id="rizzRulesBar"')
    const paneStart = html.indexOf('id="systemsPane"')
    assert.ok(barStart > 0 && paneStart > barStart, "the rules bar must sit above the projects graph")
    assert.ok(!html.includes('id="ohpLayer"'), "old OHP beam overlay must be removed")
    assert.ok(!html.includes('id="ohpBeamsSvg"'), "old OHP spotlight cones must be removed")
    assert.ok(!html.includes('id="workspaceInstructions"'), "duplicate sidebar accordion must be removed")

    // General layer button, craft-domain chips, plaque pips, and contextual inspector ledger.
    assert.match(html, /rizz-general-btn/)
    assert.match(html, /rizz-domain-chip/)
    assert.match(html, /sys-rizz-pip/)
    assert.match(html, /strip-rizz/)

    // One control for rizzstructions: the switch in the top bar.
    assert.ok(!html.includes('id="ohpToggleBtn"'), "the drawer must not carry a second rizzstructions switch")
    assert.match(html, /\.top-bar \{[^}]*z-index: 90/)
    assert.match(html, /--top-bar-h/)

    // Domain chips keep accessible target sizing (28px desktop/IDE pane, 44px on coarse touch pointers in projects/reqcoon.css).
    assert.match(html, /\.lc-domain-chip \{[^}]*min-height: 28px;/)
    const coarseMedia = Array.from(html.matchAll(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/g), (m) => m[1]).join("\n")
    assert.match(coarseMedia, /\.lc-domain-chip[^{}]*\{[^}]*min-height: 44px;[^}]*min-width: 44px;/)

    // The client script still compiles: a stray backtick would kill the page.
    const start = html.indexOf("<script>")
    const end = html.indexOf("</script>")
    assert.doesNotThrow(() => new vm.Script(html.slice(start + "<script>".length, end)))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a workspace without rizzstructions has no rules bar at all", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    // The drawer is always there: the requirements need a way to the projects.
    assert.match(html, /id="projectsDrawer"/)
    // The rules bar only exists where rizzstructions is connected.
    assert.ok(!html.includes('id="rizzRulesBar"'), "a standalone workspace must have no rules bar")
    assert.ok(!html.includes('id="ohpToggleBtn"'), "a standalone workspace must have no projector switch")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
