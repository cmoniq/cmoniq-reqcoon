/**
 * The drawer of the projects: the second view that slides over the canvas.
 *
 * The drawer hangs from the top edge and covers the requirements, so its rules
 * stand apart from the rules of the canvas it covers.
 */
export const PROJECTS_CSS = `  /* ==========================================================================
     THE PROJECTS DRAWER
     The drawer hangs from the top edge and slides over the requirements canvas:
     the projects are a second view, not a permanent column beside it.
     ========================================================================== */
  .drawer-backdrop { position: fixed; inset: 0; z-index: 70; background: var(--scrim-drawer); opacity: 0; transition: opacity var(--duration-mid) ease; }
  .drawer-backdrop[hidden] { display: none; }
  .drawer-backdrop.visible { opacity: 1; }

  /* Edge-Attached Pull-Tab Projects Drawer (v1.3.0):
     The pull-tab sits flush beneath the top-bar edge when closed, rides down
     attached to the leading edge when opened (seamless cardstock seam), and
     rotates its chevron 180deg to indicate sliding back in. */
  .projects-drawer-shell { position: fixed; top: var(--top-bar-h, 52px); left: 50%; z-index: 80; display: flex; flex-direction: column; align-items: center; width: min(96vw, 1560px); max-width: 100vw; max-height: calc(100vh - var(--top-bar-h, 52px) - 6px); transform: translateX(-50%) translateY(calc(-100% + 28px)); transition: transform var(--duration-slow) var(--ease-cardstock); pointer-events: none; }
  .projects-drawer-shell.open { transform: translateX(-50%) translateY(0); }

  .projects-drawer { display: flex; flex-direction: column; width: 100%; max-height: calc(100vh - var(--top-bar-h, 52px) - 34px); background: var(--surface-window); border: 2px solid var(--ink-contour); border-top: none; border-radius: 0 0 var(--radius-lg) var(--radius-lg); box-shadow: 4px 5px 0 var(--ink-shadow); overflow: hidden; pointer-events: auto; }
  /* The closed drawer keeps its box so #dagSvg can measure layout, with zero shadow ridge. */
  .projects-drawer[aria-hidden="true"] { visibility: hidden; box-shadow: none; pointer-events: none; }

  .projects-drawer-shell .projects-tab { position: relative; pointer-events: auto; margin-top: -2px; display: inline-flex; align-items: center; gap: 7px; height: 28px; min-height: 28px; padding: 0 14px; border: 2px solid var(--ink-contour); border-top: none; border-radius: 0 0 var(--radius-md) var(--radius-md); background: var(--surface-panel); color: var(--text-primary); font-family: var(--font-sans); font-size: var(--text-xs); font-weight: 700; box-shadow: 2px 2px 0 var(--ink-shadow); transition: background var(--duration-fast) ease, color var(--duration-fast) ease; }
  .projects-drawer-shell .projects-tab:hover:not(:disabled) { background: var(--surface-hover); color: var(--text-primary); transform: none; box-shadow: 2px 4px 0 var(--ink-shadow); }
  .projects-drawer-shell.open .projects-tab { background: var(--surface-window); box-shadow: 3px 4px 0 var(--ink-shadow); }
  .projects-drawer-shell.open .projects-tab::before { content: ""; position: absolute; top: -2px; left: 2px; right: 2px; height: 4px; background: var(--surface-window); }
  .projects-drawer-shell .projects-tab:hover::before { background: var(--surface-hover); }
  .projects-tab .drawer-chevron { width: 14px; height: 14px; flex: 0 0 auto; color: var(--accent-primary); transition: transform var(--duration-slow) var(--ease-cardstock); }
  .projects-tab[aria-expanded="true"] .drawer-chevron { transform: rotate(180deg); }
  .projects-tab .projects-tab-sep { color: var(--text-quiet); }
  .projects-tab .projects-tab-sys { color: var(--accent-primary); font-family: var(--font-mono); font-weight: 700; }

  .drawer-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: 10px var(--space-4); border-bottom: 2px solid var(--ink-contour); background: var(--surface-panel); flex-shrink: 0; }
  .drawer-title { margin: 0; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 700; letter-spacing: -0.015em; color: var(--text-primary); display: inline-flex; align-items: center; gap: var(--space-2); }
  .drawer-actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .drawer-close { padding: 4px 11px; font-size: var(--text-sm); font-weight: 700; line-height: 1.2; }

  .drawer-body { display: grid; grid-template-columns: minmax(0, 1fr) 276px; gap: var(--space-3); padding: var(--space-3) var(--space-4) var(--space-4); overflow-y: auto; align-items: start; }
  .systems-pane { position: relative; min-width: 0; background-color: var(--surface-base); background-image: linear-gradient(to right, var(--grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px); background-size: 24px 24px; border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: var(--space-2); }
  svg#dagSvg { display: block; width: 100%; height: auto; max-height: calc(100vh - var(--top-bar-h, 52px) - 118px); }
  .drawer-side { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }

  /* Ligne Claire Project Overview Strip — unified .sys-label mono typography & icon actions */
  .project-strip { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-3); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-raised); box-shadow: inset 0 1px 0 var(--paper-catchlight), 3px 4px 0 var(--ink-shadow); }
  .strip-head { display: flex; flex-direction: column; gap: 2px; }
  .strip-title-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
  .strip-title-cluster { display: inline-flex; align-items: center; gap: 9px; min-width: 0; }
  .strip-brand-mark { flex: 0 0 auto; width: 36px; height: 36px; display: block; }
  .sys-label-ui { font-family: var(--font-mono); font-weight: 700; }
  .strip-title { font-size: var(--text-xl); color: var(--text-primary); line-height: 1.25; overflow-wrap: anywhere; }
  .strip-subname { font-size: var(--text-xs); color: var(--text-muted); font-weight: 600; }
  .strip-mode-ico { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; flex: 0 0 auto; border-radius: var(--radius-sm); border: 1.5px solid var(--ink-contour); }
  .strip-mode-ico.is-loaded { background: var(--accent-primary); color: var(--accent-on); }
  .strip-mode-ico.is-preview { background: var(--surface-sunken); color: var(--accent-primary); border-style: dashed; border-color: var(--accent-border); }
  .strip-desc { margin: 0; font-size: var(--text-sm); color: var(--text-secondary); line-height: 1.5; }
  .strip-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .strip-stat-cell { display: flex; flex-direction: column; gap: 1px; padding: 6px 9px; border-radius: var(--radius-sm); background: var(--surface-sunken); border: 1.5px solid var(--border-subtle); }
  .strip-stat-num { font-family: var(--font-mono); font-size: var(--text-lg); font-weight: 700; color: var(--text-primary); line-height: 1.2; }
  .strip-stat-lbl { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-quiet); }
  .strip-stat-cell.st-good { border-color: var(--status-aligned-border); }
  .strip-stat-cell.st-good .strip-stat-num { color: var(--status-aligned); }
  .strip-stat-cell.st-bad { border-color: var(--status-drifted-border); }
  .strip-stat-cell.st-bad .strip-stat-num { color: var(--status-drifted); }
  .strip-actions { display: flex; align-items: center; gap: 6px; }
  .strip-open-btn { flex: 1 1 auto; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 5px 12px; font-size: var(--text-sm); font-weight: 800; border: 2px solid var(--ink-contour); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); }
  .strip-open-btn.is-load { background: var(--accent-primary); color: var(--accent-on); }
  .strip-open-btn.is-load:hover:not(:disabled) { filter: brightness(1.08); background: var(--accent-primary); color: var(--accent-on); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .strip-open-btn.is-loaded { background: var(--surface-sunken); color: var(--text-secondary); }
  .strip-open-btn.is-loaded:hover:not(:disabled) { background: var(--surface-hover); color: var(--text-primary); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .strip-tabs { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; }
  .strip-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; font-size: var(--text-xs); font-weight: 700; }

  /* Compact Ligne Claire Project Plaques & Spacious Dependency Curves inside #dagSvg */
  .dag-edge { fill: none; stroke: var(--border-control); stroke-width: 1.85; stroke-opacity: 0.62; stroke-linecap: round; transition: stroke var(--duration-fast) ease, stroke-opacity var(--duration-fast) ease, stroke-width var(--duration-fast) ease; }
  .dag-edge.hi { stroke: var(--accent-primary); stroke-width: 2.4; stroke-opacity: 0.96; }
  .dag-edge.dim { stroke-opacity: 0.24; }
  .dag-edge.hover-hi { stroke: var(--accent-primary); stroke-width: 2.6; stroke-opacity: 1; }
  .dag-edge.hover-dim { stroke-opacity: 0.14; }
  .dag-port-dot { fill: var(--border-control); opacity: 0.72; transition: fill var(--duration-fast) ease, opacity var(--duration-fast) ease; }
  .dag-port-dot.hi, .dag-port-dot.hover-hi { fill: var(--accent-primary); opacity: 1; }
  .dag-port-dot.dim { opacity: 0.24; }
  .dag-port-dot.hover-dim { opacity: 0.14; }
  .dag-arr-muted { fill: var(--border-control); opacity: 0.72; }
  .dag-arr-hi { fill: var(--accent-primary); }
  .sys-circle-g { cursor: pointer; }
  .sys-shadow { fill: var(--ink-shadow); transition: transform var(--duration-fast) ease; }
  .sys-plaque { fill: var(--surface-raised); stroke: var(--ink-contour); stroke-width: 1.8; transition: fill var(--duration-fast) ease; }
  .sys-inspect-ring { fill: none; stroke: var(--accent-primary); stroke-width: 1.8; stroke-dasharray: 5 3; }
  .sys-circle-g:hover .sys-plaque { fill: var(--surface-hover); }
  .sys-circle-g.selected .sys-plaque { fill: var(--surface-window); stroke-width: 2.3; }
  .sys-loaded-bg { fill: var(--accent-primary); stroke: var(--ink-contour); stroke-width: 1.3; }
  .sys-loaded-ico { fill: none; stroke: var(--accent-on); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .sys-load-btn { cursor: pointer; }
  .sys-load-bg { fill: var(--surface-sunken); stroke: var(--border-strong); stroke-width: 1.3; transition: fill var(--duration-fast) ease, stroke var(--duration-fast) ease; }
  .sys-load-ico { fill: none; stroke: var(--text-secondary); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; transition: stroke var(--duration-fast) ease; }
  .sys-load-btn:hover .sys-load-bg { fill: var(--accent-primary); stroke: var(--ink-contour); }
  .sys-load-btn:hover .sys-load-ico { stroke: var(--accent-on); }
  .sys-circle-g:focus, .sys-load-btn:focus { outline: none; }
  .sys-circle-g:focus-visible, .sys-load-btn:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }
  .sys-label { fill: var(--text-primary); font-family: var(--font-mono); font-weight: 700; }
  .sys-count { fill: var(--text-muted); font-family: var(--font-mono); font-size: 14px; font-weight: 700; }
`
