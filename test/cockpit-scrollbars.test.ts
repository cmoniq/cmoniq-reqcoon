/**
 * The scroll bars of the Cockpit: they wear the theme of the Cockpit.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { renderBareCockpit, splitCockpit } from "./cockpit-markup.js"

test("the scroll bars wear the theme of the Cockpit", () => {
  const html = renderBareCockpit()
  const { style } = splitCockpit(html)
  // Firefox reads the standard scrollbar tokens; Chromium reads the ::-webkit-scrollbar rules.
  assert.match(style, /scrollbar-width: thin/)
  assert.match(style, /scrollbar-color: var\(--scrollbar-thumb\) var\(--scrollbar-track\)/)
  assert.match(style, /::-webkit-scrollbar-track \{[^}]*background: var\(--scrollbar-track\)/)
  assert.match(style, /::-webkit-scrollbar-thumb \{[^}]*background: var\(--scrollbar-thumb\)/)
  assert.match(style, /::-webkit-scrollbar-thumb:hover \{[^}]*background: var\(--scrollbar-thumb-hover\)/)
  assert.match(style, /::-webkit-scrollbar-thumb:active \{[^}]*background: var\(--scrollbar-thumb-active\)/)
})
