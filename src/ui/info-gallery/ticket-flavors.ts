import { REQCOON_PROJECT_NAME, type ProjectFlavorEntry } from "./types.js"

export const TICKET_FLAVORS: ProjectFlavorEntry[] = [
  {
    id: "reqcoon.requirement-ticket",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-card-ticket",
    name: "Requirement Ticket",
    summary: "Multi-ply cardstock card with left kind stripe, full untruncated prose, and perforated inspection stub.",
    explanation:
      "Represents one Product Intent (PRQ), Epic (EPI), Use Case (UC), or System Requirement (SRQ). Clicking the card focuses its lineage in two dimming tiers without jumping the camera; clicking Details inside the right stub opens its floating Detail Window.",
    anchor: ".node-card",
    children: ["reqcoon.inspection-stub", "reqcoon.ai-provenance", "reqcoon.conduits"],
    renderMiniSpecimen: () => `
      <div class="lc-card-ticket node-card kind-srq" style="width:104px;min-height:36px;">
        <div class="lc-card-stripe node-stripe kind-srq" data-kind="srq"></div>
        <div style="padding:5px 7px;font-family:var(--font-mono);font-size:9.5px;font-weight:700;color:var(--text-primary);">SRQ-001</div>
      </div>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;gap:10px;">
        <div class="lc-card-ticket is-selected node-card kind-srq selected" style="width:100%;">
          <div class="lc-card-stripe node-stripe kind-srq" data-kind="srq"></div>
          <div class="lc-card-body node-body" style="padding:11px 13px;">
            <div class="lc-card-meta node-meta-row">
              <span class="node-id-head">SRQ-038</span>
              <span data-part="reqcoon.ai-provenance" class="lc-provenance-mark provenance-mark" style="padding:2px 4px;"><svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg><span>AI-drafted</span></span>
              <span data-part="reqcoon.conduits" class="node-ext-tags" style="padding:2px;"><span class="lc-meta-chip conduit-marker-tag" data-tone="warn" style="height:20px;font-size:9.5px;padding:0 5px;">L2 ✓</span><span class="lc-meta-chip conduit-pen-tag" data-tone="good" style="height:20px;font-size:9.5px;padding:0 5px;">WIP · 1</span></span>
            </div>
            <div class="lc-card-prose node-title req-hero" style="font-size:14px;line-height:1.5;">The system shall preserve the clicked card position while sibling branches dim smoothly in two tiers.</div>
          </div>
          <div data-part="reqcoon.inspection-stub" class="lc-card-stub node-stub" style="width:132px;flex:0 0 132px;padding:8px;gap:6px;">
            <span class="lc-stub-notch top stub-notch stub-notch-top"></span>
            <span class="lc-button lc-button-small node-open" style="min-height:26px;font-size:12px;">Details</span>
            <div class="node-tags">
              <span class="lc-telemetry-tag telemetry-tag st-aligned" style="height:21px;font-size:9.5px;"><span class="lc-telemetry-led telemetry-led"></span>Synced</span>
              <span class="lc-review-pill review-pill rp-req rp-accepted rp-good rp-human"><span class="rp-key">Req</span><span class="rp-val">Accepted</span></span>
            </div>
            <span class="lc-stub-notch bot stub-notch stub-notch-bot"></span>
          </div>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.inspection-stub",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-card-ticket",
    name: "Perforated Inspection Stub",
    summary: "Ben-Day halftone right stub holding the Details trigger, automated telemetry, and review pills.",
    explanation:
      "All hover, active-camera, and error borders stay localized inside this perforated right stub so the requirement prose on the left remains calm and legible. Drill into either tag below for details.",
    anchor: ".node-open",
    children: ["reqcoon.telemetry-tag", "reqcoon.review-pills"],
    renderMiniSpecimen: () => `
      <div class="lc-card-stub node-stub" style="width:86px;padding:5px;border:1.5px dashed var(--border-strong);border-radius:4px;">
        <span class="lc-button lc-button-small node-open" style="min-height:20px;font-size:10px;padding:1px 4px;">Details</span>
      </div>`,
    renderSpecimen: () => `
      <div class="lc-card-stub node-stub" style="width:196px;margin:0 auto;border:2px solid var(--ink-contour);border-left:2px dashed var(--border-strong);border-radius:var(--radius-md);padding:12px;gap:9px;">
        <span class="lc-button lc-button-small node-open">Details</span>
        <div class="node-tags" style="gap:7px;">
          <span data-part="reqcoon.telemetry-tag" class="lc-telemetry-tag telemetry-tag st-aligned" style="width:100%;"><span class="lc-telemetry-led telemetry-led"></span>Synced</span>
          <div data-part="reqcoon.review-pills" style="display:flex;flex-direction:column;gap:5px;padding:2px;">
            <span class="lc-review-pill review-pill rp-req rp-accepted rp-good rp-human" style="width:100%;justify-content:space-between;"><span class="rp-key">Req</span><span class="rp-val">Accepted</span></span>
            <span class="lc-review-pill review-pill rp-align rp-drifted rp-bad" style="width:100%;justify-content:space-between;"><span class="rp-key">Align</span><span class="rp-val">Drifted</span></span>
          </div>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.telemetry-tag",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-telemetry-tag",
    name: "Automated Telemetry Tag",
    summary: "Machine-computed alignment status with a square LED and semantic left pigment rail.",
    explanation:
      "Reports the truthful automated status derived from file hashes, functional test runs, and Layer 2 audits. Merely stale items stay quiet on the stub so broken and synced items stand out immediately.",
    anchor: ".telemetry-tag",
    renderMiniSpecimen: () =>
      `<span class="lc-telemetry-tag telemetry-tag st-aligned" style="height:22px;font-size:10px;padding:0 6px;"><span class="lc-telemetry-led telemetry-led"></span>Synced</span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-telemetry-tag telemetry-tag st-aligned"><span class="lc-telemetry-led telemetry-led"></span>Synced</span>
        <span class="lc-telemetry-tag telemetry-tag st-stale"><span class="lc-telemetry-led telemetry-led"></span>Needs review</span>
        <span class="lc-telemetry-tag telemetry-tag st-drifted"><span class="lc-telemetry-led telemetry-led"></span>Broken</span>
        <span class="lc-telemetry-tag telemetry-tag st-unimplemented"><span class="lc-telemetry-led telemetry-led"></span>Planned</span>
      </div>`,
  },
  {
    id: "reqcoon.review-pills",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-review-pill",
    name: "Requirement & Alignment Pills",
    summary: "Compact read-only summary of Requirement validity (Req) and Code fulfilment (Align).",
    explanation:
      "Shows the two independent review tracks side by side: Req records whether the requirement itself is sound/accepted, and Align records whether today's code fulfills it. Open the Detail Window to inspect evidence or record a verdict.",
    anchor: ".review-pill",
    renderMiniSpecimen: () =>
      `<span class="lc-review-pill review-pill rp-req rp-accepted rp-good rp-human" style="font-size:9.5px;height:20px;"><span class="rp-key">Req</span><span class="rp-val">Accepted</span></span>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:210px;margin:0 auto;gap:8px;">
        <span class="lc-review-pill review-pill rp-req rp-accepted rp-good rp-human" style="justify-content:space-between;"><span class="rp-key">Req</span><span class="rp-val">Accepted</span></span>
        <span class="lc-review-pill review-pill rp-align rp-drifted rp-bad" style="justify-content:space-between;"><span class="rp-key">Align</span><span class="rp-val">Drifted</span></span>
      </div>`,
  },
  {
    id: "reqcoon.ai-provenance",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-provenance-mark",
    name: "AI-drafted Provenance",
    summary: "Optically centered 4-point SVG star noting agent-authored requirement drafts.",
    explanation:
      "Flags a requirement drafted automatically by an AI agent and awaiting your review. Provenance never overwrites automated alignment status — both remain visible together.",
    anchor: ".provenance-mark",
    renderMiniSpecimen: () =>
      `<span class="lc-provenance-mark provenance-mark"><svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg><span>AI-drafted</span></span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <span class="lc-provenance-mark provenance-mark" style="font-size:13px;"><svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg><span>AI-drafted</span></span>
      </div>`,
  },
  {
    id: "reqcoon.conduits",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-graph-edge",
    name: "Extension Conduits",
    summary: "Parallel Reqoncile semantic audit wash and Rattorney WIP traces running beside edges.",
    explanation:
      "Connected workspace tools draw along lineage edges without overlapping Reqcoon's core schematic lines. Each extension conduit can be toggled independently from the Top Bar.",
    anchor: ".conduit-marker-flow",
    children: ["reqcoon.marker-conduit", "reqcoon.pen-conduit"],
    renderMiniSpecimen: () =>
      `<span class="spec-row"><span class="lc-meta-chip conduit-marker-tag" data-tone="warn" style="height:20px;font-size:9.5px;padding:0 5px;">L2 ✓</span><span class="lc-meta-chip conduit-pen-tag" data-tone="good" style="height:20px;font-size:9.5px;padding:0 5px;">WIP</span></span>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;max-width:260px;margin:0 auto;gap:12px;">
        <div data-part="reqcoon.marker-conduit" class="spec-row" style="justify-content:space-between;padding:8px 10px;border:1.5px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--surface-panel);">
          <svg width="96" height="22" viewBox="0 0 96 22" aria-hidden="true"><path class="conduit-marker-flow" fill="none" stroke="var(--ext-reqoncile-wash)" stroke-width="6" stroke-linecap="round" opacity="0.34" d="M4 11 L92 11"/></svg>
          <span class="lc-meta-chip conduit-marker-tag" data-tone="warn">L2 ✓</span>
        </div>
        <div data-part="reqcoon.pen-conduit" class="spec-row" style="justify-content:space-between;padding:8px 10px;border:1.5px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--surface-panel);">
          <svg width="96" height="22" viewBox="0 0 96 22" aria-hidden="true"><path class="conduit-pen-flow" fill="none" stroke="var(--ext-rattorney-line)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 3" d="M4 11 L86 11"/><circle class="conduit-pen-dot" fill="var(--ext-rattorney-line)" cx="86" cy="11" r="3.5"/></svg>
          <span class="lc-meta-chip conduit-pen-tag" data-tone="good">WIP · 1</span>
        </div>
      </div>`,
  },
  {
    id: "reqcoon.marker-conduit",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-graph-edge",
    name: "Reqoncile Audit Wash",
    summary: "Broad amber semantic audit wash and L2 badge from Reqoncile.",
    explanation:
      "Shows that Reqoncile has run a Layer 2 semantic audit along this lineage. A strong amber wash highlights drifted findings; toggle via the Reqoncile switch in the Top Bar.",
    anchor: ".conduit-marker-flow",
    renderMiniSpecimen: () =>
      `<span class="lc-meta-chip conduit-marker-tag" data-tone="warn" style="height:20px;font-size:9.5px;padding:0 6px;">L2 ✓</span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <svg width="110" height="28" viewBox="0 0 110 28" aria-hidden="true"><path class="conduit-marker-flow" fill="none" stroke="var(--ext-reqoncile-wash)" stroke-width="6" stroke-linecap="round" opacity="0.34" d="M6 14 L104 14"/></svg>
        <span class="lc-meta-chip conduit-marker-tag" data-tone="warn">L2 ✓</span>
      </div>`,
  },
  {
    id: "reqcoon.pen-conduit",
    project: REQCOON_PROJECT_NAME,
    kind: "leaf",
    coreComponent: "lc-graph-edge",
    name: "Rattorney WIP Trace",
    summary: "Fine pine-green work-in-progress trace and WIP badge from Rattorney.",
    explanation:
      "Runs parallel beside the Reqoncile wash (never colliding on top of it) whenever an agent session tracked by Rattorney is actively working on this requirement.",
    anchor: ".conduit-pen-flow",
    renderMiniSpecimen: () =>
      `<span class="lc-meta-chip conduit-pen-tag" data-tone="good" style="height:20px;font-size:9.5px;padding:0 6px;">WIP · 1</span>`,
    renderSpecimen: () => `
      <div class="spec-row">
        <svg width="110" height="28" viewBox="0 0 110 28" aria-hidden="true"><path class="conduit-pen-flow" fill="none" stroke="var(--ext-rattorney-line)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 3" d="M6 14 L98 14"/><circle class="conduit-pen-dot" fill="var(--ext-rattorney-line)" cx="98" cy="14" r="3.5"/></svg>
        <span class="lc-meta-chip conduit-pen-tag" data-tone="good">WIP · 1</span>
      </div>`,
  },

  /* ---- Main Canvas -> Schematic Edges & Focus ---- */
  {
    id: "reqcoon.schematic-edges",
    project: REQCOON_PROJECT_NAME,
    kind: "component",
    coreComponent: "lc-graph-edge",
    name: "Schematic Edges & Focus",
    summary: "Orthogonal lineage connectors, sticky parent tracking, and Clear focus button.",
    explanation:
      "Left-to-right orthogonal brackets connect PRQ → EPI → UC → SRQ with sticky ancestors that glide beside the active child as you scroll. Click any card to dim peers in two tiers without hiding them.",
    anchor: ".g-edge",
    children: ["reqcoon.clear-focus"],
    renderMiniSpecimen: () =>
      `<svg width="78" height="28" viewBox="0 0 78 28" aria-hidden="true"><path class="lc-graph-edge is-active g-edge hi" d="M4 14 L70 14"/><polygon class="lc-graph-arrow is-active edge-arrow-hi" points="66,9 74,14 66,19"/></svg>`,
    renderSpecimen: () => `
      <div class="spec-col" style="width:100%;gap:14px;align-items:center;">
        <svg width="240" height="58" viewBox="0 0 240 58" aria-hidden="true">
          <rect x="6" y="15" width="66" height="28" rx="6" fill="var(--surface-raised)" stroke="var(--ink-contour)" stroke-width="2"/>
          <rect x="168" y="15" width="66" height="28" rx="6" fill="var(--surface-raised)" stroke="var(--ink-contour)" stroke-width="2"/>
          <path class="lc-graph-edge is-active g-edge hi" d="M72 29 L120 29 L120 29 L164 29"/>
          <polygon class="lc-graph-arrow is-active edge-arrow-hi" points="160,24 168,29 160,34"/>
        </svg>
        <span data-part="reqcoon.clear-focus" class="lc-button lc-button-small full-graph-btn spec-inline">Clear focus</span>
      </div>`,
  },
]
