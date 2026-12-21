import type { ProjectFlavorEntry } from "./types.js"
import { REQCOON_BRAND_HTML, REQCOON_PROJECT_NAME, buildMarksLegendHtml } from "./types.js"

export const CHROME_FLAVORS: ProjectFlavorEntry[] = [
  {
    id: "reqcoon.section.main-canvas",
    project: REQCOON_PROJECT_NAME,
    kind: "section",
    coreComponent: "lc-info-dialog",
    name: "Main Canvas",
    summary: "Primary requirements workspace with top bar, topology graph, camera HUD, and tree ledger.",
    explanation:
      "The Main Canvas displays one project's full requirement hierarchy from Product Intent through Epics, Use Cases, and System Requirements. Hover any landmark on the left or click an item on the right to drill into its anatomy.",
    anchor: ".stage-body",
    children: [
      "reqcoon.top-bar",
      "reqcoon.requirement-ticket",
      "reqcoon.schematic-edges",
      "reqcoon.camera-hud",
      "reqcoon.marks-legend",
    ],
    renderSpecimen: () => `
      <div data-part="reqcoon.top-bar" class="spec-bar-preview">
        ${REQCOON_BRAND_HTML}
        <span class="segmented"><span class="seg-btn" aria-pressed="true" style="padding:2px 8px;min-height:24px;font-size:11px;">Graph</span><span class="seg-btn" aria-pressed="false" style="padding:2px 8px;min-height:24px;font-size:11px;">Tree</span></span>
        <span class="spec-btn-sample" style="padding:2px 8px;font-size:11px;">Filters</span>
      </div>
      <div class="spec-canvas-duo">
        <div data-part="reqcoon.schematic-edges" class="spec-edge-col">
          <svg width="54" height="58" viewBox="0 0 54 58" aria-hidden="true">
            <path class="g-edge hi" d="M2 29 L24 29 L24 29 L48 29"/>
            <polygon class="edge-arrow-hi" points="44,24 52,29 44,34"/>
          </svg>
        </div>
        <div data-part="reqcoon.requirement-ticket" class="node-card kind-srq" style="flex:1 1 auto;min-height:82px;">
          <div class="node-stripe kind-srq"></div>
          <div class="node-body" style="padding:8px 10px;">
            <div class="node-meta-row"><span class="node-id-head">SRQ-001</span></div>
            <div class="node-title req-hero" style="font-size:12.5px;line-height:1.4;">Validate every incoming token before routing.</div>
          </div>
          <div class="node-stub" style="width:106px;flex:0 0 106px;padding:7px;gap:5px;">
            <span class="node-open" style="min-height:24px;font-size:11px;padding:2px 6px;">Details</span>
            <span class="telemetry-tag st-aligned" style="height:20px;font-size:9.5px;padding:0 5px;"><span class="telemetry-led"></span>Synced</span>
          </div>
        </div>
      </div>
      <div data-part="reqcoon.camera-hud" class="cam-hud spec-inline-hud">
        <span class="cam-breadcrumb"><span class="cam-crumb" style="min-height:22px;padding:1px 7px;font-size:10.5px;">EPI-01</span><span class="cam-crumb-sep">/</span><span class="cam-crumb active" style="min-height:22px;padding:1px 7px;font-size:10.5px;">SRQ-001</span></span>
        <span class="cam-issue-btn" style="min-height:24px;padding:2px 8px;font-size:11px;"><span>Next issue (3)</span><kbd class="lc-kbd">N</kbd></span>
      </div>
      <div data-part="reqcoon.marks-legend" class="spec-legend-pill-bar">
        <svg class="lc-icon legend-ico st-aligned-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg>
        <svg class="lc-icon legend-ico st-stale-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-stale"/></svg>
        <svg class="lc-icon legend-ico st-drifted-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-drifted"/></svg>
        <svg class="lc-icon legend-ico hr-fulfilled-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-fulfilled"/></svg>
        <svg class="lc-icon legend-ico st-ai-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg>
        <span class="spec-mini-caption">3 separated provenance mark families</span>
      </div>`,
  },

  /* ---- Main Canvas -> Top Bar & its sub-elements ---- */
  {
    id: "reqcoon.top-bar",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-top-bar",
    name: "Top Bar",
    summary: "Persistent drafting header with brand lockup, filters, extension switches, theme toggle, and info trigger.",
    explanation:
      "The Top Bar anchors global workspace controls cleanly across two zones so the canvas below stays uncluttered. Click any control on the left or below to inspect how it works.",
    anchor: ".top-bar",
    children: [
      "reqcoon.brand",
      "reqcoon.filters",
      "reqcoon.extension-switches",
      "reqcoon.theme-toggle",
      "reqcoon.info-trigger",
    ],
    renderMiniSpecimen: () =>
      `<span class="filter-trigger spec-btn-sample" style="padding:2px 7px;font-size:10.5px;">Filters<span class="filter-badge">2</span></span>`,
    renderSpecimen: () => `
      <div class="spec-topbar-stack">
        <div class="spec-bar-preview">
          <span data-part="reqcoon.brand" style="padding:2px 4px;">${REQCOON_BRAND_HTML}</span>
          <span data-part="reqcoon.filters" class="filter-trigger spec-btn-sample">Filters<span class="filter-badge">2</span></span>
        </div>
        <div class="spec-bar-preview">
          <span data-part="reqcoon.extension-switches" class="ext-switch ext-rizzstructions" aria-checked="true"><span class="ext-track"><span class="ext-thumb"></span></span><span class="ext-label">Rizzstructions</span><span class="ext-state">On</span></span>
          <span data-part="reqcoon.theme-toggle" class="theme-toggle" aria-checked="true"><svg class="theme-ico theme-ico-sun" viewBox="0 0 18 18" width="14" height="14"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="theme-track"><span class="theme-thumb"></span></span><svg class="theme-ico theme-ico-moon" viewBox="0 0 18 18" width="14" height="14"><path d="M13.8 11.4A5.8 5.8 0 0 1 6.6 4.2a5.8 5.8 0 1 0 7.2 7.2Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></span>
          <span data-part="reqcoon.info-trigger" class="info-trigger">i</span>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.brand",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-top-bar",
    name: "Brand Lockup",
    summary: "Canonical faceted raccoon mark and stylized Reqc[eyes]n wordmark.",
    explanation:
      "Pulled directly from the ecosystem brand-mark catalog with theme-invariant Ligne Claire pigments and stylized bandit-mask eyes in the wordmark.",
    anchor: ".brand",
    renderMiniSpecimen: () =>
      `<svg class="brand-mark" viewBox="0 0 32 32" width="26" height="26" style="width:26px;height:26px;" aria-hidden="true"><polygon class="bm-ear" points="5,13 8,4 14,9" /><polygon class="bm-ear" points="27,13 24,4 18,9" /><polygon class="bm-face" points="5,14 9,9 23,9 27,14 25,23 16,28 7,23" /><polygon class="bm-mask" points="6,15 14,14 14,20 8,20" /><polygon class="bm-mask" points="26,15 18,14 18,20 24,20" /><circle class="bm-eye" cx="11" cy="17" r="1.5" /><circle class="bm-eye" cx="21" cy="17" r="1.5" /><polygon class="bm-nose" points="14,22 18,22 16,25" /></svg>`,
    renderSpecimen: () => `<div class="spec-row">${REQCOON_BRAND_HTML}</div>`,
  },
  {
    id: "reqcoon.filters",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-filter-chip",
    name: "Canvas Filters & Column Switches",
    summary: "Direct inline capsule switches on the canvas showing live match counts and per-column tier visibility.",
    explanation:
      "Narrow the canvas directly by Alignment Status, Requirement Review, Alignment Review, AI-drafted provenance, or whole hierarchy columns (PRQ / EPI / UC / SRQ). Every chip shows how many cards it would match and deactivates automatically when zero cards match.",
    anchor: "#canvasFilters",
    renderMiniSpecimen: () =>
      `<span class="chip chip-stale active" aria-pressed="true" style="min-height:22px;padding:1px 7px 1px 4px;font-size:10px;"><span class="chip-track"><span class="chip-thumb"></span></span><span>Needs review</span><span class="chip-count">33</span></span>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;max-width:300px;align-items:center;gap:10px;">
        <div class="spec-row">
          <span class="chip chip-drifted active" aria-pressed="true"><span class="chip-track"><span class="chip-thumb"></span></span><span>Broken</span><span class="chip-count">3</span></span>
          <span class="chip chip-aligned" aria-pressed="false"><span class="chip-track"><span class="chip-thumb"></span></span><span>Up to date</span><span class="chip-count">12</span></span>
          <span class="chip chip-ai" aria-pressed="false" style="opacity:0.36;"><span class="chip-track"><span class="chip-thumb"></span></span><span>AI-drafted</span><span class="chip-count">0</span></span>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.extension-switches",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-capsule-switch",
    name: "Extension Switches",
    summary: "Turns connected workspace tools (Reqoncile, Rattorney, Rizzstructions) on or off.",
    explanation:
      "Connected ecosystem extensions appear as tactile sliding capsule switches with a fixed-width On/Off readout so toggling never shifts toolbar alignment. Disconnected extensions are omitted completely.",
    anchor: "#extSwitchBar",
    renderMiniSpecimen: () =>
      `<span class="ext-switch ext-reqoncile" aria-checked="true" style="padding:2px 6px 2px 4px;font-size:10px;"><span class="ext-track"><span class="ext-thumb"></span></span><span class="ext-state">On</span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="ext-switch ext-reqoncile" aria-checked="true"><span class="ext-track"><span class="ext-thumb"></span></span><span class="ext-label">Reqoncile</span><span class="ext-state">On</span></span>
        <span class="ext-switch ext-rattorney" aria-checked="false"><span class="ext-track"><span class="ext-thumb"></span></span><span class="ext-label">Rattorney</span><span class="ext-state">Off</span></span>
        <span class="ext-switch ext-rizzstructions" aria-checked="true"><span class="ext-track"><span class="ext-thumb"></span></span><span class="ext-label">Rizzstructions</span><span class="ext-state">On</span></span>
      </div>`,
  },
  {
    id: "reqcoon.theme-toggle",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-theme-toggle",
    name: "Theme Toggle",
    summary: "Neutral sun/moon hardware switch for Ink (Dark) vs. Paper (Light) cardstock.",
    explanation:
      "Switches Reqcoon immediately between Dyed Charcoal Cotton Stock (Dark) and Warm Uncoated Comic Cream Stock (Light) while saving your manual preference in localStorage.",
    anchor: "#themeToggleBtn",
    renderMiniSpecimen: () =>
      `<span class="theme-toggle" aria-checked="true" style="padding:2px 6px;"><span class="theme-track"><span class="theme-thumb"></span></span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="theme-toggle" aria-checked="true"><svg class="theme-ico theme-ico-sun" viewBox="0 0 18 18" width="14" height="14"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="theme-track"><span class="theme-thumb"></span></span><svg class="theme-ico theme-ico-moon" viewBox="0 0 18 18" width="14" height="14"><path d="M13.8 11.4A5.8 5.8 0 0 1 6.6 4.2a5.8 5.8 0 1 0 7.2 7.2Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></span>
      </div>`,
  },
  {
    id: "reqcoon.info-trigger",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-info-trigger",
    name: "Section Info Trigger",
    summary: "Circular inked disc that opens this drill-down guide for the current UI section.",
    explanation:
      "Every conceptually distinct UI surface — Main Canvas, Projects Drawer, and every floating Detail Window — carries its own circular 'i' trigger opening this anatomy explorer at that section's breadcrumb.",
    anchor: "#infoBtn",
    renderMiniSpecimen: () => `<span class="info-trigger">i</span>`,
    renderSpecimen: () => `<div class="spec-row"><span class="info-trigger">i</span></div>`,
  },

  /* ---- Main Canvas -> Requirement Ticket & its sub-elements ---- */
  {
    id: "reqcoon.clear-focus",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-button",
    name: "Clear Focus",
    summary: "Appears in the top-right corner when a lineage is focused to restore the full graph.",
    explanation:
      "Clears two-tier focus dimming and restores full opacity across every branch. You can also press Escape or click empty canvas background.",
    anchor: "#fullGraphBtn",
    renderMiniSpecimen: () =>
      `<span class="full-graph-btn spec-inline" style="min-height:22px;padding:2px 8px;font-size:10.5px;">Clear focus</span>`,
    renderSpecimen: () => `<div class="spec-row"><span class="full-graph-btn spec-inline">Clear focus</span></div>`,
  },

  /* ---- Main Canvas -> Camera HUD & its sub-elements ---- */
  {
    id: "reqcoon.camera-hud",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-camera-hud",
    name: "Docked Camera HUD",
    summary: "Viewport-anchored breadcrumb trail, hierarchy stepper, Next issue jump, and scroll mode toggle.",
    explanation:
      "Docked flush to the bottom edge of the canvas. Use the wheel or arrow keys in Guided scroll mode (or toggle Free scroll / Ctrl+scroll zoom) while keeping your active lineage path and Next issue shortcut within reach.",
    anchor: "#camHud",
    children: ["reqcoon.hud-breadcrumb", "reqcoon.hud-next-issue"],
    renderMiniSpecimen: () =>
      `<span class="cam-issue-btn" style="min-height:22px;padding:2px 7px;font-size:10px;"><span>Next</span><kbd class="lc-kbd">N</kbd></span>`,
    renderSpecimen: () => `
      <div class="cam-hud spec-inline-hud" style="flex-wrap:wrap;justify-content:center;gap:8px;padding:8px 11px;">
        <span data-part="reqcoon.hud-breadcrumb" class="cam-breadcrumb" style="padding:2px;">
          <span class="cam-crumb">PRQ-01</span><span class="cam-crumb-sep">/</span><span class="cam-crumb">EPI-01</span><span class="cam-crumb-sep">/</span><span class="cam-crumb active">SRQ-01</span>
        </span>
        <span data-part="reqcoon.hud-next-issue" class="cam-issue-btn"><span>Next issue (3)</span><kbd class="lc-kbd">N</kbd></span>
      </div>`,
  },
  {
    id: "reqcoon.hud-breadcrumb",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-camera-hud",
    name: "Lineage Breadcrumb",
    summary: "Spaced '/' ancestor trail letting you jump straight back to any parent tier.",
    explanation:
      "Tracks the active card's full ancestor chain from Product Intent down to the focused Requirement. Clicking any crumb glides the camera smoothly back to that ancestor.",
    anchor: "#camBreadcrumb",
    renderMiniSpecimen: () =>
      `<span class="cam-crumb active" style="min-height:20px;padding:1px 6px;font-size:10px;">SRQ-01</span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="cam-breadcrumb"><span class="cam-crumb">PRQ-01</span><span class="cam-crumb-sep">/</span><span class="cam-crumb">EPI-01</span><span class="cam-crumb-sep">/</span><span class="cam-crumb active">SRQ-01</span></span>
      </div>`,
  },
  {
    id: "reqcoon.hud-next-issue",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-button",
    name: "Next Issue Shortcut",
    summary: "Calm neutral jump trigger paired with a dedicated N keycap.",
    explanation:
      "Glides the camera directly to the next broken, stale, or unreviewed requirement (or press N on your keyboard). Styled in calm neutral cardstock so red remains strictly reserved for rejection verdicts.",
    anchor: "#camNextIssueBtn",
    renderMiniSpecimen: () =>
      `<span class="cam-issue-btn" style="min-height:22px;padding:2px 6px;font-size:10px;"><span>Next</span><kbd class="lc-kbd">N</kbd></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="cam-issue-btn"><span>Next issue (3)</span><kbd class="lc-kbd">N</kbd></span>
      </div>`,
  },

  /* ---- Main Canvas -> Provenance Marks Legend ---- */
  {
    id: "reqcoon.marks-legend",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-provenance-icons",
    name: "Provenance Marks Legend",
    summary: "Three strictly separated 16×16 Ligne Claire SVG icon families: agent, human, and disk.",
    explanation:
      "No mark ever shares a shape across families: circular icons belong to automated agent states, squared stamps belong to human review decisions, diamonds represent presence on disk, and the four-point star marks AI drafts.",
    anchor: "#lc-icon-sprite",
    renderMiniSpecimen: () => `
      <span class="spec-row" style="gap:5px;">
        <svg class="lc-icon legend-ico st-aligned-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg>
        <svg class="lc-icon legend-ico hr-fulfilled-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-fulfilled"/></svg>
        <svg class="lc-icon legend-ico st-ai-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg>
      </span>`,
    renderSpecimen: () => buildMarksLegendHtml(),
  },

  /* ========================================================================
     SECTION 2 ROOT: PROJECTS DRAWER
     ======================================================================== */
]
