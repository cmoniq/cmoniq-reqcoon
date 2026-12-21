/**
 * Finalized ecosystem brand wordmark lockups (`.lc-lockup`, synced from
 * `05_documentation/00_site/static/img/brand-marks/lockups/lockups.css`)
 * and the main canvas header housing the active project lockup and filters.
 *
 * Every colour resolves through the `--lc-*` entries in `tokens.ts` so zero
 * raw colour literals exist outside the token table.
 */
export const LOCKUPS_CSS = `  /* ==========================================================================
     CANVAS WORLD HEADER — unboxed project lockup, Filters, and column-aligned
     tier switches living directly on the drafting mat & scrolling with cards.
     ========================================================================== */
  .canvas-world-header {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 12;
    transform-origin: 0 0;
    pointer-events: none;
  }
  .canvas-header {
    position: absolute;
    left: 36px;
    top: 0px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    background: none;
    border: none;
    box-shadow: none;
    padding: 0;
    pointer-events: none;
  }
  .canvas-lockup-host {
    display: inline-flex;
    align-items: center;
    min-height: 56px;
    pointer-events: auto;
  }
  .canvas-lockup-host .lc-lockup { --lc-size: 44px; --lc-gap: 13px; }
  .canvas-filters-toggle-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }
  .canvas-filters-toggle-row button { pointer-events: auto; }
  button.filters-toggle {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 28px;
    padding: 3px 11px;
    border: 2px solid var(--ink-contour);
    border-radius: var(--radius-md);
    background: var(--surface-raised);
    color: var(--text-secondary);
    font-size: var(--text-xs);
    font-weight: 700;
    box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt);
  }
  button.filters-toggle:hover:not(:disabled) {
    color: var(--text-primary);
    background: var(--surface-hover);
    transform: none;
    box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt);
  }
  button.filters-toggle:active:not(:disabled) {
    transform: none;
    box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt);
  }
  button.filters-toggle[aria-expanded="true"] {
    color: var(--accent-primary);
    background: var(--surface-raised);
  }
  button.filters-toggle .filters-caret {
    display: inline-block;
    font-size: 11px;
    line-height: 1;
    transition: transform var(--duration-fast) ease;
  }
  button.filters-toggle[aria-expanded="true"] .filters-caret {
    transform: rotate(90deg);
  }
  .canvas-filters {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 7px;
    pointer-events: none;
  }
  .canvas-filters[hidden] { display: none; }
  .canvas-filter-row {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: nowrap;
    white-space: nowrap;
    pointer-events: none;
  }
  .canvas-filter-row .filter-bar {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    pointer-events: none;
  }
  .canvas-filter-row .chip { pointer-events: auto; }
  .canvas-filter-lbl {
    width: 94px;
    flex: 0 0 94px;
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-quiet);
    user-select: none;
  }
  .canvas-filter-div { height: 18px; margin: 0 3px; opacity: 0.65; }
  .canvas-world-header .tier-filter-bar {
    position: absolute;
    left: 0;
    top: 190px;
    height: 34px;
    display: block;
    pointer-events: none;
  }
  /* Centered drafted column marks embedded flat onto the drafting-mat background
     (no foreground box, border, or shadow — reads as architectural blueprint lettering). */
  button.tier-col-head {
    position: absolute;
    top: 2px;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-width: 220px;
    height: 28px;
    min-height: 28px;
    padding: 0 12px 4px;
    border: none;
    border-bottom: 2px solid var(--border-subtle);
    border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    background: transparent;
    color: var(--text-muted);
    box-shadow: none;
    white-space: nowrap;
    pointer-events: auto;
    font-weight: 700;
    transition: background var(--duration-fast) ease, color var(--duration-fast) ease, opacity var(--duration-fast) ease, border-color var(--duration-fast) ease;
  }
  button.tier-col-head:hover:not(:disabled) {
    background: color-mix(in srgb, var(--surface-panel) 52%, transparent);
    border-color: transparent;
    border-bottom-color: var(--border-control);
    color: var(--text-primary);
    transform: translateX(-50%);
    box-shadow: none;
  }
  button.tier-col-head:active:not(:disabled) {
    background: color-mix(in srgb, var(--surface-panel) 72%, transparent);
    transform: translateX(-50%);
    box-shadow: none;
  }
  button.tier-col-head .tch-code {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 800;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    color: var(--text-muted);
    opacity: 0.85;
  }
  button.tier-col-head .tch-name {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  button.tier-col-head .tch-count {
    display: inline-block;
    min-width: 2ch;
    text-align: right;
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--text-quiet);
  }
  button.tier-col-head:hover:not(:disabled) .tch-name { color: var(--text-primary); }
  button.tier-col-head:hover:not(:disabled) .tch-count { color: var(--text-secondary); }
  button.tier-col-head.tier-vis.active { border-bottom-color: color-mix(in srgb, var(--kind-vis) 48%, transparent); }
  button.tier-col-head.tier-vis.active:hover:not(:disabled) { border-bottom-color: var(--kind-vis); }
  button.tier-col-head.tier-vis.active .tch-code { color: var(--kind-vis); }
  button.tier-col-head.tier-prq.active { border-bottom-color: color-mix(in srgb, var(--kind-prq) 48%, transparent); }
  button.tier-col-head.tier-prq.active:hover:not(:disabled) { border-bottom-color: var(--kind-prq); }
  button.tier-col-head.tier-prq.active .tch-code { color: var(--kind-prq); }
  button.tier-col-head.tier-epi.active { border-bottom-color: color-mix(in srgb, var(--kind-epi) 48%, transparent); }
  button.tier-col-head.tier-epi.active:hover:not(:disabled) { border-bottom-color: var(--kind-epi); }
  button.tier-col-head.tier-epi.active .tch-code { color: var(--kind-epi); }
  button.tier-col-head.tier-uc.active { border-bottom-color: color-mix(in srgb, var(--kind-uc) 48%, transparent); }
  button.tier-col-head.tier-uc.active:hover:not(:disabled) { border-bottom-color: var(--kind-uc); }
  button.tier-col-head.tier-uc.active .tch-code { color: var(--kind-uc); }
  button.tier-col-head.tier-srq.active { border-bottom-color: color-mix(in srgb, var(--kind-srq) 48%, transparent); }
  button.tier-col-head.tier-srq.active:hover:not(:disabled) { border-bottom-color: var(--kind-srq); }
  button.tier-col-head.tier-srq.active .tch-code { color: var(--kind-srq); }
  button.tier-col-head.is-hidden-tier {
    background: transparent;
    border-bottom: 2px dashed var(--border-subtle);
    box-shadow: none;
    opacity: 0.42;
  }
  button.tier-col-head.is-hidden-tier:hover:not(:disabled) {
    opacity: 0.85;
    border-bottom: 2px dashed var(--text-muted);
    background: color-mix(in srgb, var(--surface-panel) 45%, transparent);
    box-shadow: none;
  }
  button.tier-col-head.is-hidden-tier .tch-name {
    color: var(--text-quiet);
    text-decoration: line-through;
  }

  /* ==========================================================================
     FINALIZED ECOSYSTEM WORDMARK LOCKUPS (.lc-lockup)
     ========================================================================== */
  .lc-lockup {
    --lc-gap: 9px;
    --lc-size: 28px;
    display: inline-flex;
    align-items: center;
    gap: var(--lc-gap);
    font-family: var(--font-display);
    font-size: var(--lc-size);
    font-weight: 900;
    letter-spacing: -0.022em;
    font-kerning: normal;
    font-feature-settings: "kern" 1;
    line-height: 1;
    color: var(--lc-word-base);
    text-decoration: none;
    white-space: nowrap;
    user-select: none;
  }
  .lc-lockup__mark { display: block; width: 1.28em; height: 1.28em; flex-shrink: 0; }
  .lc-lockup__word { display: inline-flex; align-items: baseline; }
  .lc-outlined { paint-order: fill stroke; -webkit-text-stroke: 0.032em var(--lc-outline-ink); stroke-linejoin: round; }
  .lc-g-svg { display: inline-block; align-self: center; height: 0.72em; width: auto; overflow: visible; }
  .lc-reqcoon-mask { fill: var(--lc-reqcoon-mask-fill); stroke: var(--lc-reqcoon-mask-stroke); stroke-width: 1.45; stroke-linejoin: round; }
  .lc-monocle-glass { fill: var(--lc-monocle-glass); }
  .lc-monocle-outer { stroke: var(--lc-monocle-outer); }
  .lc-monocle-gold { stroke: var(--lc-monocle-gold); }
  .lc-monocle-lug { fill: var(--lc-monocle-gold); stroke: var(--lc-monocle-outer); }
  .lc-p-reqcoon-a { color: var(--lc-word-base); }
  .lc-p-reqcoon-b { color: var(--lc-word-muted); }
  .lc-p-squirrelevant-a { color: var(--lc-p-squirrelevant-a); }
  .lc-p-squirrelevant-b { color: var(--lc-word-base); }
  .lc-p-quotapus-a { color: var(--lc-p-quotapus-a); }
  .lc-p-quotapus-b { color: var(--lc-word-base); }
  .lc-p-rizz-a { color: var(--lc-p-rizz-a); }
  .lc-p-rizz-b { color: var(--lc-word-base); }
  .lc-p-reqoncile-a { color: var(--lc-p-reqoncile-a); }
  .lc-p-reqoncile-b { color: var(--lc-p-reqoncile-b); }
  .lc-p-reqflect-a { color: var(--lc-p-reqflect-a); }
  .lc-p-reqflect-b { color: var(--lc-p-reqflect-b); }
  .lc-p-cmon-a { color: var(--lc-p-cmon-a); }
  .lc-p-cmon-b { color: var(--lc-word-base); }
  .lc-p-adapter-i { color: var(--lc-p-adapter-i); }
  .lc-p-adapter-d { color: var(--lc-hub-slate); }
  .lc-p-adapter-word { color: var(--lc-word-base); }
  .lc-p-noblerot-a { color: var(--lc-p-noblerot-a); }
  .lc-p-noblerot-b { color: var(--lc-p-noblerot-b); }
  .lc-p-taskybara-a { color: var(--lc-p-taskybara-a); }
  .lc-p-taskybara-b { color: var(--lc-p-taskybara-b); }
  .lc-redact-pill { display: inline-flex; align-items: center; padding: 0.06em 0.18em; margin-right: 0.09em; background: var(--lc-redact-bg); color: var(--lc-redact-text); border: 0.06em solid var(--lc-redact-border); border-radius: 0.16em; line-height: 0.95; }
  .lc-g { position: relative; display: inline-block; }
  .lc-g-optic::after { content: ""; position: absolute; top: -0.15em; left: 50%; width: 0.24em; height: 0.24em; background: var(--lc-marvin-optic); border: 0.055em solid var(--lc-ink); transform: translateX(-50%) rotate(45deg); }
  .lc-g-logdots { display: inline-flex; align-self: center; flex-direction: column; justify-content: center; gap: 0.06em; margin: 0 0.16em; transform: translateY(0.04em); }
  .lc-g-logdots i { display: block; width: 0.17em; height: 0.17em; border-radius: 50%; border: 0.045em solid var(--lc-ink); }
  .lc-dev-screen { display: inline-flex; align-items: center; justify-content: center; align-self: center; margin-left: 0.22em; padding: 0.10em 0.26em 0.12em; background: var(--lc-dev-screen-bg); color: var(--lc-dev-screen-text); font-size: 0.72em; font-weight: 800; line-height: 1; border: 0.11em solid var(--lc-dev-screen-border); border-radius: 0.22em; box-shadow: 0 0 0 0.06em var(--lc-ink), inset 0 0 0 0.05em var(--lc-ink); transform: translateY(0.02em); }
`
