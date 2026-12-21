/**
 * The tree view of the Cockpit: it is gone, and it is gone cleanly.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { renderBareCockpit } from "./cockpit-markup.js"

test("the tree view is removed cleanly from the cockpit", () => {
  const html = renderBareCockpit()
  assert.doesNotMatch(html, /id="treePane"/)
  assert.doesNotMatch(html, /class="tree-row"/)
})
