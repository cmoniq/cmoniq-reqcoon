import { REQCOON_PROJECT_NAME, type ProjectFlavorEntry } from "./types.js"

export const DETAIL_WINDOW_FLAVORS: ProjectFlavorEntry[] = [
  {
    id: "reqcoon.section.detail-window",
    project: REQCOON_PROJECT_NAME,
    kind: "section",
    coreComponent: "lc-floating-window",
    name: "Detail Window",
    summary: "Draggable floating inspection plate showing explanations, both review ledgers, verdict actions, and linked files.",
    explanation:
      "Every requirement, file, project, or skill opens its own floating Detail Window automatically placed in the best available full-size slot without covering its origin card. Multiple windows can stay open side by side.",
    anchor: ".float-win",
    children: [
      "reqcoon.window-title-bar",
      "reqcoon.folder-tabs",
      "reqcoon.explain-box",
      "reqcoon.review-sections",
    ],
    renderSpecimen: () => `
      <div class="lc-floating-window float-win spec-mini-win" style="width:100%;max-width:340px;margin:0 auto;">
        <div data-part="reqcoon.window-title-bar" class="lc-window-head float-win-head" style="cursor:default;">
          <span class="lc-kind-badge scope-badge kind-srq" data-kind="srq">SRQ</span>
          <span class="lc-window-title float-win-title" style="font-size:14px;">SRQ-038</span>
          <span class="lc-docs-link docs-link" style="min-height:22px;padding:1px 7px;font-size:11px;">Docs</span>
          <span class="lc-info-trigger info-trigger float-win-info">i</span>
          <span class="lc-icon-button is-quiet float-win-close spec-btn-sample" style="padding:1px 6px;">✕</span>
        </div>
        <div data-part="reqcoon.folder-tabs" class="lc-window-tabs details-tabs" style="padding:6px 10px 0;">
          <span class="lc-win-tab win-tab active" aria-selected="true" style="font-size:11.5px;padding:3px 9px;min-height:0;">Overview</span>
          <span class="lc-win-tab win-tab" aria-selected="false" style="font-size:11.5px;padding:3px 9px;min-height:0;">Gaps</span>
          <span class="lc-win-tab win-tab" aria-selected="false" style="font-size:11.5px;padding:3px 9px;min-height:0;">Coverage</span>
        </div>
        <div style="padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div data-part="reqcoon.explain-box" class="lc-explain-box explain-box good" style="margin:0;padding:7px 9px;font-size:11.5px;">
            <svg class="lc-icon explain-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg>
            <div class="explain-copy"><strong>Up to date:</strong> Audit matches today's files.</div>
          </div>
          <div data-part="reqcoon.review-sections" class="lc-cell review-section" style="margin:0;padding:8px;">
            <h4 style="margin:0 0 6px;">Requirement review</h4>
            <div class="review-grid" style="gap:6px;">
              <div class="lc-verdict-cell review-cell" data-tone="good" style="padding:5px 7px;"><span class="lc-group-label review-origin">Agent</span><span class="lc-verdict-line review-verdict" style="font-size:12px;">Sound</span></div>
              <div class="lc-verdict-cell review-cell" data-tone="good" style="padding:5px 7px;"><span class="lc-group-label review-origin">Human</span><span class="lc-verdict-line review-verdict" style="font-size:12px;">Accepted</span></div>
            </div>
          </div>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.window-title-bar",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-floating-window",
    name: "Title Bar & Actions",
    summary: "Draggable window header carrying entity kind badge, title, external Docs link, section info, and close.",
    explanation:
      "Drag any empty area of the title bar to reposition the window; click anywhere in the window to bring it in front of sibling windows.",
    anchor: ".float-win-head",
    children: ["reqcoon.docs-link"],
    renderMiniSpecimen: () =>
      `<span class="lc-kind-badge scope-badge kind-srq" data-kind="srq" style="font-size:10px;padding:2px 6px;">SRQ</span>`,
    renderSpecimen: () => `
      <div class="lc-window-head float-win-head" style="width:100%;max-width:300px;margin:0 auto;border:2px solid var(--ink-contour);border-radius:var(--radius-md);cursor:default;">
        <span class="lc-kind-badge scope-badge kind-system" data-kind="system">PROJECT</span>
        <span class="lc-window-title float-win-title" style="font-size:14px;">simon-workbench</span>
        <span data-part="reqcoon.docs-link" class="lc-docs-link docs-link" style="min-height:24px;padding:2px 8px;font-size:11.5px;">Docs</span>
        <span class="lc-info-trigger info-trigger float-win-info">i</span>
        <span class="lc-icon-button is-quiet float-win-close spec-btn-sample" style="padding:2px 7px;">✕</span>
      </div>`,
  },
  {
    id: "reqcoon.docs-link",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-button",
    name: "Docs Link",
    summary: "Opens the project's external documentation site in a new browser tab.",
    explanation:
      "Shown in the window header whenever the project manifest configures a `docs_url`.",
    anchor: ".float-win-docs",
    renderMiniSpecimen: () => `<span class="lc-docs-link docs-link" style="min-height:22px;padding:1px 7px;font-size:10.5px;">Docs</span>`,
    renderSpecimen: () => `<div class="spec-row"><span class="lc-docs-link docs-link">Docs</span></div>`,
  },
  {
    id: "reqcoon.folder-tabs",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-window-tabs",
    name: "Folder Tabs",
    summary: "Folder-style tabs switching Project Dossier windows between Overview, Gaps & To-Do, and Code Coverage.",
    explanation:
      "The active tab merges seamlessly into the window body below (`margin-bottom: -2px`), organizing project-wide KPIs, missing links, and file coverage without leaving the window.",
    anchor: ".float-win-tabs",
    renderMiniSpecimen: () =>
      `<span class="lc-win-tab win-tab active" aria-selected="true" style="font-size:10px;padding:2px 7px;min-height:0;border:1.5px solid var(--ink-contour);border-radius:4px;">Overview</span>`,
    renderSpecimen: () => `
      <div class="lc-window-tabs details-tabs" style="width:100%;max-width:290px;margin:0 auto;padding:8px 10px 0;border:2px solid var(--ink-contour);border-radius:var(--radius-sm);">
        <span class="lc-win-tab win-tab active" aria-selected="true" style="font-size:12.5px;padding:5px 11px;min-height:0;">Overview</span>
        <span class="lc-win-tab win-tab" aria-selected="false" style="font-size:12.5px;padding:5px 11px;min-height:0;">Gaps (3)</span>
        <span class="lc-win-tab win-tab" aria-selected="false" style="font-size:12.5px;padding:5px 11px;min-height:0;">Coverage</span>
      </div>`,
  },
  {
    id: "reqcoon.explain-box",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-explain-box",
    name: "Explain Box",
    summary: "Compact tinted cardstock banner explaining why a requirement is in its current state.",
    explanation:
      "Pairs a `5px` semantic left rail and an unboxed `16×16` SVG status icon with crisp primary prose explaining test results, file-hash staleness, partial implementation progress, or AI-draft provenance.",
    anchor: ".explain-box",
    renderMiniSpecimen: () =>
      `<div class="lc-explain-box explain-box good" style="margin:0;padding:4px 6px;font-size:9.5px;gap:4px;"><svg class="lc-icon explain-ico" viewBox="0 0 16 16" style="width:12px;height:12px;margin-top:1px;" aria-hidden="true"><use href="#ico-st-aligned"/></svg><div class="explain-copy"><strong>Synced</strong></div></div>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;max-width:320px;margin:0 auto;gap:8px;">
        <div class="lc-explain-box explain-box good" style="margin:0;padding:8px 11px;font-size:12.5px;"><svg class="lc-icon explain-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg><div class="explain-copy"><strong>Up to date:</strong> Audit matches today's files.</div></div>
        <div class="lc-explain-box explain-box warn" style="margin:0;padding:8px 11px;font-size:12.5px;"><svg class="lc-icon explain-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-stale"/></svg><div class="explain-copy"><strong>Needs an audit:</strong> Files changed since the last run.</div></div>
        <div class="lc-explain-box explain-box bad" style="margin:0;padding:8px 11px;font-size:12.5px;"><svg class="lc-icon explain-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-drifted"/></svg><div class="explain-copy"><strong>Broken:</strong> A linked file is missing or test failed.</div></div>
      </div>`,
  },
  {
    id: "reqcoon.review-sections",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-review-pill",
    name: "Requirement & Alignment Review",
    summary: "Two independent side-by-side Agent vs. Human ledgers paired with filled AAA verdict buttons.",
    explanation:
      "Separates two distinct decisions so neither overwrites the other: Requirement Review asks whether the requirement text itself is valid (Accept / Dispute), while Alignment Review asks whether today's implementation fulfills it (Mark Fulfilled / Mark Violated).",
    anchor: ".review-section",
    children: ["reqcoon.verdict-buttons"],
    renderMiniSpecimen: () =>
      `<span class="spec-row"><span class="lc-button lc-button-small lc-button-primary primary spec-btn-sample" style="padding:2px 6px;font-size:9.5px;">Accept</span><span class="lc-button lc-button-small lc-button-danger danger spec-btn-sample" style="padding:2px 6px;font-size:9.5px;">Dispute</span></span>`,
    renderSpecimen: () => `
      <div class="lc-cell review-section" style="width:100%;max-width:320px;margin:0 auto;">
        <h4>Alignment review</h4>
        <div class="review-grid">
          <div class="lc-verdict-cell review-cell" data-tone="good"><span class="lc-group-label review-origin">Agent</span><span class="lc-verdict-line review-verdict">Aligned</span></div>
          <div class="lc-verdict-cell review-cell" data-tone="good"><span class="lc-group-label review-origin">Human</span><span class="lc-verdict-line review-verdict">Fulfilled</span></div>
        </div>
        <div data-part="reqcoon.verdict-buttons" class="review-actions" style="padding:3px;">
          <span class="lc-button lc-button-primary primary spec-btn-sample">Mark Fulfilled</span>
          <span class="lc-button lc-button-danger danger spec-btn-sample">Mark Violated</span>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.verdict-buttons",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-button",
    name: "Verdict Action Buttons",
    summary: "Filled deep pine-green and brick-crimson WCAG AAA buttons for recording human review verdicts.",
    explanation:
      "Records your human review verdict directly into the records service without mutating `.specify/` source files. High-contrast matte green and crimson fills make positive vs. negative verdicts unmistakable.",
    anchor: "[data-review-action]",
    renderMiniSpecimen: () =>
      `<span class="spec-row"><span class="lc-button lc-button-small lc-button-primary primary spec-btn-sample" style="padding:2px 6px;font-size:9.5px;">Fulfilled</span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-button lc-button-primary primary spec-btn-sample">Accept</span>
        <span class="lc-button lc-button-danger danger spec-btn-sample">Dispute</span>
        <span class="lc-button lc-button-primary primary spec-btn-sample">Mark Fulfilled</span>
        <span class="lc-button lc-button-danger danger spec-btn-sample">Mark Violated</span>
      </div>`,
  },
]
