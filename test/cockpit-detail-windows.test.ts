/**
 * The windows of the Cockpit: every entity opens one, and the review controls belong to
 * the window that holds them.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("the fixed details pane is gone: every entity opens a floating window (WF-REQ-01)", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))

    // The layer of the windows and the template of a window are always there.
    assert.match(html, /id="floatingWindowsLayer"/)
    assert.match(html, /id="floatWinTemplate"/)
    assert.match(html, /class="[^"]*\bfloat-win\b" role="dialog" aria-modal="false"/)

    // The old fixed pane is gone for good.
    assert.ok(!html.includes('id="detailsDrawer"'), "the fixed details drawer must be gone")
    assert.ok(!html.includes('id="rightBody"'), "the fixed details body must be gone")

    // The manager opens, focuses and closes a window, and knows the one in front.
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))
    assert.match(script, /function openDetailWindow\(/)
    assert.match(script, /function closeDetailWindow\(/)
    assert.match(script, /function focusDetailWindow\(/)
    assert.match(script, /function closeTopDetailWindow\(/)
    // The window is dragged by its title bar and stacked by its z-index.
    assert.match(script, /function startWindowDrag\(/)
    assert.match(script, /style\.zIndex = String\(win\.z\)/)
    // An entity that is already open comes to the front instead of opening twice.
    assert.match(script, /openWindows\.has\(spec\.key\)|openWindows\.get\(spec\.key\)/)

    // On a narrow screen the window becomes a sheet at the bottom of the viewport.
    assert.match(html, /@media \(max-width: 640px\)/)
    assert.match(html, /\.float-win \{ left: 8px !important;/)

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the review controls belong to their window, so two windows never collide", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))

    // The old global ids are gone: a second window would answer for them.
    for (const id of ["reviewNote", "markFulfilledBtn", "markViolatedBtn", "markAllFulfilledBtn"]) {
      assert.ok(!html.includes(`id="${id}"`), `the global id ${id} must not survive in a floating window`)
    }

    // The controls are scoped to the window that holds them.
    assert.match(html, /data-review-action="fulfilled"/)
    assert.match(html, /data-review-action="violated"/)
    assert.match(html, /class="[^"]*\breview-note\b"/)
    assert.match(html, /button\.closest\("\.float-win"\)/)

    // The client script still compiles: a stray backtick would kill the page.
    const start = html.indexOf("<script>")
    const end = html.indexOf("</script>")
    assert.doesNotThrow(() => new vm.Script(html.slice(start + "<script>".length, end)))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
