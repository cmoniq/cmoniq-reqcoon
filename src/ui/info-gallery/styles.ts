export const INFO_GALLERY_CSS = `
  /* v1.4.0 Breadcrumb Drill-Down Info Dialog (Left Full-Height Stage / Right Scrollable Explanation) */
  .info-dialog-head-left { display: flex; align-items: center; gap: var(--space-2); min-width: 0; flex: 1 1 auto; }
  .info-back { flex: 0 0 auto; min-height: 28px; padding: 2px 10px; font-size: var(--text-xs); }
  .info-back[hidden] { display: none; }
  .info-breadcrumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; color: var(--text-primary); }
  .info-crumb { appearance: none; border: 1.5px solid transparent; background: transparent; color: var(--text-muted); font: inherit; font-size: var(--text-md); font-weight: 600; padding: 2px 6px; min-height: 0; min-width: 0; box-shadow: none; border-radius: var(--radius-sm); cursor: pointer; line-height: 1.25; transition: color var(--duration-fast) ease, background var(--duration-fast) ease, border-color var(--duration-fast) ease; }
  .info-crumb:hover:not(:disabled) { color: var(--text-primary); background: var(--surface-hover); border-color: var(--border-strong); transform: none; box-shadow: none; }
  .info-crumb.is-current { color: var(--text-primary); font-size: var(--text-lg); font-weight: 800; cursor: default; padding: 2px 4px; }
  .info-crumb.is-current:hover { background: transparent; border-color: transparent; }
  .info-crumb-sep { color: var(--text-quiet); font-family: var(--font-mono); font-size: var(--text-sm); font-weight: 700; user-select: none; }

  .lc-info-split { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(310px, 1.08fr) minmax(0, 1fr); align-items: stretch; }
  .lc-info-specimen-pane { display: flex; flex-direction: column; gap: var(--space-3); min-height: 0; height: 100%; padding: var(--space-4); border-right: 2px solid var(--ink-contour); background-color: var(--surface-base); background-image: linear-gradient(to right, var(--grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px); background-size: 20px 20px; }
  .lc-specimen-stage { display: flex; flex-direction: column; align-items: stretch; justify-content: center; gap: var(--space-3); flex: 1 1 auto; min-height: 0; padding: var(--space-3); overflow: auto; }
  .lc-specimen-hint { margin: 0; font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-quiet); text-align: center; flex-shrink: 0; }
  .lc-info-explain-pane { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; min-height: 0; overflow-y: auto; padding: var(--space-4); }
  .lc-info-meta-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
  .info-core-id { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; color: var(--accent-primary); white-space: nowrap; }
  .info-anchor { margin: 0; font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-quiet); }
  .lc-info-prose { margin: 0; font-size: var(--text-md); line-height: 1.6; color: var(--text-secondary); }
  .lc-parts-heading { margin: var(--space-1) 0 0; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); }
  .lc-parts-list { display: flex; flex-direction: column; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
  .lc-part-link { width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--space-3); padding: 9px 11px; text-align: left; font: inherit; color: inherit; background: var(--surface-panel); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); cursor: pointer; transition: background var(--duration-fast) ease, border-color var(--duration-fast) ease, transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .lc-part-link:hover:not(:disabled), .lc-part-link.is-linked-hover { background: var(--surface-hover); border-color: var(--accent-primary); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .lc-part-link:active:not(:disabled) { transform: translateY(1px); box-shadow: none; }
  .lc-part-mini { display: flex; align-items: center; justify-content: center; min-width: 96px; max-width: 132px; min-height: 44px; padding: 6px 8px; border: 1.5px dashed var(--border-strong); border-radius: var(--radius-sm); background: var(--surface-base); overflow: hidden; pointer-events: none; }
  .lc-part-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .lc-part-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
  .lc-part-name { font-family: var(--font-display); font-size: var(--text-md); font-weight: 700; color: var(--text-primary); }
  .lc-part-role { font-size: var(--text-xs); line-height: 1.45; color: var(--text-secondary); }
  .lc-part-go { display: inline-flex; align-items: center; justify-content: center; padding: 0 2px; border: none; background: transparent; color: var(--text-quiet); opacity: 0.55; font-family: var(--font-mono); font-size: var(--text-md); font-weight: 700; line-height: 1; flex: 0 0 auto; transition: color var(--duration-fast) ease, opacity var(--duration-fast) ease, transform var(--duration-fast) ease; }
  .lc-part-link:hover .lc-part-go, .lc-part-link.is-linked-hover .lc-part-go { color: var(--accent-primary); opacity: 1; transform: translateX(2px); }

  /* Two-way linked anatomy highlight inside Left live specimen */
  .lc-specimen-stage [data-part] { position: relative; cursor: pointer; border-radius: var(--radius-sm); transition: outline-color var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .lc-specimen-stage [data-part].is-linked-hover { outline: 2.5px solid var(--accent-primary); outline-offset: 3px; box-shadow: 0 0 0 5px var(--accent-wash); z-index: 2; }

  /* Layout helpers for live specimens inside .lc-specimen-stage */
  .lc-specimen-stage .spec-row { display: inline-flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
  .lc-specimen-stage .spec-col { display: flex; flex-direction: column; align-items: stretch; gap: 6px; }
  .lc-specimen-stage .spec-inline { position: static; }
  .lc-specimen-stage .spec-inline-hud { position: static; transform: none; max-width: 100%; border-bottom: 2px solid var(--ink-contour); border-radius: var(--radius-md); box-shadow: 2px 3px 0 var(--ink-shadow); justify-content: space-between; }
  .lc-specimen-stage .spec-topbar-stack { display: flex; flex-direction: column; gap: 10px; width: 100%; }
  .lc-specimen-stage .spec-bar-preview { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-panel); }
  .lc-specimen-stage .spec-canvas-duo { display: flex; align-items: center; gap: 4px; width: 100%; }
  .lc-specimen-stage .spec-edge-col { flex: 0 0 auto; display: flex; align-items: center; padding: 4px; }
  .lc-specimen-stage .spec-drawer-preview-row { display: flex; align-items: center; gap: 8px; width: 100%; }
  .lc-specimen-stage .spec-legend-pill-bar { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 7px 10px; border: 1.5px dashed var(--border-strong); border-radius: var(--radius-sm); background: var(--surface-panel); }
  .lc-specimen-stage .spec-mini-caption { font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-muted); font-weight: 700; }
  .lc-specimen-stage .spec-btn-sample, .lc-part-mini .spec-btn-sample { display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 4px 11px; border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-raised); color: var(--text-primary); font-size: var(--text-xs); font-weight: 700; box-shadow: 0 2px 0 var(--btn-skirt); }
  .lc-specimen-stage .spec-btn-sample.primary, .lc-part-mini .spec-btn-sample.primary { background: var(--btn-fulfilled-bg); color: var(--btn-fulfilled-text); }
  .lc-specimen-stage .spec-btn-sample.danger, .lc-part-mini .spec-btn-sample.danger { background: var(--btn-violated-bg); color: var(--btn-violated-text); }
  .lc-specimen-stage .spec-mini-win { position: static; max-height: none; box-shadow: 2px 3px 0 var(--ink-shadow); }

  /* Semantic colors for the 16x16 SVG legend icons */
  .legend-ico { color: var(--text-secondary); }
  .legend-ico.st-aligned-ico, .legend-ico.hr-fulfilled-ico { color: var(--status-aligned); }
  .legend-ico.st-stale-ico { color: var(--status-stale); }
  .legend-ico.st-drifted-ico, .legend-ico.hr-violated-ico { color: var(--status-drifted); }
  .legend-ico.st-planned-ico { color: var(--status-unimplemented); }
  .legend-ico.st-unlinked-ico, .legend-ico.st-ai-ico { color: var(--status-ai-draft); }

  @media (max-width: 760px) {
    .info-dialog { height: auto; }
    .info-dialog-body { overflow-y: auto; }
    .lc-info-split { grid-template-columns: 1fr; }
    .lc-info-specimen-pane { height: auto; border-right: none; border-bottom: 2px solid var(--ink-contour); }
    .lc-info-explain-pane { overflow-y: visible; }
  }
`
