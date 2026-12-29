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
import { compactReportForEmbed } from "../src/ui/page/script/session.js"
import { DEMO_CONFIG } from "./demo-config.js"
import { makeReviewWorkspace } from "./review-workspace.js"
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

test("embedded report compaction round-trips cleanly and reserves cold-load shell geometry", () => {
  const dir = makeReviewWorkspace()
  try {
    const report = evaluateWorkspace(dir)
    const beforeSnapshot = JSON.stringify(report)
    const compact = compactReportForEmbed(report)
    assert.equal(JSON.stringify(report), beforeSnapshot, "compaction must not mutate the server report")

    const html = renderCockpitHtml(report)
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))
    const prefixEnd = script.indexOf("\nlet proposals = ")
    assert.ok(prefixEnd > 0, "session bootstrap must define report before proposals")
    const ctx = vm.createContext({})
    vm.runInContext(script.slice(0, prefixEnd) + "\nglobalThis.__hydratedJson = JSON.stringify(report);", ctx)
    assert.equal(ctx.__hydratedJson, beforeSnapshot)
    assert.ok(
      JSON.stringify(compact).length < beforeSnapshot.length,
      "compaction must shrink duplicated PRQ/SRQ trees",
    )

    // Cold-load stability: drawer defaults to desktop top-bar height and unpositioned canvas overlays start hidden.
    assert.match(html, /\.projects-drawer-shell \{[^}]*top: var\(--top-bar-h, 89px\);/)
    assert.match(html, /<div id="canvasWorldHeader" class="canvas-world-header" hidden>/)
    assert.match(html, /<nav id="camHud" class="lc-camera-hud cam-hud" aria-label="Camera navigation" hidden>/)

    // Canvas header expands to its content width (capped by max-width) and spaces/wraps the version chip cleanly.
    assert.match(html, /\.canvas-header \{[^}]*width: max-content;[^}]*max-width:/)
    assert.match(html, /\.canvas-lockup-host \{[^}]*flex-wrap: wrap;[^}]*gap: var\(--space-2\) var\(--space-4\);/)
    assert.match(html, /@media \(max-width: 880px\) \{[\s\S]*?\.canvas-lockup-host \{[^}]*flex-direction: column;/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
