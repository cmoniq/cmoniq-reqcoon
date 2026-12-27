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
        <span class="lc-segmented segmented"><span class="lc-seg-btn seg-btn" aria-pressed="true" style="padding:2px 8px;min-height:24px;font-size:11px;">Graph</span><span class="lc-seg-btn seg-btn" aria-pressed="false" style="padding:2px 8px;min-height:24px;font-size:11px;">Tree</span></span>
        <span class="lc-button lc-button-small spec-btn-sample" style="padding:2px 8px;font-size:11px;">Filters</span>
      </div>
      <div class="spec-canvas-duo">
        <div data-part="reqcoon.schematic-edges" class="spec-edge-col">
          <svg width="54" height="58" viewBox="0 0 54 58" aria-hidden="true">
            <path class="lc-graph-edge is-active g-edge hi" d="M2 29 L24 29 L24 29 L48 29"/>
            <polygon class="lc-graph-arrow is-active edge-arrow-hi" points="44,24 52,29 44,34"/>
          </svg>
        </div>
        <div data-part="reqcoon.requirement-ticket" class="lc-card-ticket node-card kind-srq" style="flex:1 1 auto;min-height:82px;">
          <div class="lc-card-stripe node-stripe kind-srq" data-kind="srq"></div>
          <div class="lc-card-body node-body" style="padding:8px 10px;">
            <div class="lc-card-meta node-meta-row"><span class="node-id-head">SRQ-001</span></div>
            <div class="lc-card-prose node-title req-hero" style="font-size:12.5px;line-height:1.4;">Validate every incoming token before routing.</div>
          </div>
          <div class="lc-card-stub node-stub" style="width:106px;flex:0 0 106px;padding:7px;gap:5px;">
            <span class="lc-button lc-button-small node-open" style="min-height:24px;font-size:11px;padding:2px 6px;">Details</span>
            <span class="lc-telemetry-tag telemetry-tag st-aligned" style="height:20px;font-size:9.5px;padding:0 5px;"><span class="lc-telemetry-led telemetry-led"></span>Synced</span>
          </div>
        </div>
      </div>
      <div data-part="reqcoon.camera-hud" class="lc-camera-hud cam-hud spec-inline-hud">
        <span class="lc-breadcrumb cam-breadcrumb"><span class="lc-crumb cam-crumb" style="min-height:22px;padding:1px 7px;font-size:10.5px;">EPI-01</span><span class="lc-crumb-sep cam-crumb-sep">/</span><span class="lc-crumb is-active cam-crumb active" style="min-height:22px;padding:1px 7px;font-size:10.5px;">SRQ-001</span></span>
        <span class="lc-button lc-button-small cam-issue-btn" style="min-height:24px;padding:2px 8px;font-size:11px;"><span>Next issue (3)</span><kbd class="lc-kbd">N</kbd></span>
      </div>
      <div data-part="reqcoon.marks-legend" class="spec-legend-pill-bar">
        <svg class="lc-icon legend-ico st-aligned-ico" style="color:var(--status-aligned)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg>
        <svg class="lc-icon legend-ico st-stale-ico" style="color:var(--status-stale)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-stale"/></svg>
        <svg class="lc-icon legend-ico st-drifted-ico" style="color:var(--status-drifted)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-drifted"/></svg>
        <svg class="lc-icon legend-ico hr-fulfilled-ico" style="color:var(--status-aligned)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-fulfilled"/></svg>
        <svg class="lc-icon legend-ico st-ai-ico" style="color:var(--status-ai-draft)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg>
        <span class="lc-small-print spec-mini-caption">3 separated provenance mark families</span>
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
      `<span class="lc-button lc-button-small filter-trigger spec-btn-sample" style="padding:2px 7px;font-size:10.5px;">Filters<span class="lc-count filter-badge">2</span></span>`,
    renderSpecimen: () => `
      <div class="spec-topbar-stack">
        <div class="spec-bar-preview">
          <span data-part="reqcoon.brand" style="padding:2px 4px;">${REQCOON_BRAND_HTML}</span>
          <span data-part="reqcoon.filters" class="lc-button lc-button-small filter-trigger spec-btn-sample">Filters<span class="lc-count filter-badge">2</span></span>
        </div>
        <div class="spec-bar-preview">
          <span data-part="reqcoon.extension-switches" class="lc-capsule-switch ext-switch ext-rizzstructions" aria-checked="true"><span class="lc-track ext-track"><span class="lc-thumb ext-thumb"></span></span><span class="lc-switch-label ext-label">Rizzstructions</span><span class="lc-switch-state ext-state">On</span></span>
          <span data-part="reqcoon.theme-toggle" class="lc-theme-toggle theme-toggle" aria-checked="true"><svg class="lc-theme-ico lc-ico-sun theme-ico theme-ico-sun" viewBox="0 0 18 18" width="14" height="14"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="lc-theme-track theme-track"><span class="lc-theme-thumb theme-thumb"></span></span><svg class="lc-theme-ico lc-ico-moon theme-ico theme-ico-moon" viewBox="0 0 18 18" width="14" height="14"><path d="M13.8 11.4A5.8 5.8 0 0 1 6.6 4.2a5.8 5.8 0 1 0 7.2 7.2Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></span>
          <span data-part="reqcoon.info-trigger" class="lc-info-trigger info-trigger">i</span>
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
      `<svg class="lc-lockup__mark brand-mark" viewBox="0 0 32 32" width="26" height="26" style="width:26px;height:26px;" aria-hidden="true"><use href="#bm-reqcoon"/></svg>`,
    renderSpecimen: () => `<div class="spec-row">${REQCOON_BRAND_HTML}</div>`,
  },
  {
    id: "reqcoon.filters",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-chip",
    name: "Canvas Filters & Column Switches",
    summary: "Direct inline capsule switches on the canvas showing live match counts and per-column tier visibility.",
    explanation:
      "Narrow the canvas directly by Alignment Status, Requirement Review, Alignment Review, AI-drafted provenance, or whole hierarchy columns (PRQ / EPI / UC / SRQ). Every chip shows how many cards it would match and deactivates automatically when zero cards match.",
    anchor: "#canvasFilters",
    renderMiniSpecimen: () =>
      `<span class="lc-chip chip chip-stale active" aria-pressed="true" aria-checked="true" style="min-height:22px;padding:1px 7px 1px 4px;font-size:10px;"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span>Needs review</span><span class="lc-chip-count chip-count">33</span></span>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;max-width:300px;align-items:center;gap:10px;">
        <div class="spec-row">
          <span class="lc-chip chip chip-drifted active" aria-pressed="true" aria-checked="true"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span>Broken</span><span class="lc-chip-count chip-count">3</span></span>
          <span class="lc-chip chip chip-aligned" aria-pressed="false" aria-checked="false"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span>Up to date</span><span class="lc-chip-count chip-count">12</span></span>
          <span class="lc-chip chip chip-ai" aria-pressed="false" aria-checked="false" style="opacity:0.36;"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span>AI-drafted</span><span class="lc-chip-count chip-count">0</span></span>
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
      `<span class="lc-capsule-switch ext-switch ext-reqoncile" aria-checked="true" style="padding:2px 6px 2px 4px;font-size:10px;"><span class="lc-track ext-track"><span class="lc-thumb ext-thumb"></span></span><span class="lc-switch-state ext-state">On</span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-capsule-switch ext-switch ext-reqoncile" aria-checked="true"><span class="lc-track ext-track"><span class="lc-thumb ext-thumb"></span></span><span class="lc-switch-label ext-label">Reqoncile</span><span class="lc-switch-state ext-state">On</span></span>
        <span class="lc-capsule-switch ext-switch ext-rattorney" aria-checked="false"><span class="lc-track ext-track"><span class="lc-thumb ext-thumb"></span></span><span class="lc-switch-label ext-label">Rattorney</span><span class="lc-switch-state ext-state">Off</span></span>
        <span class="lc-capsule-switch ext-switch ext-rizzstructions" aria-checked="true"><span class="lc-track ext-track"><span class="lc-thumb ext-thumb"></span></span><span class="lc-switch-label ext-label">Rizzstructions</span><span class="lc-switch-state ext-state">On</span></span>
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
      `<span class="lc-theme-toggle theme-toggle" aria-checked="true" style="padding:2px 6px;"><span class="lc-theme-track theme-track"><span class="lc-theme-thumb theme-thumb"></span></span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-theme-toggle theme-toggle" aria-checked="true"><svg class="lc-theme-ico lc-ico-sun theme-ico theme-ico-sun" viewBox="0 0 18 18" width="14" height="14"><circle cx="9" cy="9" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span class="lc-theme-track theme-track"><span class="lc-theme-thumb theme-thumb"></span></span><svg class="lc-theme-ico lc-ico-moon theme-ico theme-ico-moon" viewBox="0 0 18 18" width="14" height="14"><path d="M13.8 11.4A5.8 5.8 0 0 1 6.6 4.2a5.8 5.8 0 1 0 7.2 7.2Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></span>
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
    renderMiniSpecimen: () => `<span class="lc-info-trigger info-trigger">i</span>`,
    renderSpecimen: () => `<div class="spec-row"><span class="lc-info-trigger info-trigger">i</span></div>`,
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
      `<span class="lc-button lc-button-small full-graph-btn spec-inline" style="min-height:22px;padding:2px 8px;font-size:10.5px;">Clear focus</span>`,
    renderSpecimen: () => `<div class="spec-row"><span class="lc-button lc-button-small full-graph-btn spec-inline">Clear focus</span></div>`,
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
      `<span class="lc-button lc-button-small cam-issue-btn" style="min-height:22px;padding:2px 7px;font-size:10px;"><span>Next</span><kbd class="lc-kbd">N</kbd></span>`,
    renderSpecimen: () => `
      <div class="lc-camera-hud cam-hud spec-inline-hud" style="flex-wrap:wrap;justify-content:center;gap:8px;padding:8px 11px;">
        <span data-part="reqcoon.hud-breadcrumb" class="lc-breadcrumb cam-breadcrumb" style="padding:2px;">
          <span class="lc-crumb cam-crumb">PRQ-01</span><span class="lc-crumb-sep cam-crumb-sep">/</span><span class="lc-crumb cam-crumb">EPI-01</span><span class="lc-crumb-sep cam-crumb-sep">/</span><span class="lc-crumb is-active cam-crumb active">SRQ-01</span>
        </span>
        <span data-part="reqcoon.hud-next-issue" class="lc-button lc-button-small cam-issue-btn"><span>Next issue (3)</span><kbd class="lc-kbd">N</kbd></span>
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
      `<span class="lc-crumb is-active cam-crumb active" style="min-height:20px;padding:1px 6px;font-size:10px;">SRQ-01</span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-breadcrumb cam-breadcrumb"><span class="lc-crumb cam-crumb">PRQ-01</span><span class="lc-crumb-sep cam-crumb-sep">/</span><span class="lc-crumb cam-crumb">EPI-01</span><span class="lc-crumb-sep cam-crumb-sep">/</span><span class="lc-crumb is-active cam-crumb active">SRQ-01</span></span>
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
      `<span class="lc-button lc-button-small cam-issue-btn" style="min-height:22px;padding:2px 6px;font-size:10px;"><span>Next</span><kbd class="lc-kbd">N</kbd></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-button lc-button-small cam-issue-btn"><span>Next issue (3)</span><kbd class="lc-kbd">N</kbd></span>
      </div>`,
  },

  /* ---- Main Canvas -> Provenance Marks Legend ---- */
  {
    id: "reqcoon.marks-legend",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-legend",
    name: "Provenance Marks Legend",
    summary: "Three strictly separated 16×16 Ligne Claire SVG icon families: agent, human, and disk.",
    explanation:
      "No mark ever shares a shape across families: circular icons belong to automated agent states, squared stamps belong to human review decisions, diamonds represent presence on disk, and the four-point star marks AI drafts.",
    anchor: "#lc-icon-sprite",
    renderMiniSpecimen: () => `
      <span class="spec-row" style="gap:5px;">
        <svg class="lc-icon legend-ico st-aligned-ico" style="color:var(--status-aligned)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg>
        <svg class="lc-icon legend-ico hr-fulfilled-ico" style="color:var(--status-aligned)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-fulfilled"/></svg>
        <svg class="lc-icon legend-ico st-ai-ico" style="color:var(--status-ai-draft)" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg>
      </span>`,
    renderSpecimen: () => buildMarksLegendHtml(),
  },

  /* ========================================================================
     SECTION 2 ROOT: PROJECTS DRAWER
     ======================================================================== */
]
