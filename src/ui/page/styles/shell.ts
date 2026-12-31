/**
 * Layout-only shell, canvas viewport, camera HUD, and card frame geometry
 * (all visual looks come from core.css and components.css).
 */
export function renderShellCss(galleryCss: string): string {
  return `
  .app-shell { display: flex; flex-direction: column; height: 100vh; width: 100%; }
  .top-bar { position: relative; z-index: 90; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "left right"; }
  .top-zone { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .top-zone-left { grid-area: left; justify-content: flex-start; flex-wrap: wrap; }
  .top-zone-right { grid-area: right; justify-self: end; flex-wrap: wrap; max-width: 100%; }
  .brand-cluster { display: inline-flex; align-items: center; gap: var(--space-3); flex: 0 0 auto; }
  .spacer { flex: 1; }
  .top-tools { position: relative; display: flex; align-items: center; gap: var(--space-2); flex: 0 0 auto; flex-wrap: wrap; }
  .tier-filter-bar { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .tier-filter-bar[hidden], #tierFilterDivider[hidden] { display: none; }
  .filter-trigger { display: inline-flex; align-items: center; gap: var(--space-1); flex: 0 0 auto; }
  .filter-badge[hidden] { display: none; }
  .filters-popover { position: absolute; top: calc(100% + 8px); left: 0; z-index: 60; width: 320px; max-height: min(70vh, 520px); overflow-y: auto; }
  .filters-popover[hidden] { display: none; }
  .cockpits-palette-dialog { inline-size: min(560px, calc(100vw - 24px)); }
  .cockpits-palette-body { display: grid; gap: var(--space-3); }
  .cockpits-palette-list { display: grid; gap: var(--space-3); }
  .cockpits-palette-group { display: grid; gap: var(--space-1); }
  .cockpits-palette-foot { justify-content: flex-start; }
  .filter-group { margin-bottom: var(--space-3); }
  .filter-bar { display: flex; gap: var(--space-1); flex-wrap: wrap; }
  .file-mode-bar { display: flex; gap: var(--space-1); align-items: center; flex-wrap: wrap; }
  .filters-foot { display: flex; justify-content: flex-end; padding-top: var(--space-2); }
  .filters-foot .chip[hidden], .chip[hidden] { display: none; }
  .ext-bar { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .ext-bar[hidden] { display: none; }
${galleryCss}
  .left-col { display: flex; flex-direction: column; flex: 1 1 auto; height: 100%; min-width: 0; min-height: 0; }
  .stage-body { position: relative; flex: 1; min-height: 0; overflow: hidden; }
  .system-map-panel { display: flex; flex-direction: column; width: 100%; height: 100%; overflow: auto; padding: var(--space-4); gap: var(--space-3); box-sizing: border-box; }
  .system-map-panel[hidden] { display: none; }
  .system-map-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; }
  .system-map-head-left { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; min-width: 0; }
  .system-map-head-actions { display: flex; align-items: center; gap: var(--space-2); flex-shrink: 0; }
  .system-map-mount { flex: 1 1 auto; min-height: 0; }
  .graph-viewport { width: 100%; height: 100%; overflow: hidden; cursor: grab; position: relative; }
  .graph-viewport.dragging { cursor: grabbing; }
  .full-graph-btn { position: absolute; top: var(--space-3); right: var(--space-3); z-index: 4; }
  .full-graph-btn[hidden] { display: none; }
  svg#chainSvg { width: 100%; height: 100%; display: block; user-select: none; }

  .cam-overlay { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 5; pointer-events: none; overflow: visible; }
  .cam-dir-guide { pointer-events: auto; }
  .cam-hud { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); z-index: 6; max-width: calc(100% - 24px); flex-wrap: nowrap; }
  .cam-hud[hidden] { display: none; }
  .cam-breadcrumb { min-width: 0; overflow-x: auto; white-space: nowrap; scrollbar-width: none; }
  .cam-breadcrumb::-webkit-scrollbar { display: none; }
  .cam-controls { display: flex; align-items: center; gap: var(--space-2); flex-shrink: 0; }
  .cam-pos { min-width: 38px; text-align: center; padding: 0 4px; }
  .cam-issue-btn, .cam-mode-btn { white-space: nowrap; }

  .node-frame { box-sizing: border-box; position: relative; }
  .node-card { width: 100%; height: 100%; cursor: pointer; overflow: visible; text-align: left; }
  .node-meta-row { min-height: 18px; }
  .node-rollup { margin-left: auto; }
  .node-ext-tags { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
  .node-tags { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; }
  .node-open { width: 100%; justify-content: center; }
  .node-stub .lc-telemetry-tag, .node-stub .lc-review-pill, .node-stub .lc-attention-mark { width: 100%; }
  .node-file-side { flex: 0 0 96px; padding: 8px; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; }
`
}
