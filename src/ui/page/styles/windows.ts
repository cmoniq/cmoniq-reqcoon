/**
 * Layout-only positioning and grids for floating detail windows, project dossier,
 * review ledgers, proposals, and toast notifications
 * (all card, panel, KPI, button, input, and toast looks come from core.css and components.css).
 */
export const WINDOWS_CSS = `
  .floating-layer { position: fixed; inset: 0; z-index: 90; pointer-events: none; }
  .float-win { position: absolute; display: flex; flex-direction: column; width: min(520px, calc(100vw - 24px)); max-height: calc(100vh - 80px); pointer-events: auto; }
  .float-win.win-project { width: min(680px, calc(100vw - 24px)); }
  .float-win-head { flex-shrink: 0; }
  .float-win-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .float-win-body { flex: 1; min-height: 0; overflow-y: auto; padding: var(--space-4); }
  .float-win-tabs { flex-wrap: wrap; flex-shrink: 0; }
  .float-win-tabs:empty { display: none; }

  .proj-dossier { display: flex; flex-direction: column; gap: var(--space-3); margin-bottom: var(--space-3); }
  .proj-hero-top { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
  .proj-hero-title { margin: 2px 0 0; }
  .proj-hero-desc { margin: 8px 0 0; }
  .proj-meta-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 10px; }
  .proj-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .detail-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; margin: var(--space-3) 0; }
  .proj-alert-strip { display: flex; flex-wrap: wrap; gap: 8px; }
  .proj-review-duo { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
  .proj-ledger-body { display: flex; flex-direction: column; gap: 7px; }
  .proj-ledger-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .proj-bulk-bar .lc-button-primary { width: 100%; }
  .proj-deps-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }

  .card { margin-bottom: var(--space-3); }
  .card:last-child { margin-bottom: 0; }
  .detail-check-line { margin: 8px 0 var(--space-3); }
  .pill-row { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2); }
  .status-strip { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-3); }
  .status-strip .quiet-id { margin-left: auto; }
  .explain-box { margin-bottom: var(--space-3); }
  .stat-rows { display: flex; flex-direction: column; gap: var(--space-2); margin: var(--space-3) 0 var(--space-1); }
  .stat-left { display: flex; align-items: center; gap: var(--space-2); }
  .float-win.is-wide .file-list { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
  .scope-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: var(--space-2); }
  .scope-card-head { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-2); flex-wrap: wrap; }
  .scope-stat { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding: 2px 0; }
  .skill-pills { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-top: var(--space-2); }
  .tech { margin-top: var(--space-3); }

  .detail-reviews-grid { display: grid; grid-template-columns: 1fr; gap: var(--space-3); margin-top: var(--space-3); }
  .float-win.is-wide .detail-reviews-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .review-section { margin-top: var(--space-3); }
  .detail-reviews-grid > .review-section { margin-top: 0; }
  .review-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--space-2); }
  .review-cell-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .review-actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-3); }
  .review-note, .review-reason { flex: 1 1 100%; min-width: 160px; }
  .review-hint { margin-top: var(--space-2); }
  .review-block { margin-top: var(--space-4); padding-top: var(--space-3); }

  .proposal-card { margin-top: var(--space-3); }
  .proposal-grid { margin-top: var(--space-2); }
  .proposal-reason { flex: 1; min-width: 160px; }

  .toast { position: fixed; left: var(--space-5); bottom: 54px; z-index: 50; }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
  }
`
