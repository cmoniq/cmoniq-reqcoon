/**
 * The marks of the Cockpit: the family the machine and the human share, the conduits
 * beside each other and the contrast of the status idioms.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeReviewWorkspace } from "./review-workspace.js"

test("the machine and the human speak in one family of marks", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))

    // The automated alignment status is machine telemetry: a square LED in a
    // monospace tag with a crisp left edge.
    assert.match(html, /\.telemetry-tag \{/)
    assert.match(html, /\.telemetry-led \{/)
    assert.match(html, /\.telemetry-tag\.st-aligned \{/)

    // The human review status wears the same shape — the mark of the family —
    // and keeps its own colour and its own word.
    assert.match(html, /\.telemetry-tag, \.human-stamp, \.presence-tag, \.conduit-marker-tag, \.conduit-pen-tag \{[^}]*font-size: var\(--text-sm\)/)
    assert.match(html, /\.telemetry-tag, \.human-stamp, \.presence-tag, \.conduit-marker-tag, \.conduit-pen-tag \{[^}]*font-family: var\(--font-mono\)/)
    assert.match(html, /\.telemetry-tag, \.human-stamp, \.presence-tag, \.conduit-marker-tag, \.conduit-pen-tag \{[^}]*padding: 0 9px/)
    assert.match(html, /\.human-stamp \{[^}]*border-left: 3px solid/)
    assert.match(html, /\.human-stamp\.hr-fulfilled \{[^}]*color: var\(--stamp-fulfilled\)/)
    assert.match(html, /\.human-stamp\.hr-fulfilled \{[^}]*border-left: 3px solid var\(--stamp-fulfilled\)/)
    assert.match(html, /\.human-stamp\.hr-violated \{[^}]*color: var\(--stamp-violated\)/)
    assert.match(html, /\.human-stamp\.hr-unreviewed \{[^}]*color: var\(--text-secondary\)/)

    // The two pills of the reviews hang in the cluster of the marks, above the
    // card: the seal has no slot of its own any more.
    assert.match(html, /class="node-tags"[\s\S]{0,400}\$\{pills\}/)
    assert.ok(!html.includes("node-stamp"), "the seal must not keep a slot of its own")

    // The AI provenance is a watermark of its origin, never a status pill.
    assert.match(html, /\.provenance-mark \{/)
    assert.match(html, /class="provenance-mark"[\s\S]{0,160}AI-drafted/)

    // The client script still compiles: a stray backtick would kill the page.
    const start = html.indexOf("<script>")
    const end = html.indexOf("</script>")
    assert.doesNotThrow(() => new vm.Script(html.slice(start + "<script>".length, end)))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the conduits run beside each other: the marker of reqoncile and the pen of rattorney", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))

    // Three explicit layers: the edges of Reqcoon, the conduits of the
    // extensions, and the nodes that float above them.
    assert.match(html, /<g class="layer-edges-base">/)
    assert.match(html, /<g class="layer-conduits">/)
    assert.match(html, /<g class="layer-nodes">/)

    // The marker is a broad wash, the pen a fine line beside it.
    assert.match(html, /\.conduit-marker-flow \{[^}]*stroke: var\(--ext-reqoncile-wash\)/)
    assert.match(html, /\.conduit-pen-flow \{[^}]*stroke: var\(--ext-rattorney-line\)/)
    // The pen runs four units beside the seven units of the marker, never on it.
    assert.match(html, /class="conduit-pen-flow" transform="translate\(4,0\)"/)

    // The node surfaces are translucent: the flow stays trackable through them.
    assert.match(html, /--surface-node-translucent/)
    assert.match(html, /\.node-card \{[^}]*background: var\(--surface-node-translucent\)/)

    // Each conduit belongs to its own switch: turning one off empties its layer.
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))
    assert.match(script, /markerOn = extVisible\.reqoncile/)
    assert.match(script, /penOn = extVisible\.rattorney/)
    assert.match(script, /conduit-marker-flow/)
    assert.match(script, /conduit-pen-flow/)

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the status idioms keep their contrast on every surface they sit on", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))

    // The wash of a state is painted over the sunken surface, not over the
    // card the tag sits on: the tag keeps the same contrast wherever it is
    // shown, on a card, in a tree row or in a window.
    for (const state of ["aligned", "stale", "drifted", "unimplemented", "orphan"]) {
      assert.match(
        html,
        new RegExp(
          `\\.telemetry-tag\\.st-${state} \\{[^}]*background: linear-gradient\\(var\\(--status-${state}-bg\\), var\\(--status-${state}-bg\\)\\), var\\(--surface-sunken\\)`,
        ),
        `the ${state} telemetry tag must paint its wash over the sunken surface`,
      )
    }

    // The seal of an unreviewed requirement keeps the ink of the text:
    // grey-on-grey failed the contrast in the dark theme.
    assert.match(html, /\.human-stamp\.hr-unreviewed \{[^}]*color: var\(--text-secondary\)/)
    assert.match(html, /\.human-stamp\.hr-unreviewed \{[^}]*background: var\(--surface-sunken\)/)
    assert.match(html, /\.human-stamp\.hr-unreviewed \{[^}]*border-left: 3px solid var\(--stamp-unreviewed\)/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
