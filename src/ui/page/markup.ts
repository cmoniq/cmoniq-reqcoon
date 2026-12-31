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

function escapeMarkupText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function pageMarkup(
  liveMode: boolean,
  ohpAvailable: boolean,
  zones: Readonly<Record<string, string>> = {},
  initialSystemLabel = "—",
  auth?: { readonly enabled?: boolean; readonly loggedIn?: boolean },
): string {
  const authEnabled = Boolean(auth?.enabled)
  const authLoggedIn = Boolean(auth?.loggedIn)
  return `${LC_ICON_SPRITE}
${buildBrandLockupsTemplatesHtml()}
<div class="app-shell">
  <!-- LEFT SIDE: the Reqcoon topology -->
  <section class="left-col">
    <header class="lc-top-bar is-stackable top-bar">
      <div class="top-zone top-zone-left">
        <div class="brand-cluster">
          <div class="lc-brand-switcher">
            <h1 class="lc-bar-name">
              <button id="cockpitsMenuBtn" class="lc-brand-switcher-trigger" type="button" disabled aria-haspopup="true" aria-expanded="false" aria-controls="cockpitsPopover">
                <span class="brand lc-lockup" aria-label="Reqcoon"><svg class="lc-lockup__mark brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><use href="#bm-reqcoon"/></svg><span class="lc-lockup__word brand-word" aria-label="Reqcoon"><span class="lc-p-reqcoon-a brand-word-a">Req</span><span class="lc-p-reqcoon-b lc-outlined brand-word-b">c</span><svg class="lc-g-svg brand-word-eyes" viewBox="0 0 24 14" style="height:0.58em;transform:translateY(0.06em);margin:0 0.04em" aria-hidden="true"><polygon class="lc-reqcoon-mask bm-word-mask" points="1.0,2.8 10.6,1.3 10.6,12.5 2.8,12.5" /><circle class="bm-word-eye" cx="6.2" cy="7.2" r="2.15" fill="var(--text-primary)" /><polygon class="lc-reqcoon-mask bm-word-mask" points="23.0,2.8 13.4,1.3 13.4,12.5 21.2,12.5" /><circle class="bm-word-eye" cx="17.8" cy="7.2" r="2.15" fill="var(--text-primary)" /></svg><span class="lc-p-reqcoon-b lc-outlined brand-word-b">n</span></span></span>
                <span class="lc-brand-switcher-cue" aria-hidden="true">
                  <svg class="lc-brand-switcher-caret" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.25 6 7.75 9.5 4.25"/></svg>
                  <span id="cockpitsCount" class="lc-count" data-tone="accent" hidden>0</span>
                </span>
              </button>
            </h1>
            <div id="cockpitsPopover" class="lc-popover lc-brand-switcher-popover" hidden>
              <div class="lc-brand-switcher-head">
                <span class="lc-group-label filter-group-title">Live cockpits</span>
                <button id="cockpitsPaletteBtn" class="lc-text-button strip-rizz-note" type="button" title="Open quick-jump palette (Ctrl+K)"><kbd class="lc-kbd">Ctrl+K</kbd></button>
              </div>
              <nav id="cockpitLinks" class="lc-row-list lc-brand-switcher-list file-list" aria-label="Live Cmoniq cockpits"></nav>
            </div>
          </div>
        </div>
      </div>

      <div class="top-zone top-zone-right">
        <div id="extSwitchBar" class="ext-bar" role="group" aria-label="Connected extensions" hidden></div>
        ${authEnabled ? `<button id="authActionBtn" class="lc-button lc-button-small lc-pane-hide" type="button">${authLoggedIn ? "Sign out" : "Sign in"}</button>` : ""}
        <a id="openFullBtn" class="lc-button lc-button-small lc-pane-only" target="_blank" rel="noopener noreferrer">Open full</a>
        <button id="systemMapToggleBtn" class="lc-map-trigger" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="systemMapDialog" title="Open System Map"${liveMode ? "" : " hidden"}><svg class="lc-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="3.5" cy="4" r="1.6"/><circle cx="12.5" cy="4" r="1.6"/><circle cx="8" cy="12" r="1.6"/><line x1="5.1" y1="4" x2="10.9" y2="4"/><line x1="4.4" y1="5.4" x2="7.1" y2="10.6"/><line x1="11.6" y1="5.4" x2="8.9" y2="10.6"/></svg><span class="lc-top-bar-label">Map</span></button>
        <button id="themeToggleBtn" class="lc-theme-toggle theme-toggle" type="button" role="switch" aria-checked="true" aria-label="Toggle dark mode" title="Switch between Light and Dark theme">
          <svg class="lc-theme-ico lc-ico-sun theme-ico theme-ico-sun" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 1.8v2M9 14.2v2M1.8 9h2M14.2 9h2M3.9 3.9l1.4 1.4M12.7 12.7l1.4 1.4M14.1 3.9l-1.4 1.4M5.3 12.7l-1.4 1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          <span class="lc-theme-track theme-track" aria-hidden="true"><span class="lc-theme-thumb theme-thumb"></span></span>
          <svg class="lc-theme-ico lc-ico-moon theme-ico theme-ico-moon" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true"><path d="M13.8 11.4A5.8 5.8 0 0 1 6.6 4.2a5.8 5.8 0 1 0 7.2 7.2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
        </button>
        <button id="infoBtn" class="lc-info-trigger info-trigger lc-pane-hide" type="button" data-info-section="Main Canvas" aria-haspopup="dialog" aria-expanded="false" aria-controls="infoDialog" aria-label="Explain Main Canvas" title="Explain Main Canvas">i</button>
      </div>
    </header>

    <main class="stage-body">
      <div id="stageLoading" class="lc-loading" role="status" aria-live="polite" hidden>
        <span class="lc-loading-icon" aria-hidden="true"></span>
        <span class="lc-loading-label" id="stageLoadingLabel">Re-scanning workspace files…</span>
      </div>
      ${zoneOpen("graph", zones)}<div id="graphViewport" class="lc-drafting-grid graph-viewport">
        <svg id="chainSvg" role="group" aria-label="Requirement topology"></svg>
        <div id="canvasWorldHeader" class="canvas-world-header" hidden>
          <div id="canvasHeader" class="canvas-header" aria-label="Project header and filters">
            <div id="canvasProjectLockup" class="canvas-lockup-host"></div>
            <div class="canvas-filters-toggle-row">
              <button id="filtersToggleBtn" class="lc-button lc-button-small filters-toggle" type="button" aria-expanded="false" aria-controls="canvasFilters">
                <span class="filters-caret" aria-hidden="true">▸</span><span>Filters</span><span id="filtersBadge" class="lc-count filter-badge" hidden></span>
              </button>
              <button id="filtersClearBtn" class="lc-chip chip chip-clear" type="button" title="Clear active filters" hidden><span>Clear filters</span></button>
            </div>
            <div id="canvasFilters" class="canvas-filters" aria-label="Requirement filters" hidden>
              <div class="canvas-filter-row">
                <span class="lc-group-label canvas-filter-lbl" id="filterGroupAlignment">Alignment</span>
                <nav id="filterBar" class="filter-bar" aria-labelledby="filterGroupAlignment"></nav>
              </div>
              <div class="canvas-filter-row">
                <span class="lc-group-label canvas-filter-lbl" id="filterGroupRequirementReview">Req review</span>
                <nav id="requirementReviewFilterBar" class="filter-bar" aria-labelledby="filterGroupRequirementReview"></nav>
              </div>
              <div class="canvas-filter-row">
                <span class="lc-group-label canvas-filter-lbl" id="filterGroupAlignmentReview">Align review</span>
                <nav id="alignmentReviewFilterBar" class="filter-bar" aria-labelledby="filterGroupAlignmentReview"></nav>
                <span class="lc-divider divider canvas-filter-div" aria-hidden="true"></span>
                <button id="aiDraftFilterBtn" class="lc-chip chip chip-ai" type="button" aria-pressed="false" aria-checked="false" title="Show only AI-drafted requirements"><span class="lc-chip-track chip-track" aria-hidden="true"><span class="lc-chip-thumb chip-thumb"></span></span><span>AI-drafted</span><span class="lc-chip-count chip-count" id="aiDraftFilterCount">0</span></button>
              </div>
            </div>
          </div>
          <div id="tierFilterBar" class="tier-filter-bar" role="group" aria-label="Visible hierarchy tiers"></div>
        </div>
        <svg id="camOverlay" class="cam-overlay" aria-label="Camera scroll direction guides"></svg>
        <button id="fullGraphBtn" class="lc-button lc-button-small full-graph-btn" type="button" hidden>Clear focus</button>
        <nav id="camHud" class="lc-camera-hud cam-hud" aria-label="Camera navigation" hidden>
          <div id="camBreadcrumb" class="lc-breadcrumb cam-breadcrumb" aria-label="Active hierarchy path"></div>
          <div class="cam-controls">
            <div class="lc-stepper cam-stepper" role="group" aria-label="Hierarchy camera steps">
              <button id="camUpBtn" class="lc-step-btn cam-btn" type="button" title="Step left to parent tier (←)" aria-label="Step left to parent tier">←</button>
              <span id="camSiblingPos" class="lc-mono cam-pos" aria-live="polite">—</span>
              <button id="camDownBtn" class="lc-step-btn cam-btn" type="button" title="Step right into connected children (→)" aria-label="Step right into children">→</button>
            </div>
            <button id="camNextIssueBtn" class="lc-button lc-button-small cam-issue-btn" type="button" title="Glide to the next broken, drifted, stale, or unreviewed requirement (n)"><span>Next issue</span><kbd class="lc-kbd">N</kbd></button>
            <button id="camModeBtn" class="lc-button lc-button-small cam-btn cam-mode-btn" type="button" aria-pressed="true" title="Toggle Guided Depth-Step scroll vs. free scroll">Guided scroll</button>
          </div>
        </nav>
      </div>${zoneClose("graph", zones)}
    </main>
  </section>

  <!-- THE EDGE-ATTACHED PROJECTS DRAWER: rides out smoothly from the top-bar edge. -->
  <div id="drawerBackdrop" class="lc-drawer-backdrop drawer-backdrop" hidden></div>
  <div id="projectsDrawerShell" class="lc-drawer-shell edge-top projects-drawer-shell" data-open="false">
    <div id="projectsDrawer" class="lc-drawer-panel projects-drawer" role="dialog" aria-modal="false" aria-hidden="true" aria-labelledby="projectsDrawerTitle">
      <div class="lc-panel-head drawer-head">
        <h2 id="projectsDrawerTitle" class="drawer-title">Projects</h2>
        <div class="drawer-actions">
          <button id="projectDetailsBtn" class="lc-button lc-button-small drawer-close" type="button" aria-label="Details of the selected project">Details</button>
          ${liveMode ? '<button id="refreshBtn" class="lc-button lc-button-small drawer-close" type="button">Re-scan</button>' : '<span class="lc-small-print muted">Static snapshot</span>'}
          <button id="projectsInfoBtn" class="lc-info-trigger info-trigger" type="button" data-info-section="Projects Drawer" aria-haspopup="dialog" aria-expanded="false" aria-controls="infoDialog" aria-label="Explain Projects Drawer" title="Explain Projects Drawer">i</button>
          <button id="drawerCloseBtn" class="lc-icon-button is-quiet drawer-close" type="button" aria-label="Close the projects drawer">✕</button>
        </div>
      </div>
      ${ohpAvailable ? `${zoneOpen("instructions", zones)}<div id="rizzRulesBar" class="lc-rules-bar rizz-rules-bar" role="region" aria-label="Workspace instructions (rizzstructions)" hidden></div>${zoneClose("instructions", zones)}` : ""}
      <div class="drawer-body">
        ${zoneOpen("systems", zones)}<section id="systemsPane" class="lc-drafting-grid systems-pane" tabindex="-1">
          <svg id="dagSvg" role="group" aria-label="Projects"></svg>
        </section>${zoneClose("systems", zones)}
        <aside class="drawer-side">
          ${zoneOpen("project-strip", zones)}<div id="projectStrip" class="lc-card project-strip"></div>${zoneClose("project-strip", zones)}
        </aside>
      </div>
    </div>
    <button id="projectsDrawerBtn" class="lc-drawer-tab projects-tab" type="button" aria-expanded="false" aria-controls="projectsDrawer" title="Slide out Projects drawer">
      <svg class="lc-drawer-chevron drawer-chevron" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-chev-down"/></svg>
      <span>Projects</span><span class="projects-tab-sep" aria-hidden="true">·</span><span id="projectsTabSys" class="projects-tab-sys">${escapeMarkupText(initialSystemLabel)}</span>
    </button>
  </div>

  <!-- THE DETAILS DRAWER is gone: every entity opens its own floating window. -->
</div>

<!-- THE FLOATING DETAIL WINDOWS: the layer holds the windows of the open entities. -->
${zoneOpen("detail", zones)}<div id="floatingWindowsLayer" class="floating-layer" aria-label="Detail windows"></div>${zoneClose("detail", zones)}
<template id="floatWinTemplate">
  <section class="lc-floating-window float-win" role="dialog" aria-modal="false" aria-label="" tabindex="-1">
    <header class="lc-window-head float-win-head">
      <span class="lc-kind-badge float-win-kind scope-badge kind-system" data-kind="system"></span>
      <span class="lc-window-title float-win-title"></span>
      <button type="button" class="lc-button lc-button-small float-win-show-graph" hidden>Show graph canvas</button>
      <a class="lc-docs-link float-win-docs docs-link" target="_blank" rel="noopener noreferrer" hidden>Docs</a>
      <button type="button" class="lc-info-trigger lc-pane-hide info-trigger float-win-info" data-info-section="Detail Window" aria-haspopup="dialog" aria-expanded="false" aria-controls="infoDialog" aria-label="Explain Detail Window" title="Explain Detail Window">i</button>
      <button type="button" class="lc-icon-button is-quiet float-win-close" aria-label="Close window">✕</button>
    </header>
    <nav class="lc-breadcrumb float-win-lineage" aria-label="Lineage breadcrumb" hidden></nav>
    <nav class="lc-window-tabs details-tabs float-win-tabs" role="tablist" aria-label="Overview sections"></nav>
    <div class="lc-window-body float-win-body" role="tabpanel"></div>
  </section>
</template>

<div id="systemMapModal" class="lc-modal-layer" hidden>
  <div id="systemMapScrim" class="lc-modal-scrim"></div>
  <section id="systemMapDialog" class="lc-map-dialog" role="dialog" aria-modal="true" aria-labelledby="systemMapHeading" tabindex="-1">
    <header class="lc-map-dialog-head">
      <div class="lc-map-dialog-title-wrap">
        <h2 id="systemMapHeading" class="lc-map-dialog-title">System Map</h2>
        <span id="systemMapMeta" class="lc-small-print lc-mono muted">Loading map…</span>
      </div>
      <div class="lc-map-dialog-actions">
        <button id="systemMapRefreshBtn" class="lc-button lc-button-small" type="button">Refresh</button>
        <button id="systemMapCloseBtn" class="lc-icon-button is-quiet" type="button" aria-label="Close System Map">✕</button>
      </div>
    </header>
    <div class="lc-map-dialog-body">
      <div id="systemMapMount" class="system-map-mount"></div>
    </div>
  </section>
</div>

<!-- V1.4.0 BREADCRUMB DRILL-DOWN INFO DIALOG: full breadcrumbs starting with project name,
     full-height Left live specimen + scrollable Right explanation & clickable parts. -->
<div id="infoLayer" class="lc-modal-layer info-layer" hidden>
  <div class="lc-modal-scrim info-scrim" data-info-close></div>
  <section id="infoDialog" class="lc-info-dialog info-dialog" role="dialog" aria-modal="true" aria-labelledby="infoDialogTitle" tabindex="-1">
    <header class="lc-info-dialog-head info-dialog-head">
      <div class="lc-info-head-left info-dialog-head-left">
        <button id="infoBackBtn" class="lc-button lc-info-back info-back" type="button" hidden>Back</button>
        <nav id="infoDialogTitle" class="lc-info-breadcrumbs info-breadcrumbs" aria-label="Info breadcrumb"><span class="lc-info-crumb info-crumb">Reqcoon</span><span class="lc-info-crumb-sep info-crumb-sep" aria-hidden="true">/</span><span class="lc-info-crumb info-crumb is-current" aria-current="page">Main Canvas</span></nav>
      </div>
      <button id="infoCloseBtn" class="lc-icon-button is-quiet info-dialog-close" type="button" aria-label="Close section guide">✕</button>
    </header>
    <div id="infoDialogBody" class="lc-info-dialog-body info-dialog-body"></div>
  </section>
${buildInfoGalleryHtml()}
</div>

<dialog id="cockpitsPalette" class="lc-dialog cockpits-palette-dialog" aria-labelledby="cockpitsPaletteTitle">
  <header class="lc-info-dialog-head">
    <h2 id="cockpitsPaletteTitle" class="lc-info-dialog-title">Command palette</h2>
    <button id="cockpitsPaletteClose" class="lc-icon-button is-quiet" type="button" aria-label="Close command palette">✕</button>
  </header>
  <div class="lc-dialog-body cockpits-palette-body">
    <label class="sr-only" for="cockpitsPaletteSearch">Filter cockpits and quick actions</label>
    <input id="cockpitsPaletteSearch" class="lc-input review-note" type="search" placeholder="Jump to cockpit or run action…" autocomplete="off" />
    <div id="cockpitsPaletteList" class="cockpits-palette-list" aria-label="Cockpits and quick actions"></div>
    <p id="cockpitsPaletteEmpty" class="lc-small-print muted" hidden></p>
  </div>
  <div class="lc-dialog-foot cockpits-palette-foot">
    <span class="lc-small-print muted"><kbd class="lc-kbd">↑↓</kbd> select · <kbd class="lc-kbd">↵</kbd> run · <kbd class="lc-kbd">Esc</kbd> close</span>
  </div>
</dialog>

${authEnabled ? `<dialog id="authDialog" class="lc-dialog" aria-labelledby="authDialogTitle">
  <form id="authLoginForm" data-ajax-form="1">
    <header class="lc-info-dialog-head">
      <h2 id="authDialogTitle" class="lc-info-dialog-title">Log in</h2>
      <button id="authDialogClose" class="lc-icon-button is-quiet" type="button" aria-label="Close sign in dialog">✕</button>
    </header>
    <div class="lc-dialog-body">
      <div class="lc-field">
        <label class="lc-field-label" for="authUserInput">Name</label>
        <input id="authUserInput" class="lc-input" name="user" value="developer" autocomplete="username" />
      </div>
      <div class="lc-field">
        <label class="lc-field-label" for="authPasswordInput">Password</label>
        <input id="authPasswordInput" class="lc-input" name="password" type="password" autocomplete="current-password" />
      </div>
      <p id="authDialogMessage" class="lc-field-problem" role="alert"></p>
    </div>
    <div class="lc-dialog-foot">
      <button id="authDialogCancel" class="lc-button" type="button">Cancel</button>
      <button class="lc-button lc-button-primary" type="submit">Log in</button>
    </div>
  </form>
</dialog>` : ""}

<div id="toast" class="lc-toast toast" role="status" aria-live="polite" hidden></div>

`
}
