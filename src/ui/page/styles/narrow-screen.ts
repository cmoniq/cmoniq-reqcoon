/**
 * Layout-only narrow-screen geometry overrides (touch-target sizes live in core.css and components.css).
 */
export const NARROW_SCREEN_CSS = `
  @media (max-width: 880px) {
    html, body { overflow: auto; height: auto; }
    .app-shell { height: auto; width: 100%; }
    .left-col { height: auto; min-height: 0; }
    .stage-body { flex: 1 0 auto; height: 58vh; min-height: 320px; }
    .projects-drawer-shell { width: 100%; }
    .projects-drawer { width: 100%; max-height: 96vh; }
    .drawer-body { grid-template-columns: 1fr; }
    .drawer-side { max-height: 40vh; overflow-y: auto; }
    header.top-bar { grid-template-columns: 1fr; grid-template-areas: "left" "right"; row-gap: var(--space-2); }
    header.top-bar .top-zone-right { justify-self: start; justify-content: flex-start; }
    header.top-bar .filters-popover { width: min(320px, calc(100vw - 32px)); }
  }

  @media (max-width: 640px) {
    .float-win { left: 8px !important; right: 8px; top: auto !important; bottom: 8px; width: auto; max-height: 82vh; }
  }
`
