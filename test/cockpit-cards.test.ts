/**
 * The cards of the graph: the kind a card carries, the status tags it holds and the click
 * that opens its window.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { makeReviewWorkspace } from "./review-workspace.js"
import { renderBareCockpit, splitCockpit } from "./cockpit-markup.js"

test("the card tells its kind without a badge: the style of the card carries the kind", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)

  assert.ok(!html.includes("node-kind-pill"), "the kind badge must be gone")
  assert.ok(!style.includes(".node-kind-pill"), "the styles of the kind badge must be gone")

  // The kind class wears the card itself: its border, its ground and its stripe.
  assert.match(script, /\$\{cls\} \$\{kindClass\(n\.kind\)\}/)
  assert.match(style, /\.node-card\[class\*="kind-"\]\s*\{[^}]*border-color/)
  assert.match(style, /\.node-card\[class\*="kind-"\]\s*\{[^}]*background:/)
  assert.match(style, /\.node-stripe \{[^}]*width: 6px/)
})

test("the status tags live inside the inspection stub and schematic chains link cards cleanly", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)

  // Status & review tags are integrated cleanly inside the card's perforated stub.
  assert.match(script, /class="node-stub"/)
  assert.match(script, /class="node-tags"/)
  assert.match(style, /\.node-tags \{[^}]*display: flex/)

  // The tags keep the shared monospace token across every surface.
  assert.match(style, /\.telemetry-tag, \.human-stamp, \.presence-tag, \.conduit-marker-tag, \.conduit-pen-tag \{[^}]*font-size: var\(--text-sm\)/)
  assert.match(style, /\.telemetry-tag, \.human-stamp, \.presence-tag, \.conduit-marker-tag, \.conduit-pen-tag \{[^}]*font-family: var\(--font-mono\)/)

  // Clean zero-crossing schematic connectors link parent outPortOf(a) to child portOf(b).
  assert.match(script, /function portOf\(node\)/)
  assert.match(script, /function outPortOf\(node\)/)
  assert.match(script, /outPortOf\(a\)/)
  assert.match(script, /portOf\(b\)/)
  assert.match(script, /function schematicEdgePath\(a, b\)/)
})
