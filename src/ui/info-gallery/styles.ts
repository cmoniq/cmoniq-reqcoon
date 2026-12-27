/**
 * Layout-only specimen stage helpers for the v1.4.0 Info Dialog
 * (all dialog, split-pane, breadcrumb, part-link, and legend looks live in core.css and components.css).
 */
export const INFO_GALLERY_CSS = `
  .lc-specimen-stage .spec-row { display: inline-flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
  .lc-specimen-stage .spec-col { display: flex; flex-direction: column; align-items: stretch; gap: 6px; }
  .lc-specimen-stage .spec-inline { position: static; }
  .lc-specimen-stage .spec-inline-hud { position: static; transform: none; max-width: 100%; justify-content: space-between; }
  .lc-specimen-stage .spec-topbar-stack { display: flex; flex-direction: column; gap: 10px; width: 100%; }
  .lc-specimen-stage .spec-bar-preview { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .lc-specimen-stage .spec-canvas-duo { display: flex; align-items: center; gap: 4px; width: 100%; }
  .lc-specimen-stage .spec-edge-col { flex: 0 0 auto; display: flex; align-items: center; padding: 4px; }
  .lc-specimen-stage .spec-drawer-preview-row { display: flex; align-items: center; gap: 8px; width: 100%; }
  .lc-specimen-stage .spec-mini-win { position: static; max-height: none; }
  .info-legend-block { margin-top: var(--space-4); padding-top: var(--space-3); }
  .legend-group { margin-top: var(--space-2); }
`
