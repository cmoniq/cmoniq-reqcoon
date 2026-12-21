/**
 * The rizzstructions Drafting Rules Bar & Plaque Pip overlay (Option A).
 *
 * Replaces the old spotlight cones and floating boxes with a clean docked
 * Rules Bar above the projects topology, subtle violet corner pips on plaques,
 * and a contextual Instructions ledger inside the project inspector.
 */
export const OVERHEAD_PROJECTOR_CSS = `  /* ==========================================================================
     RIZZSTRUCTIONS DRAFTING RULES BAR & PLAQUE PIPS
     ========================================================================== */
  .rizz-rules-bar { position: relative; flex-shrink: 0; padding: 7px var(--space-4); border-bottom: 2px solid var(--ink-contour); background: var(--surface-sunken); }
  .rizz-rules-bar[hidden] { display: none; }
  .rizz-bar-inner { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px 10px; }

  .rizz-general-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; padding: 3px 10px; border: 2px solid var(--ink-contour); border-left: 4px solid var(--ext-rizz-border); border-radius: var(--radius-sm); background: var(--surface-raised); color: var(--text-primary); font-size: var(--text-xs); font-weight: 750; box-shadow: 0 2px 0 var(--btn-skirt); }
  .rizz-general-btn:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--ink-contour); border-left-color: var(--ext-rizz-ink); transform: translateY(-1px); box-shadow: 0 3px 0 var(--btn-skirt); }
  .rizz-general-btn.active, .rizz-general-btn.rizz-chip-match { border-color: var(--ext-rizz-border); background: var(--surface-ohp-glass); }
  .rizz-badge-dot { width: 7px; height: 7px; border-radius: 2px; transform: rotate(45deg); background: var(--ext-rizz-border); border: 1px solid var(--ink-contour); flex: 0 0 auto; }
  .rizz-general-lbl { font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: var(--ext-rizz-ink); }
  .rizz-general-meta { font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--text-muted); font-weight: 650; }

  .rizz-domain-list { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1 1 auto; min-width: 0; }
  .rizz-domain-chip { display: inline-flex; align-items: center; gap: 7px; min-height: 24px; padding: 3px 10px 3px 6px; border: 2px solid var(--ink-contour); border-radius: var(--radius-pill); background: var(--surface-sunken); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; box-shadow: 0 2px 0 var(--btn-skirt); transition: background var(--duration-slow) var(--ease-cardstock), color var(--duration-slow) var(--ease-cardstock), transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease; }
  .rizz-domain-chip .chip-track { position: relative; width: 24px; height: 14px; flex: 0 0 auto; border-radius: var(--radius-pill); border: 2px solid var(--border-control); background: var(--surface-base); transition: background var(--duration-slow) var(--ease-cardstock), border-color var(--duration-slow) var(--ease-cardstock); }
  .rizz-domain-chip .chip-thumb { position: absolute; top: 1px; left: 1px; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--ink-contour); background: var(--text-secondary); transition: transform var(--duration-slow) var(--ease-cardstock), background var(--duration-slow) var(--ease-cardstock); }
  .rizz-domain-chip.has-projects { color: var(--text-secondary); }
  .rizz-domain-chip:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--ink-contour); color: var(--text-primary); transform: translateY(-1px); box-shadow: 0 3px 0 var(--btn-skirt); }
  .rizz-domain-chip.active, .rizz-domain-chip.rizz-chip-match { background: var(--surface-raised); border-color: var(--ink-contour); color: var(--ext-rizz-ink); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); }
  .rizz-domain-chip.active .chip-track, .rizz-domain-chip.rizz-chip-match .chip-track { border-color: var(--ink-contour); background: var(--ext-rizz-border); }
  .rizz-domain-chip.active .chip-thumb, .rizz-domain-chip.rizz-chip-match .chip-thumb { transform: translateX(10px); background: var(--surface-raised); }
  .rizz-chip-count { display: inline-flex; align-items: center; justify-content: center; min-width: 15px; height: 15px; padding: 0 4px; border-radius: var(--radius-pill); background: var(--ext-rizz-beam); color: var(--ext-rizz-ink); font-size: 9.5px; font-weight: 800; }
  .rizz-studio-link { margin-left: auto; font-size: var(--text-xs); font-weight: 750; white-space: nowrap; }

  /* Subtle violet diamond pip & contour highlights on project plaques (zero cones/boxes) */
  .sys-rizz-pip { fill: var(--ext-rizz-border); stroke: var(--ink-contour); stroke-width: 1.2; }
  .sys-circle-g { transition: opacity var(--duration-fast) ease; }
  .sys-circle-g.sys-rizz-dim { opacity: 0.3; }
  .sys-circle-g.sys-rizz-match .sys-plaque { stroke: var(--ext-rizz-ink); stroke-width: 2.6; fill: var(--surface-ohp-glass); }
  .sys-circle-g.sys-rizz-match .sys-rizz-pip { fill: var(--ext-rizz-ink); }

  /* Contextual rizzstructions ledger inside the right-hand project inspector */
  .strip-rizz { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1.5px dashed var(--ext-rizz-border); }
  .strip-rizz-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .strip-rizz-title { display: inline-flex; align-items: center; gap: 5px; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ext-rizz-ink); }
  .strip-rizz-scopes { display: flex; flex-wrap: wrap; gap: 5px; }
  .strip-rizz-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: var(--radius-sm); border: 1.5px solid var(--border-strong); background: var(--surface-sunken); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; color: var(--text-secondary); }
  .strip-rizz-pill strong { color: var(--ext-rizz-ink); text-transform: uppercase; font-size: 9.5px; }
  .strip-rizz-pills { display: flex; flex-wrap: wrap; gap: 4px; }
  .strip-rizz-chip { padding: 2px 7px; min-height: 22px; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; border: 1.5px solid var(--ext-rizz-border); border-radius: var(--radius-pill); background: var(--surface-sunken); color: var(--ext-rizz-ink); box-shadow: none; }
  .strip-rizz-chip:hover:not(:disabled) { background: var(--surface-ohp-glass); border-color: var(--ext-rizz-ink); transform: none; box-shadow: none; }
  .strip-rizz-note { display: inline-flex; align-items: center; gap: 5px; padding: 3px 0; border: none; background: transparent; color: var(--text-muted); font-size: var(--text-xs); text-align: left; box-shadow: none; cursor: pointer; }
  .strip-rizz-note:hover:not(:disabled) { color: var(--ext-rizz-ink); background: transparent; border: none; transform: none; box-shadow: none; }
`
