/**
 * The shell of the page: the frame, the top bar, the column of the canvas.
 *
 * The rule of the info gallery joins the sheet here: it is the style of a
 * dialog, and the dialog is opened from the top bar.
 */
export function renderShellCss(galleryCss: string): string {
  return `  /* ==========================================================================
     SHELL
     The requirements own the whole canvas. The projects are a second view that
     slides over it, not a permanent column beside it.
     ========================================================================== */
  .app-shell { display: flex; flex-direction: column; height: 100vh; width: 100%; }

  /* ==========================================================================
     THE TOP BAR — Ligne Claire inked drafting header
     ========================================================================== */
  .top-bar { position: relative; z-index: 90; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "left right"; align-items: center; gap: var(--space-3); padding: 7px var(--space-4); border-bottom: 2px solid var(--ink-contour); background: var(--surface-panel); box-shadow: 0 2px 0 var(--ink-shadow); }
  .top-zone { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .top-zone-left { grid-area: left; justify-content: flex-start; flex-wrap: wrap; }
  .top-zone-right { grid-area: right; justify-self: end; }
  .brand { display: inline-flex; align-items: center; gap: 9px; font-family: var(--font-display); font-size: var(--text-3xl); font-weight: 800; letter-spacing: -0.025em; line-height: 1; margin: 0; color: var(--raccoon-word-a); }
  .brand-mark { flex: 0 0 auto; display: block; width: 32px; height: 32px; }
  .brand-mark .bm-ear { fill: var(--raccoon-ear); stroke: var(--raccoon-ink); stroke-width: 2; stroke-linejoin: round; }
  .brand-mark .bm-face { fill: var(--raccoon-face); stroke: var(--raccoon-ink); stroke-width: 2; stroke-linejoin: round; }
  .brand-mark .bm-mask { fill: var(--raccoon-mask); stroke: var(--raccoon-ink); stroke-width: 1.5; stroke-linejoin: round; }
  .brand-mark .bm-eye { fill: var(--raccoon-eye); }
  .brand-mark .bm-nose { fill: var(--raccoon-ink); }
  /* Stylized Reqcoon wordmark from 05_documentation/00_site/static/img/brand-marks/lockups/ */
  .brand-word { display: inline-flex; align-items: baseline; }
  .brand-word-a { color: var(--raccoon-word-a); }
  .brand-word-b { color: var(--raccoon-word-b); }
  .brand-word-eyes { display: inline-block; align-self: center; height: 0.58em; width: auto; transform: translateY(0.06em); margin: 0 0.04em; overflow: visible; }
  .brand-word-eyes .bm-word-mask { fill: var(--raccoon-word-mask); stroke: var(--raccoon-word-mask-stroke); stroke-width: 1.45; stroke-linejoin: round; }
  .brand-word-eyes .bm-word-eye { fill: var(--raccoon-word-eye); }
  .brand-cluster { display: inline-flex; align-items: center; gap: var(--space-3); flex: 0 0 auto; }
  .divider { width: 2px; height: 20px; background: var(--ink-contour); }
  .spacer { flex: 1; }

  /* The segmented control: chunky inked two-state rocker. */
  .segmented { display: inline-flex; align-items: stretch; border: 2px solid var(--ink-contour); border-radius: var(--radius-md); overflow: hidden; background: var(--surface-sunken); box-shadow: 0 2px 0 var(--btn-skirt); }
  .segmented .seg-btn { border: none; border-radius: 0; box-shadow: none; background: transparent; color: var(--text-muted); padding: 4px 12px; min-height: var(--control-min-size); font-weight: 650; }
  .segmented .seg-btn + .seg-btn { border-left: 2px solid var(--ink-contour); }
  .segmented .seg-btn[aria-pressed="true"] { background: var(--surface-raised); color: var(--text-primary); font-weight: 750; box-shadow: inset 0 1px 0 var(--paper-catchlight); }
  .segmented .seg-btn:hover:not(:disabled) { background: var(--surface-hover); color: var(--text-primary); transform: none; box-shadow: none; }
  .segmented .seg-btn:active:not(:disabled) { transform: none; box-shadow: none; }

  /* The search cluster carries the Filters button and inline tier visibility switches. */
  .top-tools { position: relative; display: flex; align-items: center; gap: var(--space-2); flex: 0 0 auto; flex-wrap: wrap; }
  .tier-filter-bar { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .tier-filter-bar[hidden], #tierFilterDivider[hidden] { display: none; }
  .tier-filter-bar .chip { padding: 3px 10px 3px 6px; }
  .tier-filter-bar .tier-count { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; opacity: 0.78; }
  .filter-trigger { display: inline-flex; align-items: center; gap: var(--space-1); flex: 0 0 auto; }
  .filter-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: var(--radius-pill); border: 1.5px solid var(--ink-contour); background: var(--accent-primary); color: var(--accent-on); font-size: var(--text-2xs); font-weight: 800; }
  .filter-badge[hidden] { display: none; }

  /* The filters popover: solid ink-framed cardstock card. */
  .filters-popover { position: absolute; top: calc(100% + 8px); left: 0; z-index: 60; width: 320px; max-height: min(70vh, 520px); overflow-y: auto; padding: var(--space-3); border: 2px solid var(--ink-contour); border-radius: var(--radius-lg); background: var(--surface-window); box-shadow: 5px 5px 0 var(--ink-shadow); }
  .filters-popover[hidden] { display: none; }
  .filter-group { margin-bottom: var(--space-3); }
  .filter-group-title { font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; color: var(--text-muted); margin-bottom: var(--space-2); display: block; }
  .filter-bar { display: flex; gap: var(--space-1); flex-wrap: wrap; }
  .file-mode-bar { display: flex; gap: var(--space-1); align-items: center; flex-wrap: wrap; }
  .file-mode-label { font-size: var(--text-sm); color: var(--text-muted); }
  .filters-foot { display: flex; justify-content: flex-end; border-top: 1.5px solid var(--border-subtle); padding-top: var(--space-2); }
  .filters-foot .chip[hidden] { display: none; }

  /* Standalone pull-tab fallback (used inside Info Dialog live specimen stage) */
  .projects-tab { display: inline-flex; align-items: center; gap: 8px; padding: 5px 15px; border: 2px solid var(--ink-contour); border-radius: 0 0 var(--radius-md) var(--radius-md); background: var(--surface-panel); color: var(--text-primary); font-weight: 700; box-shadow: 2px 3px 0 var(--ink-shadow); }
  .projects-tab .projects-tab-sys { color: var(--accent-primary); font-family: var(--font-mono); font-weight: 700; }

  /* The extension switches: chunky Ligne Claire inked sliding capsules. */
  .ext-bar { display: flex; align-items: center; gap: var(--space-2); }
  .ext-bar[hidden] { display: none; }
  .ext-switch { display: inline-flex; align-items: center; gap: 7px; padding: 3px 10px 3px 6px; border-radius: var(--radius-pill); border: 2px solid var(--ink-contour); background: var(--surface-sunken); color: var(--text-muted); font-size: var(--text-xs); box-shadow: 0 2px 0 var(--btn-skirt); transition: background var(--duration-slow) var(--ease-cardstock), color var(--duration-slow) var(--ease-cardstock), transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .ext-switch .ext-track { position: relative; width: 32px; height: 17px; flex: 0 0 auto; border-radius: var(--radius-pill); border: 2px solid var(--border-control); background: var(--surface-base); transition: background var(--duration-slow) var(--ease-cardstock), border-color var(--duration-slow) var(--ease-cardstock); }
  .ext-switch .ext-thumb { position: absolute; top: 1px; left: 1px; width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid var(--ink-contour); background: var(--text-secondary); transition: transform var(--duration-slow) var(--ease-cardstock), background var(--duration-slow) var(--ease-cardstock); }
  .ext-switch[aria-checked="true"] .ext-track { border-color: var(--ink-contour); }
  .ext-switch[aria-checked="true"] .ext-thumb { transform: translateX(15px); background: var(--text-primary); }
  .ext-switch .ext-label { font-weight: 700; }
  .ext-switch .ext-state { display: inline-block; width: 3.2ch; text-align: center; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.05em; }
  .ext-switch[aria-checked="true"] { color: var(--text-primary); background: var(--surface-raised); }
  .ext-switch.ext-reqoncile[aria-checked="true"] { color: var(--ext-reqoncile-ink); border-color: var(--ink-contour); background: var(--surface-raised); }
  .ext-switch.ext-reqoncile[aria-checked="true"] .ext-track { border-color: var(--ink-contour); background: var(--ext-reqoncile-stroke); }
  .ext-switch.ext-reqoncile[aria-checked="true"] .ext-thumb { background: var(--surface-raised); }
  .ext-switch.ext-rattorney[aria-checked="true"] { color: var(--ext-rattorney-ink); border-color: var(--ink-contour); background: var(--surface-raised); }
  .ext-switch.ext-rattorney[aria-checked="true"] .ext-track { border-color: var(--ink-contour); background: var(--ext-rattorney-line); }
  .ext-switch.ext-rattorney[aria-checked="true"] .ext-thumb { background: var(--surface-raised); }
  .ext-switch.ext-rizzstructions[aria-checked="true"] { color: var(--ext-rizz-ink); border-color: var(--ink-contour); background: var(--surface-raised); }
  .ext-switch.ext-rizzstructions[aria-checked="true"] .ext-track { border-color: var(--ink-contour); background: var(--ext-rizz-border); }
  .ext-switch.ext-rizzstructions[aria-checked="true"] .ext-thumb { background: var(--surface-raised); }

  /* Normal Light / Dark sliding switch — calm warm bone-cream in Dark mode (no blue) */
  .theme-toggle { display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: var(--radius-pill); border: 2px solid var(--ink-contour); background: var(--surface-raised); color: var(--text-muted); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); }
  .theme-toggle:hover:not(:disabled) { border-color: var(--ink-contour); background: var(--surface-hover); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .theme-toggle .theme-ico { display: block; flex: 0 0 auto; transition: color var(--duration-slow) var(--ease-cardstock), opacity var(--duration-slow) var(--ease-cardstock); }
  .theme-toggle[aria-checked="false"] .theme-ico-sun { color: var(--text-primary); opacity: 1; }
  .theme-toggle[aria-checked="false"] .theme-ico-moon { color: var(--text-quiet); opacity: 0.5; }
  .theme-toggle[aria-checked="true"] .theme-ico-sun { color: var(--text-quiet); opacity: 0.5; }
  .theme-toggle[aria-checked="true"] .theme-ico-moon { color: var(--text-primary); opacity: 1; }
  .theme-toggle .theme-track { position: relative; width: 32px; height: 17px; flex: 0 0 auto; border-radius: var(--radius-pill); border: 2px solid var(--ink-contour); background: var(--surface-sunken); transition: background var(--duration-slow) var(--ease-cardstock); }
  .theme-toggle .theme-thumb { position: absolute; top: 1px; left: 1px; width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid var(--ink-contour); background: var(--text-primary); transition: transform var(--duration-slow) var(--ease-cardstock), background var(--duration-slow) var(--ease-cardstock); }
  .theme-toggle[aria-checked="true"] .theme-track { background: var(--surface-sunken); }
  .theme-toggle[aria-checked="true"] .theme-thumb { transform: translateX(15px); background: var(--text-primary); }

  /* The info button: crisp circular inked disc with serif italic i. */
  .info-trigger { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 2px solid var(--ink-contour); border-radius: var(--radius-pill); background: var(--surface-raised); color: var(--text-secondary); font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: var(--text-md); font-weight: 800; line-height: 1; }
  .info-trigger:hover { border-color: var(--ink-contour); background: var(--surface-hover); color: var(--text-primary); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .info-trigger[aria-expanded="true"] { border-color: var(--ink-contour); background: var(--accent-wash); color: var(--accent-primary); }
  .info-trigger:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }

  /* The info dialog: a centred cardstock sheet with solid ink drop shadow. */
  .info-layer { position: fixed; inset: 0; z-index: 120; display: flex; align-items: center; justify-content: center; padding: var(--space-4); }
  .info-layer[hidden] { display: none; }
  .info-scrim { position: absolute; inset: 0; background: var(--scrim-drawer); }
  .info-dialog { position: relative; display: flex; flex-direction: column; width: min(940px, 100%); height: min(82vh, 720px); max-height: min(86vh, 820px); border: 2px solid var(--ink-contour); border-radius: var(--radius-lg); background: var(--surface-window); box-shadow: 6px 6px 0 var(--ink-shadow); overflow: hidden; }
  .info-dialog:focus { outline: none; }
  .info-dialog-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-3) var(--space-4); border-bottom: 2px solid var(--ink-contour); background: var(--surface-panel); flex-shrink: 0; }
  .info-dialog-title { margin: 0; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 700; letter-spacing: -0.015em; color: var(--text-primary); }
  .info-dialog-close { border: 2px solid var(--ink-contour); background: var(--surface-raised); color: var(--text-secondary); font-size: var(--text-md); line-height: 1; padding: 3px 9px; border-radius: var(--radius-sm); box-shadow: 0 2px 0 var(--btn-skirt); flex-shrink: 0; }
  .info-dialog-close:hover { color: var(--text-primary); background: var(--surface-hover); }
  .info-dialog-body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; overflow: hidden; padding: 0; }
${galleryCss}
  .info-legend-block { margin-top: var(--space-4); padding-top: var(--space-3); border-top: 2px solid var(--border-strong); }
  .info-legend-title { margin: 0 0 var(--space-2); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; color: var(--text-muted); }
  .legend { display: flex; gap: var(--space-3); flex-wrap: wrap; align-items: center; }
  .legend span { display: inline-flex; align-items: center; gap: var(--space-1); }
  .legend-group { margin-top: var(--space-2); }
  .legend-family { margin: 0 0 var(--space-1); font-size: var(--text-2xs); font-weight: 750; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-secondary); }

  /* ==========================================================================
     LEFT COLUMN — 24px Architectural Drafting Mat Canvas
     ========================================================================== */
  .left-col { display: flex; flex-direction: column; flex: 1 1 auto; height: 100%; min-width: 0; min-height: 0; background: var(--surface-base); }

  .stage-body { position: relative; flex: 1; min-height: 0; overflow: hidden; }
  .graph-viewport { width: 100%; height: 100%; overflow: hidden; cursor: grab; position: relative; background-color: var(--surface-base); background-image: linear-gradient(to right, var(--grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px); background-size: 24px 24px; }
  .graph-viewport.dragging { cursor: grabbing; }
  .full-graph-btn { position: absolute; top: var(--space-3); right: var(--space-3); z-index: 4; display: inline-flex; align-items: center; min-height: var(--control-min-size); padding: 4px var(--space-3); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-raised); color: var(--text-primary); font: inherit; font-size: var(--text-sm); font-weight: 750; cursor: pointer; box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); transition: background var(--duration-fast) ease, transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .full-graph-btn[hidden] { display: none; }
  .full-graph-btn:hover { background: var(--surface-hover); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .full-graph-btn:active { transform: translateY(2px); box-shadow: none; }
  .full-graph-btn:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }
  svg#chainSvg { width: 100%; height: 100%; display: block; user-select: none; }

  /* Graph cluster guides: whisper-quiet hairline framing each UC above its SRQs
     without bulky colored background boxes competing with the cards. */
  .group-plate { fill: none; stroke: var(--border-subtle); stroke-width: 1; stroke-opacity: 0.42; stroke-dasharray: 4 6; rx: 8; ry: 8; transition: stroke var(--duration-mid) ease, stroke-opacity var(--duration-mid) ease, opacity var(--duration-mid) ease; }
  .group-plate.group-orphan { stroke: var(--status-orphan-border); stroke-opacity: 0.48; }
  .group-plate.cam-active { stroke: var(--accent-border); stroke-opacity: 0.68; stroke-dasharray: 5 5; }
  .group-plate.dim-far { opacity: 0.22; }
  .group-label { font-family: var(--font-mono); font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; fill: var(--text-quiet); opacity: 0.78; pointer-events: none; transition: opacity var(--duration-mid) ease; }
  .group-label.cam-active { fill: var(--accent-primary); opacity: 1; }
  .group-label.dim-far { opacity: 0.22; }

  /* Camera Viewfinder Directional Scroll Overlay: subtle, edge-padded compass
     pucks keeping crisp mouse-wheel icons, chevrons, and dotted jump rays. */
  .cam-overlay { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 5; pointer-events: none; overflow: visible; }
  .cam-dir-guide { pointer-events: auto; cursor: pointer; opacity: 0.46; transition: opacity var(--duration-fast) ease; }
  .cam-dir-guide.is-jump { opacity: 0.62; }
  .cam-dir-guide:hover, .cam-dir-guide:focus-visible { opacity: 1; outline: none; }
  .cam-dir-puck { fill: var(--surface-panel); stroke: var(--border-control); stroke-width: 1.6; transition: fill var(--duration-fast) ease, stroke var(--duration-fast) ease; }
  .cam-dir-guide.dir-down .cam-dir-puck { stroke: var(--accent-border); }
  .cam-dir-guide.is-jump .cam-dir-puck { stroke: var(--accent-border); stroke-width: 1.9; fill: var(--surface-window); }
  .cam-dir-guide.dir-up.is-jump .cam-dir-puck { stroke: var(--ext-rizz-border); }
  .cam-dir-guide:hover .cam-dir-puck { fill: var(--surface-hover); stroke: var(--accent-primary); }
  .cam-dir-halo { fill: none; stroke: var(--accent-primary); stroke-width: 1.25; stroke-dasharray: 4 3; opacity: 0.48; transition: opacity var(--duration-fast) ease; }
  .cam-dir-guide.dir-up.is-jump .cam-dir-halo { stroke: var(--ext-rizz-border); }
  .cam-dir-guide:hover .cam-dir-halo { opacity: 0.85; }
  .cam-dir-ray { stroke: var(--accent-primary); stroke-width: 1.6; stroke-dasharray: 5 4; stroke-linecap: round; opacity: 0.52; transition: opacity var(--duration-fast) ease; }
  .cam-dir-guide.dir-up .cam-dir-ray { stroke: var(--ext-rizz-border); }
  .cam-dir-guide:hover .cam-dir-ray { opacity: 0.9; }
  .cam-dir-chev { fill: none; stroke: var(--text-muted); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
  .cam-dir-guide.dir-down .cam-dir-chev { stroke: var(--accent-primary); }
  .cam-dir-guide.is-jump .cam-dir-chev { stroke: var(--accent-primary); stroke-width: 2.1; }
  .cam-dir-guide.dir-up.is-jump .cam-dir-chev { stroke: var(--ext-rizz-ink); }
  .cam-dir-chev-2 { opacity: 0.58; }
  .cam-wheel-body { fill: var(--surface-sunken); stroke: var(--text-muted); stroke-width: 1.3; }
  .cam-dir-guide.dir-down .cam-wheel-body { stroke: var(--accent-primary); }
  .cam-dir-guide.dir-up.is-jump .cam-wheel-body { stroke: var(--ext-rizz-ink); }
  .cam-wheel-tick, .cam-wheel-tip { fill: none; stroke: var(--text-secondary); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .cam-dir-guide.dir-down .cam-wheel-tick, .cam-dir-guide.dir-down .cam-wheel-tip { stroke: var(--accent-primary); }
  .cam-dir-guide.dir-up.is-jump .cam-wheel-tick, .cam-dir-guide.dir-up.is-jump .cam-wheel-tip { stroke: var(--ext-rizz-ink); }

  /* Docked Camera Navigation Bezel: flush to the bottom edge of the camera viewport. */
  .cam-hud { position: absolute; left: 50%; bottom: 0; transform: translateX(-50%); z-index: 6; display: flex; align-items: center; gap: var(--space-3); max-width: calc(100% - 24px); padding: 6px 12px 7px; border: 2px solid var(--ink-contour); border-bottom: none; border-radius: var(--radius-lg) var(--radius-lg) 0 0; background: var(--surface-window); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 -2px 0 var(--ink-shadow); }
  .cam-hud[hidden] { display: none; }
  .cam-breadcrumb { display: flex; align-items: center; gap: var(--space-2); min-width: 0; overflow-x: auto; white-space: nowrap; scrollbar-width: none; }
  .cam-breadcrumb::-webkit-scrollbar { display: none; }
  .cam-crumb { display: inline-flex; align-items: center; gap: 5px; min-height: 26px; padding: 3px 10px; border: 1.5px solid var(--border-subtle); border-radius: var(--radius-sm); box-shadow: none; background: var(--surface-sunken); color: var(--text-secondary); font-family: var(--font-mono); font-size: var(--text-xs); font-weight: 700; }
  .cam-crumb:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--ink-contour); color: var(--text-primary); transform: none; box-shadow: none; }
  .cam-crumb.active { background: var(--accent-wash); border-color: var(--accent-primary); color: var(--accent-primary); }
  .cam-crumb-sep { color: var(--text-quiet); font-family: var(--font-mono); font-size: var(--text-xs); user-select: none; font-weight: 800; padding: 0 2px; }
  .cam-controls { display: flex; align-items: center; gap: var(--space-2); flex-shrink: 0; }
  .cam-stepper { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .cam-btn { min-width: 28px; min-height: 26px; padding: 2px 7px; border: 1.5px solid transparent; border-radius: var(--radius-sm); box-shadow: none; background: transparent; color: var(--text-primary); font-size: var(--text-sm); font-weight: 800; line-height: 1; }
  .cam-btn:hover:not(:disabled) { background: var(--surface-raised); border-color: var(--ink-contour); transform: none; box-shadow: none; }
  .cam-btn:active:not(:disabled) { transform: translateY(1px); }
  .cam-pos { min-width: 38px; text-align: center; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; color: var(--text-muted); padding: 0 4px; }
  /* Neutral cardstock navigation button — Brick Crimson is strictly for rejection verdicts */
  .cam-issue-btn { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 28px; padding: 4px 10px; border: 2px solid var(--ink-contour); border-radius: var(--radius-md); background: var(--surface-raised); color: var(--text-primary); font-size: var(--text-xs); font-weight: 750; white-space: nowrap; box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); }
  .cam-issue-btn.warn { background: var(--surface-raised); color: var(--status-stale); border-color: var(--ink-contour); }
  .cam-issue-btn.clean { background: var(--surface-sunken); color: var(--status-aligned); border-color: var(--ink-contour); box-shadow: none; }
  .cam-issue-btn:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .cam-issue-btn:active:not(:disabled) { transform: translateY(2px); box-shadow: none; }
  .cam-mode-btn { font-size: var(--text-xs); font-weight: 700; color: var(--text-secondary); border: 2px solid var(--ink-contour); background: var(--surface-sunken); white-space: nowrap; box-shadow: 0 2px 0 var(--btn-skirt); }
  .cam-mode-btn[aria-pressed="true"] { color: var(--accent-primary); border-color: var(--ink-contour); background: var(--accent-wash); }

  /* Fresh Ligne Claire schematic edges: crisp rounded orthogonal buses, arrowheads & terminal dots */
  .g-edge { fill: none; stroke: var(--border-control); stroke-width: 1.75; stroke-opacity: 0.68; stroke-linejoin: round; stroke-linecap: round; transition: stroke var(--duration-mid) ease, stroke-opacity var(--duration-mid) ease, stroke-width var(--duration-mid) ease; }
  .g-edge.hi { stroke: var(--accent-primary); stroke-width: 2.2; stroke-opacity: 0.96; }
  .g-edge.dim-near { stroke-opacity: 0.4; }
  .g-edge.dim-far { stroke-opacity: 0.14; }
  .g-edge.edge-test { stroke: var(--status-unimplemented); stroke-dasharray: 6 4; stroke-opacity: 0.88; }
  .g-edge.edge-doc { stroke: var(--text-secondary); stroke-dasharray: 2 4; stroke-opacity: 0.85; }
  .g-edge.edge-incident { stroke: var(--status-drifted); stroke-width: 2.4; stroke-opacity: 1; }
  .edge-arrow-fill { fill: var(--border-control); }
  .edge-arrow-hi { fill: var(--accent-primary); }
  .edge-arrow-err { fill: var(--status-drifted); }
  .edge-port-dot { fill: var(--surface-raised); stroke: var(--border-control); stroke-width: 1.75; transition: opacity var(--duration-mid) ease; }
  .edge-port-dot.hi { fill: var(--accent-primary); stroke: var(--ink-contour); stroke-width: 1.5; }
  .edge-port-dot.dim-near { opacity: 0.44; }
  .edge-port-dot.dim-far { opacity: 0.16; }

  /* ==========================================================================
     LIGNE CLAIRE MULTI-PLY CARDSTOCK TICKETS (Integrated Layout)
     Full untruncated requirement prose is the hero on the left; the perforated
     Ben-Day halftone inspection stub on the right carries clearly labeled status,
     review rows, and the integrated Details button.
     ========================================================================== */
  .node-card { width: 100%; height: 100%; background: var(--surface-node-translucent); border: 2px solid var(--ink-contour); border-radius: var(--radius-md); padding: 0; position: relative; cursor: pointer; display: flex; flex-direction: row; align-items: stretch; overflow: visible; text-align: left; font: inherit; color: inherit; box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--card-rim), 3px 4px 0 var(--ink-shadow); transition: background var(--duration-fast) ease, box-shadow var(--duration-fast) ease, opacity 260ms ease; }
  .node-card[class*="kind-"] { border-color: var(--ink-contour); background: var(--surface-node-translucent); }
  .node-card:hover { background: var(--surface-hover); }
  .node-card.n-attention { border-color: var(--ink-contour); }
  .node-card.cam-active, .node-card.selected { border-color: var(--ink-contour); background: var(--surface-window); }
  /* Two-tier focus transparency: siblings of same parent recede gently; other parents
     and their children recede further while remaining readable and clickable on hover. */
  .node-card.dim-near { opacity: 0.62; }
  .node-card.dim-near:hover { opacity: 0.94; }
  .node-card.dim-far { opacity: 0.24; }
  .node-card.dim-far:hover { opacity: 0.78; }
  .node-card.n-orphan { border-color: var(--status-orphan); border-style: dashed; }
  .node-card:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }

  .node-stripe { position: absolute; left: 0; top: 0; bottom: 0; width: 6px; background: var(--kind-bg); border-right: 1.5px solid var(--ink-contour); border-radius: 6px 0 0 6px; }
  .node-body { flex: 1 1 auto; min-width: 0; padding: 13px 16px 14px 18px; display: flex; flex-direction: column; gap: 9px; }
  .node-meta-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 18px; }
  .node-id-head { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; letter-spacing: 0.04em; color: var(--text-muted); line-height: 1.2; }
  .node-meta-count { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 600; color: var(--text-quiet); }
  .node-rollup { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; margin-left: auto; }
  .node-rollup .ru-bad { color: var(--status-drifted); }
  .node-rollup .ru-good { color: var(--status-aligned); }
  .node-rollup .ru-stale { color: var(--text-quiet); }
  .node-rollup .ru-open { color: var(--status-unimplemented); }
  .node-rollup .ru-sep { color: var(--border-strong); }
  .node-ext-tags { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }

  /* Visual hero of the card: complete, untruncated requirement prose in crisp Lexend */
  .node-title { font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; color: var(--text-primary); line-height: 1.32; overflow-wrap: break-word; }
  .node-title.req-hero { font-family: var(--font-sans); font-size: var(--text-prose); font-weight: 450; color: var(--text-primary); line-height: 1.62; letter-spacing: 0.005em; }
  .node-title code { font-family: var(--font-mono); font-size: 0.88em; background: var(--surface-sunken); border: 1px solid var(--border-subtle); border-radius: 3px; padding: 0 4px; color: var(--text-primary); }
  .node-sub { font-size: var(--text-xs); color: var(--text-quiet); line-height: 1.3; overflow-wrap: anywhere; }

  /* Right Perforated Ben-Day Halftone Inspection Stub — carries active/hover/attention
     border states so the reading body stays calm and undisturbed. */
  .node-stub { position: relative; width: 136px; flex: 0 0 136px; border-left: 2px dashed var(--border-strong); border-radius: 0 6px 6px 0; background-color: var(--stub-bg); background-image: radial-gradient(var(--halftone-dot) 1px, transparent 1px); background-size: 5px 5px; display: flex; flex-direction: column; justify-content: flex-start; gap: 8px; padding: 9px 9px 9px 11px; transition: border-color var(--duration-fast) ease, background-color var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .node-card:hover .node-stub { background-color: color-mix(in srgb, var(--surface-hover) 55%, var(--stub-bg)); }
  .node-card.cam-active .node-stub, .node-card.selected .node-stub { border-left: 2.5px solid var(--accent-primary); box-shadow: inset 0 0 0 2.5px var(--accent-primary); background-color: color-mix(in srgb, var(--accent-primary) 13%, var(--stub-bg)); }
  .node-card.cam-active .node-file-side, .node-card.selected .node-file-side { border-left-color: var(--accent-primary); box-shadow: inset 0 0 0 2px var(--accent-primary); }
  .stub-notch { position: absolute; left: -6px; width: 10px; height: 5px; background: var(--surface-base); border: 1.5px solid var(--ink-contour); pointer-events: none; }
  .stub-notch-top { top: -2px; border-top: none; border-radius: 0 0 6px 6px; }
  .stub-notch-bot { bottom: -2px; border-bottom: none; border-radius: 6px 6px 0 0; }

  /* Integrated status & review column inside the stub (no floating detached tags above the card) */
  .node-tags { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; }
  .node-stub .telemetry-tag { width: 100%; height: 22px; padding: 0 7px; font-size: var(--text-2xs); justify-content: flex-start; box-shadow: none; }
  /* Signal-over-noise: quiet calm treatment when merely stale so broken/synced cards stand out immediately */
  .node-stub .telemetry-tag.st-quiet { color: var(--text-muted); border-color: var(--border-subtle); border-left-color: var(--status-stale-border); background: var(--surface-sunken); font-weight: 650; }
  .node-stub .telemetry-tag.st-quiet .telemetry-led { background: var(--status-stale-border); border-color: var(--border-strong); }
  .node-stub .review-pill { width: 100%; height: 20px; padding: 0 6px; font-size: var(--text-2xs); justify-content: space-between; box-shadow: none; border-radius: 3px; }
  .node-stub .review-pill .rp-key { color: var(--text-quiet); font-weight: 700; }
  .node-stub .review-pill .rp-val { font-weight: 750; }
  .node-stub .review-pill.rp-quiet { background: transparent; border: 1px solid transparent; border-left: 2px solid var(--border-subtle); color: var(--text-quiet); padding: 0 4px 0 6px; height: 18px; }
  .node-stub .review-pill.rp-quiet .rp-val { font-weight: 500; opacity: 0.72; }
  .node-stub .disagreement-mark { width: 100%; height: 18px; font-size: var(--text-2xs); box-shadow: none; }

  /* File nodes (IMPL/TEST/DOC) keep a compact integrated right side */
  .node-file-side { flex: 0 0 96px; border-left: 1.5px dashed var(--border-subtle); padding: 8px; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; background: var(--stub-bg); border-radius: 0 6px 6px 0; }
  .node-file-side .telemetry-tag { width: 100%; height: 20px; padding: 0 6px; font-size: var(--text-2xs); box-shadow: none; }

  .node-frame { box-sizing: border-box; position: relative; }
  /* Integrated Details button neatly anchored at the top of the inspection stub */
  .node-open { position: relative; width: 100%; display: inline-flex; align-items: center; justify-content: center; min-height: 31px; padding: 5px 10px; border: 2px solid var(--ink-contour); border-radius: var(--radius-sm); background: var(--surface-raised); color: var(--text-primary); font: inherit; font-size: var(--text-sm); font-weight: 750; letter-spacing: 0.02em; line-height: 1.2; cursor: pointer; box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); transition: background var(--duration-fast) ease, transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .node-open:hover { background: var(--surface-hover); border-color: var(--ink-contour); color: var(--text-primary); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  .node-open:active { background: var(--surface-panel); transform: translateY(2px); box-shadow: none; }
  .node-open.is-open { background: var(--accent-wash); color: var(--accent-primary); }
  .node-open:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }
  .node-open:disabled { opacity: 0.5; cursor: not-allowed; }
  .node-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); padding: 4px 8px; border-radius: 4px; border: 1.5px solid var(--border-subtle); background: var(--surface-sunken); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; line-height: 1.35; color: var(--text-muted); }
  .node-id-quiet { font-family: inherit; font-size: inherit; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }

  /* The kinds — one matte pigment each. */
  .kind-system { color: var(--kind-system); --kind-bg: var(--kind-system); }
  .kind-vis { color: var(--kind-vis); --kind-bg: var(--kind-vis); }
  .kind-prq { color: var(--kind-prq); --kind-bg: var(--kind-prq); }
  .kind-epi { color: var(--kind-epi); --kind-bg: var(--kind-epi); }
  .kind-uc { color: var(--kind-uc); --kind-bg: var(--kind-uc); }
  .kind-srq { color: var(--kind-srq); --kind-bg: var(--kind-srq); }
  .kind-impl { color: var(--kind-impl); --kind-bg: var(--kind-impl); }
  .kind-test { color: var(--kind-test); --kind-bg: var(--kind-test); }
  .kind-doc { color: var(--kind-doc); --kind-bg: var(--kind-doc); }
  .scope-badge[class*="kind-"] { background: var(--kind-bg); color: var(--accent-on); border: 1.5px solid var(--ink-contour); }
  /* The test result — the functional proof of an alignment. */
  .test-passed { color: var(--status-aligned); border-color: var(--status-aligned-border); background: var(--status-aligned-bg); }
  .test-failed, .test-error { color: var(--status-drifted); border-color: var(--status-drifted-border); background: var(--status-drifted-bg); }
  .test-not-run { color: var(--status-stale); border-color: var(--status-stale-border); background: var(--status-stale-bg); }
  .test-not-configured, .test-unknown { color: var(--text-quiet); border-color: var(--border-control); background: var(--surface-sunken); }
`
}
