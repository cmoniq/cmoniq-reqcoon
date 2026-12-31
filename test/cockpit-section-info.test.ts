/**
 * The info of a section of the Cockpit: the dialog that drills down into a section of
 * the design brief.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { renderBareCockpit, splitCockpit } from "./cockpit-markup.js"

test("the section info triggers power a v1.4.0 breadcrumb drill-down dialog with live specimens and zero fake mocks (WF-REQ-01)", () => {
  const html = renderBareCockpit()
  const { style, script } = splitCockpit(html)

  // Three conceptually distinct UI sections each have an i trigger:
  // Main Canvas (#infoBtn), Projects Drawer (#projectsInfoBtn), Detail Window (.float-win-info).
  assert.match(html, /id="themeToggleBtn"[\s\S]{0,1400}id="infoBtn"/)
  assert.match(html, /id="infoBtn"[^>]*data-info-section="Main Canvas"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/)
  assert.match(html, /id="projectsInfoBtn"[^>]*data-info-section="Projects Drawer"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/)
  assert.match(html, /class="[^"]*\binfo-trigger\b[^"]*\bfloat-win-info\b"[^>]*data-info-section="Detail Window"[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"/)
  assert.match(html, /id="infoLayer"[^>]*hidden/)
  assert.match(html, /role="dialog" aria-modal="true"/)

  // Breadcrumb header starting with project name + Back control + JSON flavor registry.
  const layer = html.slice(html.indexOf('id="infoLayer"'), html.indexOf('id="toast"'))
  assert.match(layer, /id="infoBackBtn"[^>]*hidden/)
  assert.match(layer, /id="infoDialogTitle" class="[^"]*\binfo-breadcrumbs\b"/)
  assert.match(layer, /Reqcoon[\s\S]{0,160}Main Canvas/)
  assert.ok(!layer.includes("The Cockpit in names"), "the old monolithic title must be gone")
  assert.match(layer, /id="reqcoonInfoRegistry"/)
  for (const section of ["Main Canvas", "Projects Drawer", "Detail Window"]) {
    assert.ok(layer.includes(`"${section}"`), `missing section root for ${section}`)
  }

  // Two-column full-height split CSS + two-way hover highlight + zero legacy .mk-* mock CSS.
  assert.match(style, /\.lc-info-split \{/)
  assert.match(style, /\.lc-info-specimen-pane \{/)
  assert.match(style, /\.lc-specimen-stage \{/)
  assert.match(style, /\.lc-part-link \{/)
  assert.match(style, /\.is-linked-hover/)
  assert.ok(!style.includes(".mk-stage"), "legacy fake .mk-* mock CSS must be gone")
  assert.ok(!layer.includes("mk-stage"), "legacy fake .mk-* mock markup must be gone")

  // The big panel leaves the popup: the graph canvas is no longer named.
  assert.ok(!layer.includes("Graph canvas"), "the graph canvas must leave the info dialog")
  assert.ok(!layer.includes("graphViewport"), "the graph canvas must leave the info dialog")

  // Opens, drills down, and closes via section triggers, breadcrumbs, Back, scrim, and Escape.
  assert.match(script, /function renderInfoDialogView\(\)/)
  assert.match(script, /function setInfoOpen\(open, sectionName, triggerBtn\)/)
  assert.match(script, /function openInfoSection\(sectionName, triggerBtn\)/)
  assert.match(script, /getElementById\("infoBtn"\)\.addEventListener\("click"/)
  assert.match(script, /getElementById\("projectsInfoBtn"\)\?\.addEventListener\("click"/)
  assert.match(script, /getElementById\("infoBackBtn"\)\?\.addEventListener\("click"/)
  assert.match(script, /getElementById\("infoCloseBtn"\)\.addEventListener\("click"/)
})
