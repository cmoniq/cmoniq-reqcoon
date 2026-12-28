import { REQCOON_PROJECT_NAME, type ProjectFlavorEntry } from "./types.js"

export const PROJECTS_DRAWER_FLAVORS: ProjectFlavorEntry[] = [
  {
    id: "reqcoon.section.projects-drawer",
    project: REQCOON_PROJECT_NAME,
    kind: "section",
    coreComponent: "lc-drawer",
    name: "Projects Drawer",
    summary: "Edge-attached slide-down drawer displaying the workspace project graph, boxed brand icons, and drafting rules.",
    explanation:
      "The Projects Drawer glides smoothly down from the top-bar edge to show every project in the workspace, their dependencies, and governing Rizzstructions craft domains. Inspect any project in the side strip without losing your current canvas.",
    anchor: "#projectsDrawer",
    children: [
      "reqcoon.projects-pull-tab",
      "reqcoon.project-plaque",
      "reqcoon.project-strip",
      "reqcoon.rules-bar",
    ],
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;gap:10px;">
        <div data-part="reqcoon.rules-bar" class="lc-rules-bar rizz-rules-bar" style="border:2px solid var(--ink-contour);border-radius:var(--radius-sm);padding:6px 8px;">
          <div class="spec-row" style="justify-content:flex-start;">
            <span class="lc-rizz-btn rizz-general-btn" style="min-height:24px;padding:2px 7px;"><span class="lc-diamond-pip rizz-badge-dot"></span><span class="rizz-general-lbl">General</span></span>
            <span class="lc-domain-chip rizz-domain-chip active" role="switch" aria-checked="true" aria-pressed="true"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span class="rizz-chip-name">web-design</span><span class="lc-count rizz-chip-count">3</span></span>
          </div>
        </div>
        <div class="spec-drawer-preview-row">
          <div data-part="reqcoon.project-plaque" style="flex:1 1 auto;display:flex;justify-content:center;padding:4px;">
            <svg width="176" height="58" viewBox="0 0 176 58" aria-hidden="true">
              <g class="lc-graph-node">
                <rect class="lc-graph-shadow sys-shadow" x="8" y="8" width="160" height="44" rx="12"/>
                <rect class="lc-graph-plaque sys-plaque" x="5" y="5" width="160" height="44" rx="12"/>
                <use href="#bm-reqcoon" x="14" y="11" width="32" height="32"/>
                <text class="lc-graph-name sys-label" x="54" y="27" font-size="14">reqcoon</text>
                <text class="lc-graph-count sys-count" x="54" y="42" font-size="11">34</text>
              </g>
            </svg>
          </div>
          <div data-part="reqcoon.project-strip" class="lc-card project-strip" style="width:136px;padding:8px;gap:6px;">
            <span class="strip-title sys-label-ui" style="font-size:13px;">reqcoon</span>
            <div class="strip-stats" style="gap:4px;">
              <div class="lc-cell strip-stat-cell" style="padding:3px 5px;"><span class="lc-cell-value strip-stat-num" style="font-size:13px;">34</span><span class="lc-group-label strip-stat-lbl">Reqs</span></div>
              <div class="lc-cell strip-stat-cell st-good" data-tone="good" style="padding:3px 5px;"><span class="lc-cell-value strip-stat-num" style="font-size:13px;">28</span><span class="lc-group-label strip-stat-lbl">Sync</span></div>
            </div>
          </div>
        </div>
        <div style="display:flex;justify-content:center;">
          <span data-part="reqcoon.projects-pull-tab" class="lc-drawer-tab projects-tab"><svg class="lc-drawer-chevron drawer-chevron" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-chev-down"/></svg><span>Projects</span><span class="projects-tab-sep">·</span><span class="projects-tab-sys">simon-workbench</span></span>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.projects-pull-tab",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-drawer",
    name: "Projects Pull-Tab",
    summary: "Edge-attached tab beneath the top bar that glides out with the drawer and flips its chevron.",
    explanation:
      "Always displays the currently loaded project name. Clicking slides the Projects Drawer out cleanly beneath the top bar while rotating its chevron 180° to become the slide-in trigger.",
    anchor: "#projectsDrawerBtn",
    renderMiniSpecimen: () =>
      `<span class="lc-drawer-tab projects-tab" style="padding:3px 9px;font-size:10.5px;"><svg class="lc-drawer-chevron drawer-chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><use href="#ico-chev-down"/></svg><span>Projects</span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-drawer-tab projects-tab"><svg class="lc-drawer-chevron drawer-chevron" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-chev-down"/></svg><span>Projects</span><span class="projects-tab-sep">·</span><span class="projects-tab-sys">simon-workbench</span></span>
      </div>`,
  },
  {
    id: "reqcoon.project-plaque",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-graph-node",
    name: "Project Plaque & Graph",
    summary: "Constellation card carrying each project's boxed brand mark, requirement count, and Load action.",
    explanation:
      "Click a plaque once to inspect it in the side strip and highlight its dependency curves without leaving your canvas. Double-click the plaque or click the right-hand Load icon (→|) to switch the main canvas to that project.",
    anchor: "#dagSvg",
    renderMiniSpecimen: () =>
      `<svg width="106" height="36" viewBox="0 0 106 36" aria-hidden="true"><g class="lc-graph-node"><rect class="lc-graph-plaque sys-plaque" x="2" y="2" width="102" height="32" rx="9"/><use href="#bm-reqcoon" x="8" y="6" width="24" height="24"/><text class="lc-graph-name sys-label" x="38" y="22" font-size="11.5">reqcoon</text></g></svg>`,
    renderSpecimen: () => `
      <svg width="268" height="82" viewBox="0 0 268 82" aria-hidden="true">
        <g class="lc-graph-node">
          <rect class="lc-graph-shadow sys-shadow" x="11" y="11" width="248" height="62" rx="14"/>
          <rect class="lc-graph-plaque sys-plaque" x="8" y="8" width="248" height="62" rx="14"/>
          <use href="#bm-reqcoon" x="18" y="17" width="44" height="44"/>
          <text class="lc-graph-name sys-label" x="72" y="36" font-size="17">reqcoon</text>
          <text class="lc-graph-count sys-count" x="72" y="55" font-size="13">34</text>
          <rect class="sys-loaded-bg" x="218" y="26" width="26" height="26" rx="9" fill="var(--status-aligned-bg)" stroke="var(--status-aligned-border)" stroke-width="1.6"/>
          <path class="sys-loaded-ico" d="M225 39 L229 43 L237 34" fill="none" stroke="var(--status-aligned)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      </svg>`,
  },
  {
    id: "reqcoon.project-strip",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-card",
    name: "Project Overview Strip",
    summary: "Side inspector summarizing the preselected project's counts, handbook scopes, and quick dossier jumps.",
    explanation:
      "Updates immediately when you click any project plaque in the graph. Shows the project's boxed brand mark, description, alignment counts, linked Rizzstructions instructions, and buttons to Load or open its Project Dossier.",
    anchor: "#projectStrip",
    children: ["reqcoon.project-details-btn", "reqcoon.project-instructions"],
    renderMiniSpecimen: () =>
      `<div class="strip-stats" style="width:106px;gap:4px;"><div class="lc-cell strip-stat-cell" style="padding:2px 4px;"><span class="lc-cell-value strip-stat-num" style="font-size:12px;">34</span><span class="lc-group-label strip-stat-lbl" style="font-size:8px;">Reqs</span></div><div class="lc-cell strip-stat-cell st-good" data-tone="good" style="padding:2px 4px;"><span class="lc-cell-value strip-stat-num" style="font-size:12px;">28</span><span class="lc-group-label strip-stat-lbl" style="font-size:8px;">Sync</span></div></div>`,
    renderSpecimen: () => `
      <div class="lc-card project-strip" style="width:100%;max-width:270px;margin:0 auto;">
        <div class="strip-title-row">
          <span class="strip-title-cluster"><svg class="strip-brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><use href="#bm-reqcoon"/></svg><span class="strip-title sys-label-ui">reqcoon</span></span>
          <span data-part="reqcoon.project-details-btn" class="lc-button lc-button-small drawer-close spec-btn-sample" style="padding:3px 9px;">Details</span>
        </div>
        <div class="strip-stats">
          <div class="lc-cell strip-stat-cell"><span class="lc-cell-value strip-stat-num">34</span><span class="lc-group-label strip-stat-lbl">Reqs</span></div>
          <div class="lc-cell strip-stat-cell st-good" data-tone="good"><span class="lc-cell-value strip-stat-num">28</span><span class="lc-group-label strip-stat-lbl">Synced</span></div>
        </div>
        <div data-part="reqcoon.project-instructions" class="strip-rizz" style="padding:6px 4px 2px;">
          <div class="strip-rizz-head"><span class="lc-group-label strip-rizz-title"><span class="lc-diamond-pip rizz-badge-dot"></span>Instructions</span></div>
          <div class="strip-rizz-scopes"><span class="lc-meta-chip strip-rizz-pill"><strong>develop</strong><span>rules · 2 sk</span></span></div>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.project-details-btn",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-button",
    name: "Project Details Trigger",
    summary: "Opens the floating Project Dossier window (Overview, Gaps, and Coverage) for the inspected project.",
    explanation:
      "Launches a dedicated floating Project Dossier window with top-striped KPI tiles, Requirement & Alignment review ledgers, bulk fulfilment controls, and code coverage tabs.",
    anchor: "#projectDetailsBtn",
    renderMiniSpecimen: () => `<span class="lc-button lc-button-small drawer-close spec-btn-sample" style="padding:2px 8px;font-size:10.5px;">Details</span>`,
    renderSpecimen: () => `<div class="spec-row"><span class="lc-button lc-button-small drawer-close spec-btn-sample">Details</span></div>`,
  },
  {
    id: "reqcoon.project-instructions",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-card",
    name: "Project Instructions Ledger",
    summary: "Lists the Rizzstructions develop/use scopes and craft domains linked to the inspected project.",
    explanation:
      "Shows which always-on rules, skills, and craft domains govern this project. Click any domain chip to open its detailed rules window.",
    anchor: ".strip-rizz",
    renderMiniSpecimen: () => `<span class="lc-meta-chip strip-rizz-pill"><strong>develop</strong><span>2 sk</span></span>`,
    renderSpecimen: () => `
      <div class="strip-rizz" style="width:100%;max-width:250px;margin:0 auto;padding-top:8px;">
        <div class="strip-rizz-head"><span class="lc-group-label strip-rizz-title"><span class="lc-diamond-pip rizz-badge-dot"></span>Instructions</span></div>
        <div class="strip-rizz-scopes">
          <span class="lc-meta-chip strip-rizz-pill"><strong>develop</strong><span>rules · 2 sk</span></span>
          <span class="lc-meta-chip strip-rizz-pill"><strong>use</strong><span>1 sk</span></span>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.rules-bar",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-domain-chip",
    name: "Drafting Rules Bar",
    summary: "Docked Rizzstructions bar showing the General layer and craft domain capsule switches.",
    explanation:
      "Sits cleanly above the project constellation whenever Rizzstructions is connected and turned on. Hover or toggle any craft domain switch to highlight the project plaques it governs.",
    anchor: "#rizzRulesBar",
    renderMiniSpecimen: () =>
      `<span class="lc-domain-chip rizz-domain-chip active" role="switch" aria-checked="true" aria-pressed="true" style="padding:2px 7px 2px 4px;"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span class="rizz-chip-name">web</span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-rizz-btn rizz-general-btn"><span class="lc-diamond-pip rizz-badge-dot"></span><span class="rizz-general-lbl">General</span></span>
        <span class="lc-domain-chip rizz-domain-chip active" role="switch" aria-checked="true" aria-pressed="true"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span class="rizz-chip-name">web-design</span><span class="lc-count rizz-chip-count">3</span></span>
        <span class="lc-domain-chip rizz-domain-chip" role="switch" aria-checked="false" aria-pressed="false"><span class="lc-chip-track chip-track"><span class="lc-chip-thumb chip-thumb"></span></span><span class="rizz-chip-name">testing</span></span>
      </div>`,
  },

  /* ========================================================================
     SECTION 3 ROOT: DETAIL WINDOW
     ======================================================================== */
]
