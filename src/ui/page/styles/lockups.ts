/**
 * Layout-only positioning for the canvas world header, project lockup slot,
 * inline filters, and column headers (all brand lockup and column-head looks live
 * in lockups.css and components.css).
 */
export const LOCKUPS_CSS = `
  .canvas-world-header { position: absolute; left: 0; top: 0; z-index: 12; transform-origin: 0 0; pointer-events: none; }
  .canvas-header { position: absolute; left: 36px; top: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 0; width: max-content; max-width: min(1160px, calc(100vw - 96px)); pointer-events: none; }
  .canvas-lockup-host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); min-height: 56px; max-width: 100%; pointer-events: auto; }
  .canvas-version-badge { flex: 0 1 auto; }
  .canvas-filters-toggle-row { display: inline-flex; align-items: center; gap: 8px; pointer-events: none; }
  .canvas-filters-toggle-row button { pointer-events: auto; }
  .canvas-filters { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; width: min(1140px, calc(100vw - 96px)); max-width: 100%; pointer-events: none; }
  .canvas-filters[hidden] { display: none; }
  .canvas-filter-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; white-space: normal; width: 100%; max-width: 100%; pointer-events: none; }
  .canvas-filter-row .filter-bar { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1 1 auto; min-width: 0; pointer-events: none; }
  .canvas-filter-row .chip { pointer-events: auto; }
  .canvas-filter-lbl { width: 94px; flex: 0 0 94px; user-select: none; }
  .canvas-filter-div { height: 18px; margin: 0 3px; }
  .canvas-world-header .tier-filter-bar { position: absolute; left: 0; top: 190px; height: 34px; display: block; pointer-events: none; }
  .tier-col-head { position: absolute; top: 2px; transform: translateX(-50%); min-width: 220px; white-space: nowrap; pointer-events: auto; }
`
