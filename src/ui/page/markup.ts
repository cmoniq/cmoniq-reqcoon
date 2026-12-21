import { buildInfoGalleryHtml } from "../info-gallery.js"
import { buildBrandLockupsTemplatesHtml, buildBrandMarksSpriteHtml } from "./brand-marks.js"

/**
 * The markup of the body: the SVG icon sprite, the frame, the canvas,
 * the edge-attached Projects drawer, floating windows, section-scoped Info
 * Dialogs, and the toast.
 *
 * The parts that the client script fills are empty here, and the parts that
 * depend on the server are decided by the two flags: the live mode and the
 * projector of the workspace.
 */

/**
 * The opening of a zone of the page.
 *
 * A zone that reqflect knows is wrapped in its element, so that the chip of the
 * requirement sits in the zone. A page without reqflect has no zone that is wrapped,
 * and it is the page of today, byte for byte (SRQ-RFL-003).
 */
function zoneOpen(zone: string, zones: Readonly<Record<string, string>>): string {
  const ref = zones[zone]
  return ref ? `<reqflect-srq ref="${ref}">` : ""
}

/** The closing of a zone of the page. */
function zoneClose(zone: string, zones: Readonly<Record<string, string>>): string {
  return zones[zone] ? "</reqflect-srq>" : ""
}

const LC_ICON_SPRITE = `<svg id="lc-icon-sprite" xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="display:none;position:absolute;width:0;height:0;overflow:hidden;" hidden aria-hidden="true">
  <!-- Automated Agent States (Circular / Organic family) -->
  <symbol id="ico-st-aligned" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M5.2 8.2 7.2 10.2 11 6"/></symbol>
  <symbol id="ico-st-stale" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.5 1.8"/></symbol>
  <symbol id="ico-st-drifted" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6"/><path d="M5.7 5.7 10.3 10.3M10.3 5.7 5.7 10.3"/></symbol>
  <symbol id="ico-st-planned" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8" cy="8" r="6" stroke-dasharray="2.4 2.2"/></symbol>
  <symbol id="ico-st-unlinked" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.4 9.6 4.9 11.1a2.4 2.4 0 1 1-3.4-3.4l1.5-1.5"/><path d="M9.6 6.4l1.5-1.5a2.4 2.4 0 1 1 3.4 3.4L13 9.8"/><path d="M5.5 5.5 10.5 10.5"/></symbol>
  <symbol id="ico-ai-drafted" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"><path d="M8 1.8 9.6 6.4 14.2 8 9.6 9.6 8 14.2 6.4 9.6 1.8 8 6.4 6.4Z"/></symbol>

  <!-- Human Review Decisions (Squared Stamp / Seal family) -->
  <symbol id="ico-hr-fulfilled" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4"/><path d="M5.2 8.2 7.2 10.2 11 6"/></symbol>
  <symbol id="ico-hr-violated" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4"/><path d="M5.6 5.6 10.4 10.4M10.4 5.6 5.6 10.4"/></symbol>
  <symbol id="ico-hr-unreviewed" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4" stroke-dasharray="2.4 2.1"/><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/></symbol>
  <symbol id="ico-hr-unavailable" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.4"/><path d="M4.6 11.4 11.4 4.6"/></symbol>

  <!-- Disk Presence (Diamond family) -->
  <symbol id="ico-disk-present" viewBox="0 0 16 16" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><polygon points="8,2 14,8 8,14 2,8"/></symbol>
  <symbol id="ico-disk-missing" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="8,2 14,8 8,14 2,8" stroke-dasharray="2.6 2"/><path d="M6.2 6.2 9.8 9.8M9.8 6.2 6.2 9.8"/></symbol>

  <!-- Directional Drawer Chevrons -->
  <symbol id="ico-chev-down" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5.5 8 10.2 12.5 5.5"/></symbol>
  <symbol id="ico-chev-left" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 3.5 5.8 8 10.5 12.5"/></symbol>
  <symbol id="ico-chev-right" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 3.5 10.2 8 5.5 12.5"/></symbol>
  <!-- Project Brand Marks (synced from 05_documentation/00_site/static/img/brand-marks/) -->
${buildBrandMarksSpriteHtml()}
</svg>`

export function pageMarkup(
  liveMode: boolean,
  ohpAvailable: boolean,
  zones: Readonly<Record<string, string>> = {},
): string {
  return `${LC_ICON_SPRITE}
${buildBrandLockupsTemplatesHtml()}
<div class="app-shell">
  <!-- LEFT SIDE: the Reqcoon topology -->
  <section class="left-col">
    <header class="top-bar">
      <div class="top-zone top-zone-left">
        <div class="brand-cluster">
          <h1 class="brand" aria-label="Reqcoon"><svg class="brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><polygon class="bm-ear" points="5,13 8,4 14,9" /><polygon class="bm-ear" points="27,13 24,4 18,9" /><polygon class="bm-face" points="5,14 9,9 23,9 27,14 25,23 16,28 7,23" /><polygon class="bm-mask" points="6,15 14,14 14,20 8,20" /><polygon class="bm-mask" points="26,15 18,14 18,20 24,20" /><circle class="bm-eye" cx="11" cy="17" r="1.5" /><circle class="bm-eye" cx="21" cy="17" r="1.5" /><polygon class="bm-nose" points="14,22 18,22 16,25" /></svg><span class="brand-word" aria-label="Reqcoon"><span class="brand-word-a">Req</span><span class="brand-word-b">c</span><svg class="brand-word-eyes" viewBox="0 0 24 14" aria-hidden="true"><polygon class="bm-word-mask" points="1.0,2.8 10.6,1.3 10.6,12.5 2.8,12.5" /><circle class="bm-word-eye" cx="6.2" cy="7.2" r="2.15" /><polygon class="bm-word-mask" points="23.0,2.8 13.4,1.3 13.4,12.5 21.2,12.5" /><circle class="bm-word-eye" cx="17.8" cy="7.2" r="2.15" /></svg><span class="brand-word-b">n</span></span></h1>
        </div>
      </div>

      <div class="top-zone top-zone-right">
        <div id="extSwitchBar" class="ext-bar" role="group" aria-label="Connected extensions" hidden></div>
        <button id="themeToggleBtn" class="theme-toggle" type="button" role="switch" aria-checked="true" aria-label="Toggle dark mode" title="Switch between Light and Dark theme">
          <svg class="theme-ico theme-ico-sun" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 1.8v2M9 14.2v2M1.8 9h2M14.2 9h2M3.9 3.9l1.4 1.4M12.7 12.7l1.4 1.4M14.1 3.9l-1.4 1.4M5.3 12.7l-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          <span class="theme-track" aria-hidden="true"><span class="theme-thumb"></span></span>
          <svg class="theme-ico theme-ico-moon" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true"><path d="M13.8 11.4A5.8 5.8 0 0 1 6.6 4.2a5.8 5.8 0 1 0 7.2 7.2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
        </button>
        <button id="infoBtn" class="info-trigger" type="button" data-info-section="Main Canvas" aria-haspopup="dialog" aria-expanded="false" aria-controls="infoDialog" aria-label="Explain Main Canvas" title="Explain Main Canvas">i</button>
      </div>
    </header>

    <main class="stage-body">
      ${zoneOpen("graph", zones)}<div id="graphViewport" class="graph-viewport">
        <svg id="chainSvg" role="group" aria-label="Requirement topology"></svg>
        <div id="canvasWorldHeader" class="canvas-world-header">
          <div id="canvasHeader" class="canvas-header" aria-label="Project header and filters">
            <div id="canvasProjectLockup" class="canvas-lockup-host"></div>
            <div class="canvas-filters-toggle-row">
              <button id="filtersToggleBtn" class="filters-toggle" type="button" aria-expanded="false" aria-controls="canvasFilters">
                <span class="filters-caret" aria-hidden="true">▸</span><span>Filters</span><span id="filtersBadge" class="filter-badge" hidden></span>
              </button>
              <button id="filtersClearBtn" class="chip chip-clear" type="button" title="Clear active filters" hidden><span>Clear filters</span></button>
            </div>
            <div id="canvasFilters" class="canvas-filters" aria-label="Requirement filters" hidden>
              <div class="canvas-filter-row">
                <span class="canvas-filter-lbl" id="filterGroupAlignment">Alignment</span>
                <nav id="filterBar" class="filter-bar" aria-labelledby="filterGroupAlignment"></nav>
              </div>
              <div class="canvas-filter-row">
                <span class="canvas-filter-lbl" id="filterGroupRequirementReview">Req review</span>
                <nav id="requirementReviewFilterBar" class="filter-bar" aria-labelledby="filterGroupRequirementReview"></nav>
              </div>
              <div class="canvas-filter-row">
                <span class="canvas-filter-lbl" id="filterGroupAlignmentReview">Align review</span>
                <nav id="alignmentReviewFilterBar" class="filter-bar" aria-labelledby="filterGroupAlignmentReview"></nav>
                <span class="divider canvas-filter-div" aria-hidden="true"></span>
                <button id="aiDraftFilterBtn" class="chip chip-ai" type="button" aria-pressed="false" title="Show only AI-drafted requirements"><span class="chip-track" aria-hidden="true"><span class="chip-thumb"></span></span><span>AI-drafted</span><span class="chip-count" id="aiDraftFilterCount">0</span></button>
              </div>
            </div>
          </div>
          <div id="tierFilterBar" class="tier-filter-bar" role="group" aria-label="Visible hierarchy tiers"></div>
        </div>
        <svg id="camOverlay" class="cam-overlay" aria-label="Camera scroll direction guides"></svg>
        <button id="fullGraphBtn" class="full-graph-btn" type="button" hidden>Clear focus</button>
        <nav id="camHud" class="cam-hud" aria-label="Camera navigation">
          <div id="camBreadcrumb" class="cam-breadcrumb" aria-label="Active hierarchy path"></div>
          <div class="cam-controls">
            <div class="cam-stepper" role="group" aria-label="Hierarchy camera steps">
              <button id="camUpBtn" class="cam-btn" type="button" title="Step left to parent tier (←)" aria-label="Step left to parent tier">←</button>
              <span id="camSiblingPos" class="cam-pos" aria-live="polite">—</span>
              <button id="camDownBtn" class="cam-btn" type="button" title="Step right into connected children (→)" aria-label="Step right into children">→</button>
            </div>
            <button id="camNextIssueBtn" class="cam-issue-btn" type="button" title="Glide to the next broken, drifted, stale, or unreviewed requirement (n)"><span>Next issue</span><kbd class="lc-kbd">N</kbd></button>
            <button id="camModeBtn" class="cam-btn cam-mode-btn" type="button" aria-pressed="true" title="Toggle Guided Depth-Step scroll vs. free scroll">Guided scroll</button>
          </div>
        </nav>
      </div>${zoneClose("graph", zones)}
    </main>
  </section>

  <!-- THE EDGE-ATTACHED PROJECTS DRAWER: rides out smoothly from the top-bar edge. -->
  <div id="drawerBackdrop" class="drawer-backdrop" hidden></div>
  <div id="projectsDrawerShell" class="projects-drawer-shell">
    <div id="projectsDrawer" class="projects-drawer" role="dialog" aria-modal="false" aria-hidden="true" aria-labelledby="projectsDrawerTitle">
      <div class="drawer-head">
        <h2 id="projectsDrawerTitle" class="drawer-title">Projects</h2>
        <div class="drawer-actions">
          <button id="projectDetailsBtn" class="drawer-close" type="button" aria-label="Details of the selected project">Details</button>
          ${liveMode ? '<button id="refreshBtn" class="drawer-close" type="button">Re-scan</button>' : '<span class="muted" style="font-size:12px;">Static snapshot</span>'}
          <button id="projectsInfoBtn" class="info-trigger" type="button" data-info-section="Projects Drawer" aria-haspopup="dialog" aria-expanded="false" aria-controls="infoDialog" aria-label="Explain Projects Drawer" title="Explain Projects Drawer">i</button>
          <button id="drawerCloseBtn" class="drawer-close" type="button" aria-label="Close the projects drawer">✕</button>
        </div>
      </div>
      ${ohpAvailable ? `${zoneOpen("instructions", zones)}<div id="rizzRulesBar" class="rizz-rules-bar" role="region" aria-label="Workspace instructions (rizzstructions)" hidden></div>${zoneClose("instructions", zones)}` : ""}
      <div class="drawer-body">
        ${zoneOpen("systems", zones)}<section id="systemsPane" class="systems-pane" tabindex="-1">
          <svg id="dagSvg" role="group" aria-label="Projects"></svg>
        </section>${zoneClose("systems", zones)}
        <aside class="drawer-side">
          ${zoneOpen("project-strip", zones)}<div id="projectStrip" class="project-strip"></div>${zoneClose("project-strip", zones)}
        </aside>
      </div>
    </div>
    <button id="projectsDrawerBtn" class="projects-tab" type="button" aria-expanded="false" aria-controls="projectsDrawer" title="Slide out Projects drawer">
      <svg class="drawer-chevron" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-chev-down"/></svg>
      <span>Projects</span><span class="projects-tab-sep" aria-hidden="true">·</span><span id="projectsTabSys" class="projects-tab-sys">—</span>
    </button>
  </div>

  <!-- THE DETAILS DRAWER is gone: every entity opens its own floating window. -->
</div>

<!-- THE FLOATING DETAIL WINDOWS: the layer holds the windows of the open entities. -->
${zoneOpen("detail", zones)}<div id="floatingWindowsLayer" class="floating-layer" aria-label="Detail windows"></div>${zoneClose("detail", zones)}
<template id="floatWinTemplate">
  <section class="float-win" role="dialog" aria-modal="false" aria-label="" tabindex="-1">
    <header class="float-win-head">
      <span class="float-win-kind scope-badge kind-system"></span>
      <span class="float-win-title"></span>
      <a class="float-win-docs docs-link" target="_blank" rel="noopener noreferrer" hidden>Docs</a>
      <button type="button" class="info-trigger float-win-info" data-info-section="Detail Window" aria-haspopup="dialog" aria-expanded="false" aria-controls="infoDialog" aria-label="Explain Detail Window" title="Explain Detail Window">i</button>
      <button type="button" class="float-win-close" aria-label="Close window">✕</button>
    </header>
    <nav class="details-tabs float-win-tabs" role="tablist" aria-label="Overview sections"></nav>
    <div class="float-win-body" role="tabpanel"></div>
  </section>
</template>

<!-- V1.4.0 BREADCRUMB DRILL-DOWN INFO DIALOG: full breadcrumbs starting with project name,
     full-height Left live specimen + scrollable Right explanation & clickable parts. -->
<div id="infoLayer" class="info-layer" hidden>
  <div class="info-scrim" data-info-close></div>
  <section id="infoDialog" class="info-dialog" role="dialog" aria-modal="true" aria-labelledby="infoDialogTitle" tabindex="-1">
    <header class="info-dialog-head">
      <div class="info-dialog-head-left">
        <button id="infoBackBtn" class="info-back" type="button" hidden>Back</button>
        <nav id="infoDialogTitle" class="info-breadcrumbs" aria-label="Info breadcrumb"><span class="info-crumb">Reqcoon</span><span class="info-crumb-sep" aria-hidden="true">/</span><span class="info-crumb is-current" aria-current="page">Main Canvas</span></nav>
      </div>
      <button id="infoCloseBtn" class="info-dialog-close" type="button" aria-label="Close section guide">✕</button>
    </header>
    <div id="infoDialogBody" class="info-dialog-body"></div>
  </section>
${buildInfoGalleryHtml()}
</div>

<div id="toast" class="toast" role="status" aria-live="polite"></div>

`
}
