/**
 * The shell of the Cockpit: the client script that runs, and the markup the review flow
 * needs.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { DEMO_CONFIG } from "./demo-config.js"
import { writeConfig } from "./write-config.js"

test("the client script of the Cockpit compiles", () => {
  const dir = mkdtempSync(join(tmpdir(), "align-ui-script-"))
  try {
    writeConfig(join(dir, "alignment.json"), DEMO_CONFIG)
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const start = html.indexOf("<script>")
    const end = html.indexOf("</script>")
    assert.ok(start >= 0 && end > start, "the Cockpit must carry a client script")
    assert.doesNotThrow(() => new vm.Script(html.slice(start + "<script>".length, end)))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the Cockpit HTML carries the accessible shell the review flow needs", () => {
  const dir = mkdtempSync(join(tmpdir(), "align-ui-a11y-"))
  try {
    writeConfig(join(dir, "alignment.json"), DEMO_CONFIG)
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    assert.match(html, /role="tablist"/)
    assert.match(html, /aria-live="polite"/)
    assert.match(html, /:focus-visible/)
    assert.match(html, /prefers-reduced-motion/)
    // The keyboard reaches every interactive surface.
    const keyboardSurfaces = html.match(/role="button" tabindex="0"/g) ?? []
    assert.ok(keyboardSurfaces.length >= 2, "the projects graph and the topology graph must be reachable by keyboard")
    assert.match(html, /<button type="button" class="[^"]*\bfile-item clickable\b"/)
    assert.match(html, /<button type="button" class="[^"]*\bproj-kpi\b/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
