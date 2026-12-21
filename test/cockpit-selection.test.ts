/**
 * The selection of the Cockpit: a click on a node selects it, and the button of the card
 * opens its window.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("a click on a node selects it; the button of the card opens its window", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // The card carries a button of its own: the details of that card.
    assert.match(html, /class="node-open" data-kind=/)
    assert.match(html, /<button xmlns="http:\/\/www\.w3\.org\/1999\/xhtml" type="button" class="node-open"/)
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
