/**
 * The floating detail windows: the entity that opens its own window above the canvas.
 *
 * The windows float, they stack and their title bar drags them. They are the
 * only part of the page that leaves the flow of the layout.
 */
export const WINDOWS_CSS = `  /* ==========================================================================
     THE FLOATING DETAIL WINDOWS — Ligne Claire Inspection Plates
     ========================================================================== */
  .floating-layer { position: fixed; inset: 0; z-index: 90; pointer-events: none; }
  .float-win { position: absolute; display: flex; flex-direction: column; width: min(520px, calc(100vw - 24px)); max-height: calc(100vh - 80px); background: var(--surface-window); border: 2px solid var(--ink-contour); border-radius: var(--radius-lg); box-shadow: inset 0 1px 0 var(--paper-catchlight), 6px 6px 0 var(--ink-shadow); pointer-events: auto; overflow: hidden; }
  .float-win.win-project { width: min(680px, calc(100vw - 24px)); }
  .float-win:focus { outline: none; }
  .float-win:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }
  .float-win-head { display: flex; align-items: center; gap: 10px; padding: 10px var(--space-4); background: var(--surface-panel); border-bottom: 2px solid var(--ink-contour); cursor: grab; flex-shrink: 0; }
  .float-win-head:active { cursor: grabbing; }
  .float-win-title { flex: 1 1 auto; min-width: 0; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 800; letter-spacing: -0.02em; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .float-win-info { width: 28px; height: 28px; flex-shrink: 0; font-size: var(--text-md); }
  .float-win-close { width: 28px; height: 28px; min-width: 28px; min-height: 28px; padding: 0; font-size: var(--text-md); line-height: 1; flex-shrink: 0; }
  .float-win-body { flex: 1; min-height: 0; overflow-y: auto; padding: var(--space-4); }
  @keyframes float-win-pulse { from { border-color: var(--accent-primary); box-shadow: 0 0 0 3px var(--accent-wash), 6px 6px 0 var(--ink-shadow); } to { border-color: var(--ink-contour); box-shadow: inset 0 1px 0 var(--paper-catchlight), 6px 6px 0 var(--ink-shadow); } }
  .float-win.pulse { animation: float-win-pulse 700ms ease-out; }

  .scope-badge { display: inline-flex; align-items: center; font-size: var(--text-xs); font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; padding: 3px 9px; border-radius: var(--radius-sm); flex-shrink: 0; font-family: var(--font-mono); box-shadow: 1px 2px 0 var(--ink-shadow); }
  .details-tabs { display: flex; gap: 6px; padding: 8px var(--space-3) 0; border-bottom: 2px solid var(--ink-contour); background: var(--surface-panel); flex-wrap: wrap; flex-shrink: 0; }
  .float-win-tabs:empty { display: none; }
  .win-tab { padding: 6px 13px; border: 2px solid transparent; border-bottom: none; border-radius: var(--radius-md) var(--radius-md) 0 0; background: transparent; color: var(--text-muted); font-size: var(--text-sm); font-weight: 700; box-shadow: none; margin-bottom: -2px; min-height: 30px; }
  .win-tab:hover:not(:disabled) { color: var(--text-primary); background: var(--surface-hover); border-color: var(--border-strong); transform: none; box-shadow: none; }
  .win-tab.active { background: var(--surface-window); color: var(--text-primary); border-color: var(--ink-contour); border-bottom: 2px solid var(--surface-window); font-weight: 800; }

  /* Revised Ligne Claire PROJECT:* Architectural Dossier */
  .proj-dossier { display: flex; flex-direction: column; gap: var(--space-3); margin-bottom: var(--space-3); }
  .proj-hero-card { background: var(--surface-base); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: 14px var(--space-4); box-shadow: 3px 3px 0 var(--ink-shadow); }
  .proj-hero-top { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
  .proj-id-eyebrow { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-primary); }
  .proj-hero-title { margin: 2px 0 0; font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 800; letter-spacing: -0.02em; color: var(--text-primary); line-height: 1.2; }
  .proj-hero-desc { margin: 8px 0 0; font-size: var(--text-md); color: var(--text-secondary); line-height: 1.55; }
  .proj-meta-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 10px; border-top: 1.5px solid var(--border-subtle); }
  .proj-meta-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: var(--radius-sm); background: var(--surface-sunken); border: 1.5px solid var(--border-subtle); font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-secondary); }
  .proj-meta-chip strong { color: var(--text-quiet); text-transform: uppercase; letter-spacing: 0.04em; font-weight: 800; }
  .proj-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .detail-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; margin: var(--space-3) 0; }
  /* Cohesive KPI tiles: uniform 2px ink contour + semantic 5px top band */
  .proj-kpi { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 10px 12px; border: 2px solid var(--ink-contour); border-top: 5px solid var(--border-control); border-radius: var(--radius-md); background: var(--surface-base); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); text-align: left; }
  .proj-kpi .kpi-val { font-family: var(--font-mono); font-size: 22px; font-weight: 700; line-height: 1.1; color: var(--text-primary); }
  .proj-kpi .kpi-lbl { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
  .proj-kpi.kpi-good { border-top-color: var(--status-aligned-border); }
  .proj-kpi.kpi-good .kpi-val { color: var(--status-aligned); }
  .proj-kpi.kpi-stale { border-top-color: var(--status-stale-border); }
  .proj-kpi.kpi-stale .kpi-val { color: var(--status-stale); }
  .proj-kpi.kpi-bad { border-top-color: var(--status-drifted-border); }
  .proj-kpi.kpi-bad .kpi-val { color: var(--status-drifted); }
  .proj-kpi.kpi-open { border-top-color: var(--status-unimplemented-border); }
  .proj-kpi.kpi-open .kpi-val { color: var(--status-unimplemented); }
  .proj-kpi.kpi-ai { border-top-color: var(--status-ai-draft-border); }
  .proj-kpi.kpi-ai .kpi-val { color: var(--status-ai-draft); }
  .proj-alert-strip { display: flex; flex-wrap: wrap; gap: 8px; }
  .proj-alert-btn { padding: 5px 10px; font-family: var(--font-mono); font-size: var(--text-xs); font-weight: 750; background: var(--surface-sunken); color: var(--text-primary); }
  .proj-review-duo { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
  .proj-ledger { background: var(--surface-base); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: 10px 12px; display: flex; flex-direction: column; gap: 7px; box-shadow: 2px 3px 0 var(--ink-shadow); }
  .proj-ledger-head { display: flex; align-items: center; justify-content: space-between; font-size: var(--text-xs); font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-secondary); padding-bottom: 6px; border-bottom: 1.5px solid var(--border-subtle); }
  .proj-ledger-sub { font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-quiet); }
  .proj-ledger-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: var(--font-mono); font-size: var(--text-xs); }
  .pl-who { color: var(--text-muted); font-weight: 700; text-transform: uppercase; font-size: var(--text-2xs); letter-spacing: 0.04em; }
  .pl-counts { display: inline-flex; align-items: center; gap: 10px; font-weight: 750; color: var(--text-primary); }
  .pl-good { color: var(--stamp-fulfilled); }
  .pl-bad { color: var(--stamp-violated); }
  .pl-muted { color: var(--text-quiet); font-weight: 600; }
  .proj-bulk-bar { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; background: var(--surface-panel); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); }
  .proj-bulk-bar .primary { width: 100%; }
  .proj-bulk-note { font-size: var(--text-xs); color: var(--text-muted); line-height: 1.35; }
  .proj-deps-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }
  .proj-dep-chip { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 10px; background: var(--surface-panel); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); text-align: left; }
  .proj-dep-name { font-family: var(--font-mono); font-size: var(--text-sm); font-weight: 800; color: var(--text-primary); }
  .proj-dep-kind { font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-muted); }
  .cov-bar { width: 100%; height: 10px; border-radius: var(--radius-pill); background: var(--surface-sunken); border: 1.5px solid var(--ink-contour); overflow: hidden; }
  .cov-fill { height: 100%; background: var(--btn-fulfilled-bg); transition: width 220ms ease; }

  .card { background: var(--surface-base); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: var(--card-padding); margin-bottom: var(--space-3); box-shadow: inset 0 1px 0 var(--paper-catchlight), 3px 3px 0 var(--ink-shadow); }
  .card:last-child { margin-bottom: 0; }
  .card.reqoncile-card { border-left: 5px solid var(--ext-reqoncile-stroke); }
  .card.rattorney-card { border-left: 5px solid var(--ext-rattorney-line); }
  .card h3 { margin: 0 0 var(--space-2); font-family: var(--font-display); font-size: var(--text-xl); font-weight: 700; letter-spacing: -0.015em; line-height: 1.32; color: var(--text-primary); }
  .card h3.detail-spec-text { font-family: var(--font-sans); font-size: var(--text-lg); font-weight: 500; letter-spacing: 0; line-height: 1.56; }
  .card h4 { margin: var(--space-3) 0 var(--space-2); font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.07em; font-weight: 700; }
  .detail-check-line { margin: 8px 0 var(--space-3); padding: 8px 11px; border-radius: var(--radius-sm); background: var(--surface-sunken); border: 1.5px solid var(--border-subtle); font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.5; }
  .detail-check-line strong { font-family: var(--font-mono); font-size: var(--text-2xs); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); margin-right: 6px; }
  .muted { color: var(--text-muted); font-size: var(--text-sm); }
  .quiet-id { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-quiet); font-weight: 700; }
  .mono { font-family: var(--font-mono); font-size: var(--text-sm); overflow-wrap: anywhere; }
  .card code { font-family: var(--font-mono); font-size: 0.9em; background: var(--surface-sunken); border: 1.5px solid var(--border-strong); border-radius: var(--radius-sm); padding: 0 5px; color: var(--text-primary); }

  .pill-row { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2); }
  .status-strip { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-3); }
  .status-strip .quiet-id { margin-left: auto; }

  /* Compact tinted cardstock banner with unboxed semantic SVG icon & high-contrast primary prose */
  .explain-box { display: flex; align-items: flex-start; gap: 10px; border-radius: var(--radius-md); padding: 10px 13px; margin-bottom: var(--space-3); font-size: var(--text-md); line-height: 1.52; border: 2px solid var(--ink-contour); border-left: 5px solid var(--border-control); background: var(--surface-panel); color: var(--text-primary); }
  .explain-box .explain-ico { flex: 0 0 auto; width: 16px; height: 16px; margin-top: 3px; color: var(--text-muted); }
  .explain-box .explain-copy { min-width: 0; flex: 1 1 auto; }
  .explain-box strong { color: var(--text-primary); font-weight: 700; }
  .explain-box.warn { background: var(--status-stale-bg); border-left-color: var(--status-stale-border); }
  .explain-box.warn .explain-ico, .explain-box.warn strong { color: var(--status-stale); }
  .explain-box.good { background: var(--status-aligned-bg); border-left-color: var(--status-aligned-border); }
  .explain-box.good .explain-ico, .explain-box.good strong { color: var(--status-aligned); }
  .explain-box.bad { background: var(--status-drifted-bg); border-left-color: var(--status-drifted-border); }
  .explain-box.bad .explain-ico, .explain-box.bad strong { color: var(--status-drifted); }
  .explain-box.open { background: var(--status-unimplemented-bg); border-left-color: var(--status-unimplemented-border); }
  .explain-box.open .explain-ico, .explain-box.open strong { color: var(--status-unimplemented); }
  .explain-box.aigen { background: var(--status-ai-draft-bg); border-left-color: var(--status-ai-draft-border); }
  .explain-box.aigen .explain-ico, .explain-box.aigen strong { color: var(--status-ai-draft); }

  .stat-rows { display: flex; flex-direction: column; gap: var(--space-2); margin: var(--space-3) 0 var(--space-1); }
  .stat-group { margin: var(--space-2) 0 0; font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; color: var(--text-muted); }
  .stat-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-2) 11px; border-radius: var(--radius-md); background: var(--surface-panel); border: 1.5px solid var(--ink-contour); font-size: var(--text-md); width: 100%; text-align: left; font-family: inherit; color: inherit; min-height: var(--control-min-size); box-shadow: none; }
  .stat-row.clickable { cursor: pointer; box-shadow: 0 2px 0 var(--btn-skirt); }
  .stat-row.clickable:hover { border-color: var(--ink-contour); background: var(--surface-hover); transform: translateY(-1px); box-shadow: 0 3px 0 var(--btn-skirt); }
  .stat-row:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }
  .stat-left { display: flex; align-items: center; gap: var(--space-2); }
  .stat-num { font-weight: 700; font-size: var(--text-lg); font-family: var(--font-mono); }

  .file-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr; gap: var(--space-2); }
  .float-win.is-wide .file-list { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
  .file-item { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-2) 11px; background: var(--surface-panel); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); width: 100%; text-align: left; font: inherit; color: inherit; box-shadow: none; }
  .file-item.clickable { cursor: pointer; box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); }
  .file-item.clickable:hover { border-color: var(--ink-contour); background: var(--surface-hover); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .file-item:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }
  .file-item .file-item-body { display: block; min-width: 0; flex: 1 1 auto; }
  .file-item .fname { display: block; font-weight: 700; color: var(--text-primary); font-size: var(--text-sm); line-height: 1.35; }
  .file-item .fdir { display: block; font-size: var(--text-xs); color: var(--text-muted); font-family: var(--font-mono); overflow-wrap: anywhere; margin-top: 2px; }
  .file-item .quiet-id { display: block; margin-top: 2px; }

  .card-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-2); flex-wrap: wrap; }
  .card-head h3 { margin: 0; }
  .scope-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: var(--space-2); }
  .scope-card { background: var(--surface-panel); border: 1.5px solid var(--ink-contour); border-radius: var(--radius-md); padding: 10px 11px; }
  .scope-card-head { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); font-weight: 750; margin-bottom: var(--space-2); flex-wrap: wrap; }
  .scope-kind { font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; padding: 2px 7px; border-radius: var(--radius-sm); border: 1.5px solid var(--ink-contour); }
  .scope-kind-develop { background: color-mix(in srgb, var(--kind-prq) 18%, transparent); color: var(--kind-prq); }
  .scope-kind-use { background: color-mix(in srgb, var(--kind-epi) 18%, transparent); color: var(--kind-epi); }
  .scope-name { font-weight: 650; color: var(--text-secondary); }
  .scope-stat { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); font-size: var(--text-sm); color: var(--text-muted); padding: 2px 0; }
  .skill-pills { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-top: var(--space-2); }
  .skill-pill { font-size: var(--text-xs); padding: 2px 8px; border-radius: var(--radius-pill); border: 1.5px solid var(--ink-contour); background: var(--surface-sunken); color: var(--text-secondary); text-decoration: none; font-weight: 600; }
  .skill-pill.missing { color: var(--status-drifted); border-color: var(--status-drifted-border); }
  button.skill-pill { min-height: 0; min-width: 0; font: inherit; font-size: var(--text-xs); font-weight: 650; cursor: pointer; box-shadow: none; }
  button.skill-pill:hover { border-color: var(--ink-contour); background: var(--surface-hover); color: var(--text-primary); transform: translateY(-1px); box-shadow: 0 2px 0 var(--btn-skirt); }

  details.tech { margin-top: var(--space-3); border-top: 1.5px solid var(--border-strong); padding-top: 10px; }
  details.tech summary { cursor: pointer; color: var(--text-muted); font-size: var(--text-sm); font-weight: 700; list-style: none; display: inline-flex; align-items: center; gap: var(--space-2); }
  details.tech summary:hover { color: var(--accent-primary); }
  details.tech summary::-webkit-details-marker { display: none; }
  details.tech summary::before { content: "▸"; display: inline-block; transition: transform var(--duration-fast) ease; }
  details.tech[open] summary::before { transform: rotate(90deg); }
  details.tech .tech-body { margin-top: var(--space-2); }

  table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  th, td { text-align: left; padding: 6px 7px; border-bottom: 1px solid var(--border-subtle); vertical-align: top; }
  th { color: var(--text-muted); font-weight: 700; font-size: var(--text-xs); text-transform: uppercase; }

  .detail-reviews-grid { display: grid; grid-template-columns: 1fr; gap: var(--space-3); margin-top: var(--space-3); }
  .float-win.is-wide .detail-reviews-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .detail-reviews-grid > .review-section { margin-top: 0; }
  .review-section { margin-top: var(--space-3); padding: var(--space-3); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-panel); box-shadow: inset 0 1px 0 var(--paper-catchlight), 2px 2px 0 var(--ink-shadow); }
  .review-section h4 { margin: 0 0 var(--space-2); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; color: var(--text-muted); }
  .review-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--space-2); }
  .review-cell { display: flex; flex-direction: column; gap: 5px; padding: 9px 10px; border-radius: var(--radius-sm); background: var(--surface-sunken); border: 1.5px solid var(--border-strong); }
  .review-cell-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .review-origin { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-quiet); }
  .review-verdict-row { display: inline-flex; align-items: center; gap: 6px; color: var(--text-primary); }
  .review-verdict-row .lc-icon { width: 15px; height: 15px; flex-shrink: 0; }
  .review-verdict { font-weight: 750; font-size: var(--text-sm); color: inherit; }
  .review-verdict-row.rv-good { color: var(--status-aligned); }
  .review-verdict-row.rv-bad { color: var(--status-drifted); }
  .review-verdict-row.rv-muted { color: var(--text-muted); }
  .review-evidence { font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.45; }
  .review-actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-3); }
  .review-note, .review-reason { flex: 1 1 100%; min-width: 160px; font: inherit; font-size: var(--text-sm); background: var(--surface-sunken); color: var(--text-primary); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: 6px 10px; min-height: 32px; }
  .review-hint { font-size: var(--text-xs); color: var(--text-quiet); margin-top: var(--space-2); line-height: 1.4; }
  .review-block { margin-top: var(--space-4); padding-top: var(--space-3); border-top: 1.5px solid var(--border-strong); }

  .proposal-card { margin-top: var(--space-3); padding: var(--space-2); border-radius: var(--radius-sm); background: var(--surface-sunken); border: 1.5px solid var(--ink-contour); }
  .proposal-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-2); margin-top: var(--space-2); }
  .proposal-cell { display: flex; flex-direction: column; gap: 3px; padding: var(--space-2); border-radius: var(--radius-sm); background: var(--surface-panel); border: 1.5px solid var(--border-strong); }
  .proposal-text { font-size: var(--text-sm); color: var(--text-primary); line-height: 1.4; max-height: 220px; overflow: auto; white-space: pre-wrap; }
  .proposal-reason { flex: 1; min-width: 160px; font: inherit; font-size: var(--text-sm); background: var(--surface-sunken); color: var(--text-primary); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: 6px 10px; min-height: var(--control-min-size); }

  .toast { position: fixed; left: var(--space-5); bottom: 54px; padding: 10px var(--space-4); border-radius: var(--radius-md); background: var(--surface-window); border: 2px solid var(--ink-contour); border-left: 6px solid var(--accent-primary); box-shadow: 4px 4px 0 var(--ink-shadow); color: var(--text-primary); font-size: var(--text-md); font-weight: 700; display: none; z-index: 50; max-width: min(520px, calc(100vw - 40px)); }
  .toast.error { border-left-color: var(--status-drifted); }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
  }

`
