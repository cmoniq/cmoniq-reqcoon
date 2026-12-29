/**
 * Layout-only narrow-screen geometry overrides (touch-target sizes live in core.css and components.css).
 */
export const NARROW_SCREEN_CSS = `
  @media (max-width: 880px) {
    html, body { overflow: auto; height: auto; }
    .app-shell { height: auto; width: 100%; }
    .left-col { height: auto; min-height: 0; }
    .stage-body { flex: 1 0 auto; height: calc(100dvh - var(--top-bar-h, 52px)); min-height: 320px; }
    .projects-drawer-shell { width: 100%; }
    .projects-drawer { width: 100%; max-height: calc(100vh - var(--top-bar-h, 52px) - 50px); }
    .drawer-body { grid-template-columns: 1fr; padding: var(--space-2) var(--space-3) var(--space-3); }
    .drawer-side { max-height: 40vh; overflow-y: auto; }
    .rizz-bar-inner { grid-template-columns: minmax(0, 1fr); }
    .rizz-studio-link { margin-left: 0; justify-self: start; }
    header.lc-top-bar.top-bar { grid-template-columns: 1fr; grid-template-areas: "left" "right"; row-gap: var(--space-2); padding: 7px var(--space-3); }
    header.lc-top-bar.top-bar > .top-zone-left { grid-column: 1; }
    header.lc-top-bar.top-bar > .top-zone-right { grid-column: 1; justify-self: start; justify-content: flex-start; flex-wrap: wrap; width: 100%; }
    header.top-bar .filters-popover { width: min(320px, calc(100vw - 32px)); }
    .canvas-header { max-width: calc(100vw - 32px); }
    .canvas-filters { width: calc(100vw - 32px); }
    .canvas-lockup-host { flex-direction: column; align-items: flex-start; gap: var(--space-1); max-width: calc(100vw - 32px); overflow: hidden; }
    .canvas-lockup-host .lc-lockup { transform: scale(0.76); transform-origin: left center; }
    .cam-hud { left: 8px; right: 8px; transform: none; max-width: none; width: auto; flex-wrap: wrap; justify-content: center; gap: var(--space-1) var(--space-2); padding: 6px 8px; }
    .cam-breadcrumb { flex: 1 1 100%; justify-content: center; }
    .cam-controls { flex: 1 1 100%; max-width: 100%; flex-wrap: wrap; justify-content: center; gap: var(--space-1); }
  }

  @media (pointer: coarse) {
    .lc-drawer-shell.edge-top.projects-drawer-shell { transform: translateY(calc(-100% + 44px - 2px)); }
    .lc-drawer-shell.edge-top.projects-drawer-shell[data-open="true"] { transform: translateY(0); }
    .lc-drawer-shell.edge-top .projects-tab { height: 44px; min-height: 44px; padding: 0 14px; }
  }

  @media (max-width: 640px) {
    .float-win { left: 8px !important; right: 8px; top: auto !important; bottom: 8px; width: auto; max-height: 82vh; }
  }

  @media (max-width: 519px) {
    header.lc-top-bar.top-bar { min-block-size: 170px; align-content: start; }
    header.lc-top-bar.top-bar > .top-zone-right { min-block-size: 72px; align-content: flex-start; }
    header.lc-top-bar.top-bar .theme-toggle,
    header.lc-top-bar.top-bar .info-trigger { order: -1; }
    header.lc-top-bar.top-bar .ext-bar { flex: 1 0 100%; order: 1; }
    .projects-drawer-shell { top: var(--top-bar-h, 170px); max-height: calc(100vh - var(--top-bar-h, 170px) - 6px); }
  }

  .float-win-lineage { display: flex; align-items: center; gap: var(--space-1); flex-wrap: wrap; padding: var(--space-2) var(--space-4) 0; flex-shrink: 0; }
  .float-win-lineage[hidden], .float-win-show-graph[hidden] { display: none; }
  .float-win.is-pane-docked {
    position: fixed;
    top: var(--top-bar-h, 52px) !important;
    left: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
    max-height: calc(100dvh - var(--top-bar-h, 52px)) !important;
  }
  [data-embed="pane"] header.lc-top-bar.top-bar {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas: "left right";
    align-items: center;
    padding: 6px var(--space-3);
    min-block-size: 0;
  }
  [data-embed="pane"] .projects-drawer-shell {
    top: var(--top-bar-h, 52px);
    max-height: calc(100vh - var(--top-bar-h, 52px) - 6px);
  }
  [data-embed="pane"] header.lc-top-bar.top-bar > .top-zone-right {
    grid-column: 2;
    justify-self: end;
    justify-content: flex-end;
    width: auto;
  }
`
