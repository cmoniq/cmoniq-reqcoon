/**
 * The chrome of the Cockpit: the top bar, the focus bar, the graph footer, the zoom and
 * the search field that is not there.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { renderBareCockpit, splitCockpit } from "./cockpit-markup.js"

test("the top bar replaces the forest of chips with real controls", () => {
  const html = renderBareCockpit()

  // Tree view and the view-mode switcher are removed; the graph canvas is the sole view.
  assert.doesNotMatch(html, /id="modeGraphBtn"/)
  assert.doesNotMatch(html, /id="modeTreeBtn"/)
  assert.doesNotMatch(html, /id="treePane"/)

  // The filters live directly on the canvas below the project lockup, with live
  // card counts and separate groups for alignment and the two kinds of review.
  assert.match(html, /id="canvasFilters"/)
  assert.match(html, /id="filterBar"/)
  assert.match(html, /id="filtersClearBtn"/)
  assert.match(html, /id="requirementReviewFilterBar"/)
  assert.match(html, /id="alignmentReviewFilterBar"/)
  assert.match(html, /id="aiDraftFilterBtn"/)
  assert.match(html, /id="tierFilterBar"/)

  // The projects pull-tab waits for the drawer of the next step.
  assert.match(html, /id="projectsDrawerBtn"[^>]*aria-expanded="false"/)

  // The extensions are real switches, and the theme is one compact Light / Dark switch.
  assert.match(html, /role="switch"/)
  assert.match(html, /id="extSwitchBar"/)
  assert.match(html, /id="themeToggleBtn" class="[^"]*\btheme-toggle\b" type="button" role="switch"/)

  // Left brandmark doubles as the live cockpit switcher (disabled when 0 siblings live or static).
  const leftZoneMatch = html.match(/<div class="top-zone top-zone-left">([\s\S]*?)<div class="top-zone top-zone-right">/)
  assert.ok(leftZoneMatch, "expected .top-zone-left in top bar")
  assert.match(leftZoneMatch[1]!, /class="lc-brand-switcher"/)
  assert.match(leftZoneMatch[1]!, /id="cockpitsMenuBtn" class="lc-brand-switcher-trigger"[^>]*disabled/)
  assert.match(leftZoneMatch[1]!, /id="cockpitsPopover" class="lc-popover lc-brand-switcher-popover"/)
  assert.match(html, /<dialog id="cockpitsPalette" class="lc-dialog/)
  assert.match(html, /<h2 id="cockpitsPaletteTitle" class="lc-info-dialog-title">Command palette<\/h2>/)
  assert.match(html, /<div class="lc-dialog-foot cockpits-palette-foot">/)
  assert.ok(!html.includes("cockpitsPaletteLayer"), "reqcoon command palette must use native <dialog>, not a div overlay")
  assert.match(html, /collectReqcoonPaletteActions/)
  assert.match(html, /lc-brand-switcher-row-brand/)
  assert.match(html, /\/brands\/lockup-/)
  // Live-Dot Pill (Option B) styling for the sibling count inside .lc-brand-switcher-cue,
  // visible identically at 0 siblings (zero layout jump while /api/cockpits loads) and comic-ink when open.
  assert.match(leftZoneMatch[1]!, /id="cockpitsCount" class="lc-count"[^>]*>0<\/span>/)
  assert.doesNotMatch(leftZoneMatch[1]!, /id="cockpitsCount"[^>]*\bhidden\b/)
  assert.match(html, /\.lc-brand-switcher-cue > \.lc-count \{[^}]*border-color: var\(--ink-contour\);/)
  assert.match(html, /\.lc-brand-switcher-cue > \.lc-count::before \{[^}]*background: var\(--status-aligned\);/)
  assert.doesNotMatch(html, /\.lc-brand-switcher-trigger:disabled \.lc-brand-switcher-cue \{[^}]*display:\s*none/)
  assert.doesNotMatch(html, /\.lc-brand-switcher-trigger:disabled \{[^}]*border-color:\s*transparent/)
  // Clicking/opening the switcher trigger keeps comic-ink contours on both trigger and count pill (no blue border).
  assert.match(html, /\.lc-brand-switcher-trigger\[aria-expanded="true"\]:not\(:disabled\) \{[^}]*border-color: var\(--ink-contour\);/)
  assert.doesNotMatch(html, /\.lc-brand-switcher-trigger\[aria-expanded="true"\]:not\(:disabled\) \{[^}]*border-color: var\(--accent-primary\);/)
  assert.match(html, /\.lc-brand-switcher-trigger\[aria-expanded="true"\]:not\(:disabled\) \.lc-brand-switcher-cue > \.lc-count \{[^}]*border-color: var\(--ink-contour\);/)
  assert.doesNotMatch(html, /\.lc-brand-switcher-trigger\[aria-expanded="true"\]:not\(:disabled\) \.lc-brand-switcher-cue > \.lc-count \{[^}]*border-color: var\(--accent-primary\);/)
  assert.match(html, /stripThemeQueryParam/)
  assert.match(html, /syncCockpitThemeLinks/)

  // Dark-first default with Light toggle parity and zero external Google Fonts CDN links.
  assert.match(html, /<html lang="en" data-theme="dark">/)
  assert.match(html, /reqcoon:theme/)
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/)
  assert.match(html, /@font-face \{ font-family: "Lexend"/)

  // The old chip soup is gone.
  assert.ok(!html.includes("left-header"), "the old chip header must be gone")
  assert.ok(!html.includes("mode-switch"), "the loose view-mode chips must be gone")
})

test("the focus bar is gone: Escape and the background click reset the focus", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)

  assert.ok(!html.includes("focusBar"), "the focus bar must be gone")
  assert.ok(!style.includes(".focus-bar"), "the styles of the focus bar must be gone")
  assert.ok(!html.includes("showAllNodesBtn"), "the reset button of the focus bar must be gone")
  assert.ok(!script.includes("renderFocusBar"), "the script of the focus bar must be gone")

  // The reset it carried stays reachable: Escape clears the selection ...
  assert.match(script, /if \(selectedNode\) \{\s*selectedNode = null;/)
  // ... and a click on the background of the canvas clears it too.
  assert.match(script, /!e\.target\.closest\("\.node-card, \.node-open, \.full-graph-btn"\) && selectedNode/)
})

test("the graph footer is gone: the legend lives in the info panel and the wheel scrolls", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)

  assert.ok(!html.includes("graphFooter"), "the graph footer must be gone")
  assert.ok(!style.includes(".stage-footer"), "the styles of the graph footer must be gone")
  assert.ok(!html.includes("zoomInBtn"), "the zoom buttons must be gone with the footer")
  assert.ok(!script.includes("zoomInBtn"), "the script of the zoom buttons must be gone")

  // The wheel scrolls the canvas: it moves the camera, it does not zoom.
  assert.match(script, /vp\.addEventListener\("wheel"/)
  assert.match(script, /cam\.y -= e\.deltaY/)
  assert.match(script, /cam\.x -= e\.deltaX/)

  // The legend survives inside the Main Canvas info panel - the AI draft stays visible.
  const layer = html.slice(html.indexOf('id="infoLayer"'))
  assert.match(layer, /class="[^"]*\blegend\b"/)
  assert.match(layer, /#ico-ai-drafted[\s\S]{0,60}AI-drafted/)
})

test("the cockpit carries no search field: the words of the reader filter nothing", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)

  assert.ok(!html.includes("searchInput"), "the search input must be gone")
  assert.ok(!html.includes("Search requirements"), "the label of the search field must be gone")
  assert.ok(!script.includes("searchInput"), "the handler of the search field must be gone")
  assert.ok(!script.includes("searchQuery"), "the query of the reader must be gone")
  assert.ok(!style.includes("input.search"), "the styles of the search field must be gone")

  // The info dialog names no search field any more.
  const layer = html.slice(html.indexOf('id="infoLayer"'), html.indexOf('id="toast"'))
  assert.ok(!layer.includes("Search field"), "the info dialog must not name a search field")
})

test("the cockpit supports Ctrl+scroll zoom and clamps scrolling to node bounds", () => {
  const html = renderBareCockpit()
  const { script } = splitCockpit(html)

  // The camera carries position and zoom scale, clamped inside visible node bounds.
  assert.match(script, /let cam = \{ x: 24, y: 16, scale: 1 \}/)
  assert.match(script, /function clampCameraPoint\(/)
  assert.match(script, /translate\(\$\{cam\.x\},\$\{cam\.y\}\) scale\(\$\{cam\.scale\}\)/)
  assert.match(script, /if \(e\.ctrlKey \|\| e\.metaKey\)/)

  // The drag still pulls the canvas: it pans the camera.
  assert.match(script, /cam\.x = ox \+ \(e\.clientX - sx\)/)
  assert.match(script, /cam\.y = oy \+ \(e\.clientY - sy\)/)
})
