/**
 * The palette of the Cockpit: one token table, two themes, and no colour outside it.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { renderBareCockpit, splitCockpit, tokenTable } from "./cockpit-markup.js"

test("the palette is one token table with a Paper and an Ink theme (WF-REQ-01)", () => {
  const html = renderBareCockpit()
  const { style } = splitCockpit(html)

  assert.match(style, /\[data-theme="light"\]/)
  assert.match(style, /\[data-theme="dark"\]/)

  const table = tokenTable(style)
  // Every token the design brief names, in both themes.
  const required = [
    "--surface-base", "--surface-sunken", "--surface-panel", "--surface-raised",
    "--surface-node-translucent", "--surface-window", "--surface-ohp-glass",
    "--text-primary", "--text-secondary", "--text-muted", "--text-quiet", "--accent-on",
    "--border-subtle", "--border-strong", "--border-control", "--focus-ring-color",
    "--status-aligned", "--status-aligned-bg", "--status-aligned-border",
    "--status-stale", "--status-stale-bg", "--status-stale-border",
    "--status-drifted", "--status-drifted-bg", "--status-drifted-border",
    "--status-unimplemented", "--status-unimplemented-bg", "--status-unimplemented-border",
    "--status-orphan", "--status-orphan-bg", "--status-orphan-border",
    "--stamp-fulfilled", "--stamp-fulfilled-bg", "--stamp-violated", "--stamp-violated-bg",
    "--stamp-unreviewed",
    "--kind-system", "--kind-prq", "--kind-epi", "--kind-uc", "--kind-srq",
    "--kind-impl", "--kind-test", "--kind-doc",
    "--ext-reqoncile-wash", "--ext-reqoncile-stroke", "--ext-reqoncile-ink",
    "--ext-rattorney-ink", "--ext-rattorney-line", "--ext-rattorney-trace",
    "--ext-rizz-beam", "--ext-rizz-halo", "--ext-rizz-border", "--ext-rizz-ink",
  ]
  const dark = table.slice(table.indexOf('[data-theme="dark"]'))
  const light = table.slice(table.indexOf('[data-theme="light"]'))
  for (const token of required) {
    assert.ok(dark.includes(`${token}:`), `the Ink theme must define ${token}`)
    assert.ok(light.includes(`${token}:`), `the Paper theme must define ${token}`)
  }
})

test("not one stray colour survives outside the token table", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)
  const table = tokenTable(style)
  const sharedStart = style.indexOf("/* SHARED DESIGN SYSTEM START */")
  const sharedEnd = style.indexOf("/* SHARED DESIGN SYSTEM END */")
  const shared = sharedStart >= 0 && sharedEnd > sharedStart ? style.slice(sharedStart, sharedEnd + "/* SHARED DESIGN SYSTEM END */".length) : ""
  const outsideShared = style.replace(table, "").replace(shared, "")

  // The Tokyo-Night palette of the first version is gone for good.
  for (const hex of ["#0b0e14", "#f7768e", "#e879f9", "#7aa2f7", "#9ece6a", "#7dcfff", "#e0af68", "#bb9af7", "#eef2fb"]) {
    assert.ok(!html.toLowerCase().includes(hex), `${hex} must not survive the palette change`)
  }

  const rawColour = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g
  assert.deepEqual(outsideShared.match(rawColour) ?? [], [], "reqcoon's own style rules may only name colours through tokens")
  assert.deepEqual(script.match(rawColour) ?? [], [], "the client script may only name colours through tokens")
})
