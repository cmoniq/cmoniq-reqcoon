/**
 * Layout-only positioning for the Projects Drawer, topology SVG, and side overview strip
 * (all drawer, plaque, card, and button looks come from core.css and components.css).
 */
export const PROJECTS_CSS = `
  .projects-drawer-shell { position: fixed; top: var(--top-bar-h, 52px); left: 50%; width: min(96vw, 1560px); max-width: 100vw; max-height: calc(100vh - var(--top-bar-h, 52px) - 6px); transform: translateX(-50%) translateY(calc(-100% + var(--drawer-tab-size) - 2px)); }
  .projects-drawer-shell.open, .projects-drawer-shell[data-open="true"] { transform: translateX(-50%) translateY(0); }
  .projects-drawer { display: flex; flex-direction: column; width: 100%; max-height: calc(100vh - var(--top-bar-h, 52px) - 34px); }
  .projects-drawer[aria-hidden="true"] { visibility: hidden; }
  .drawer-head { flex-shrink: 0; }
  .drawer-actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .drawer-body { display: grid; grid-template-columns: minmax(0, 1fr) 276px; gap: var(--space-3); padding: var(--space-3) var(--space-4) var(--space-4); overflow-y: auto; align-items: start; }
  .systems-pane { position: relative; min-width: 0; padding: var(--space-2); }
  svg#dagSvg { display: block; width: 100%; height: auto; max-height: calc(100vh - var(--top-bar-h, 52px) - 118px); }
  .drawer-side { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
  .project-strip { display: flex; flex-direction: column; gap: var(--space-3); }
  .strip-head { display: flex; flex-direction: column; gap: 2px; }
  .strip-title-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
  .strip-title-cluster { display: inline-flex; align-items: center; gap: 9px; min-width: 0; }
  .strip-brand-mark { flex: 0 0 auto; width: 36px; height: 36px; display: block; }
  .strip-title { overflow-wrap: anywhere; }
  .strip-desc { margin: 0; }
  .strip-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .strip-actions { display: flex; align-items: center; gap: 6px; }
  .strip-open-btn { flex: 1 1 auto; }
  .strip-tabs { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; }
  .sys-load-btn { cursor: pointer; }
`
