/**
 * The keyboard of the Cockpit: a window takes the focus and the camera follows it.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("the keyboard reaches everything: a window takes the focus and the camera follows it (WF-REQ-01)", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // A window is a dialog and it can hold the focus.
    assert.match(html, /<section class="[^"]*\bfloat-win\b" role="dialog"[^>]*tabindex="-1"/)
    assert.match(html, /\[tabindex\]:focus-visible \{[^}]*var\(--focus-ring-color\)/)

    // Opening a window moves the focus into it - on both paths, the new one
    // and the one that only comes to the front.
    assert.match(script, /function moveFocusIntoWindow\(key\)/)
    assert.match(script, /win\.el\.focus\(\{ preventScroll: true \}\)/)
    assert.match(script, /function openDetailWindow\(spec\)[\s\S]{0,900}moveFocusIntoWindow\(spec\.key\)/)

    // Closing a window gives the keyboard back to where it came from. The
    // card that opened it is replaced by the re-render, so the opener is
    // looked up again by its kind and its id.
    assert.match(script, /function windowOpener\(spec\)/)
    assert.match(script, /data-kind="\' \+ spec\.kind/)
    assert.match(script, /function closeDetailWindow\(key\)[\s\S]{0,500}opener\.focus\(\{ preventScroll: true \}\)/)

    // The camera follows the focus of the keyboard: a node that is off the
    // screen is brought into it when it receives the focus. A click does not
    // move the canvas: the card would slide out from under the pointer.
    assert.match(script, /function focusNodeInView\(card\)/)
    assert.match(script, /el\.addEventListener\("focusin", \(\) => \{ if \(focusByKeyboard\) focusNodeInView\(el\); \}\)/)
    assert.match(script, /document\.addEventListener\("keydown", \(\) => \{ focusByKeyboard = true; \}, true\)/)
    assert.match(script, /document\.addEventListener\("mousedown", \(\) => \{ focusByKeyboard = false; \}, true\)/)

    // On a narrow screen the canvas keeps its room: the column grows with
    // its content and the stage asks for a definite height, because a
    // percentage height does not resolve against a min-height in Chromium.
    assert.match(html, /\.left-col \{ height: auto; min-height: 0; \}/)
    assert.match(html, /\.stage-body \{ flex: 1 0 auto; height: calc\(100dvh - var\(--top-bar-h, 52px\)\); min-height: 320px; \}/)

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
