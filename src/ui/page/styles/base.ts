/**
 * The base of the sheet: the elements, the marks of a card, the conduits.
 *
 * These rules describe what a card looks like wherever it stands. The parts
 * that belong to one place of the page live in their own module.
 */
export const BASE_CSS = `  /* ==========================================================================
     BASE
     ========================================================================== */
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; font-family: var(--font-sans); background: var(--surface-base); color: var(--text-primary); font-size: var(--text-md); line-height: 1.55; overflow: hidden; font-variant-numeric: tabular-nums; caret-color: var(--accent-primary); }
  ::selection { background: var(--selection-bg); color: var(--selection-text); }
  h1, h2, h3, h4 { margin: 0; font-family: var(--font-display); }
  a { color: var(--accent-primary); text-underline-offset: 2px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  #lc-icon-sprite { display: none !important; position: absolute; width: 0; height: 0; overflow: hidden; }
  .lc-icon { display: inline-block; flex: 0 0 auto; width: 15px; height: 15px; vertical-align: middle; }
  .lc-kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 5px; border: 1.5px solid var(--ink-contour); border-radius: var(--radius-sm); background: var(--surface-sunken); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 800; line-height: 1; }

  /* Canonical Ligne Claire common scrollbars (fnd-scrollbar): guard Firefox's
     standard properties behind @supports not selector(::-webkit-scrollbar) so
     Chromium 121+ renders the full inset channel and cerulean active drag thumb. */
  @supports not selector(::-webkit-scrollbar) {
    * { scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track); }
  }
  ::-webkit-scrollbar { width: var(--scrollbar-size); height: var(--scrollbar-size); }
  ::-webkit-scrollbar-track { background: var(--scrollbar-track); }
  ::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb); border: 2px solid var(--scrollbar-track); border-radius: var(--scrollbar-radius); }
  ::-webkit-scrollbar-thumb:hover { background: var(--scrollbar-thumb-hover); }
  ::-webkit-scrollbar-thumb:active { background: var(--scrollbar-thumb-active); }
  ::-webkit-scrollbar-corner { background: var(--scrollbar-track); }

  /* Ligne Claire tactile buttons: 2px crisp comic ink contour + solid skirt shadow
     that lifts subtly on hover and depresses cleanly on click (no blue hover border). */
  button {
    display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2);
    font: inherit; font-size: var(--text-sm); font-weight: 650; cursor: pointer;
    color: var(--text-primary); background: var(--surface-raised);
    border: 2px solid var(--ink-contour); border-radius: var(--radius-md);
    box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt);
    padding: 5px 12px; min-height: var(--control-min-size); min-width: var(--control-min-size);
    transition: background var(--duration-fast) ease, color var(--duration-fast) ease, transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease;
  }
  button:hover:not(:disabled) { border-color: var(--ink-contour); background: var(--surface-hover); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  button:active:not(:disabled) { transform: translateY(2px); box-shadow: none; background: var(--surface-panel); }
  button:disabled { opacity: 0.52; cursor: not-allowed; box-shadow: none; transform: none; }
  button.primary { background: var(--btn-fulfilled-bg); color: var(--btn-fulfilled-text); border: 2px solid var(--ink-contour); font-weight: 800; letter-spacing: 0.015em; text-shadow: 0 1px 0 var(--ink-contour); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  button.primary:hover:not(:disabled) { background: var(--btn-fulfilled-bg); color: var(--btn-fulfilled-text); filter: brightness(1.09); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 4px 0 var(--btn-skirt); }
  button.primary:active:not(:disabled) { transform: translateY(2px); box-shadow: none; }
  button.danger { background: var(--btn-violated-bg); color: var(--btn-violated-text); border: 2px solid var(--ink-contour); font-weight: 800; letter-spacing: 0.015em; text-shadow: 0 1px 0 var(--ink-contour); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  button.danger:hover:not(:disabled) { background: var(--btn-violated-bg); color: var(--btn-violated-text); filter: brightness(1.09); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 4px 0 var(--btn-skirt); }
  button.danger:active:not(:disabled) { transform: translateY(2px); box-shadow: none; }
  /* Filter chips reuse the Extension Capsule Switch grammar for unmistakable ON/OFF states.
     Constant font-weight, border, and zero hover/active vertical transform prevent any jump on toggle. */
  button.chip {
    display: inline-flex; align-items: center; gap: 7px; border-radius: var(--radius-pill);
    padding: 3px 10px 3px 6px; min-height: 28px; font-size: var(--text-xs); font-weight: 700;
    background: var(--surface-sunken); color: var(--text-muted);
    border: 2px solid var(--ink-contour); box-shadow: 0 2px 0 var(--btn-skirt);
    white-space: nowrap;
    transition: background var(--duration-slow) var(--ease-cardstock), color var(--duration-slow) var(--ease-cardstock), opacity var(--duration-fast) ease;
  }
  button.chip .chip-track { position: relative; width: 26px; height: 15px; flex: 0 0 auto; border-radius: var(--radius-pill); border: 2px solid var(--border-control); background: var(--surface-base); transition: background var(--duration-slow) var(--ease-cardstock), border-color var(--duration-slow) var(--ease-cardstock); }
  button.chip .chip-thumb { position: absolute; top: 1px; left: 1px; width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--ink-contour); background: var(--text-secondary); transition: transform var(--duration-slow) var(--ease-cardstock), background var(--duration-slow) var(--ease-cardstock); }
  button.chip .chip-count, button.chip .tier-count { display: inline-block; min-width: 1.8ch; text-align: right; font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; font-variant-numeric: tabular-nums; opacity: 0.82; }
  button.chip.active, button.chip[aria-pressed="true"] { background: var(--surface-raised); color: var(--accent-primary); border: 2px solid var(--ink-contour); font-weight: 700; box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt); }
  button.chip.active .chip-track, button.chip[aria-pressed="true"] .chip-track { border-color: var(--ink-contour); background: var(--accent-primary); }
  button.chip.active .chip-thumb, button.chip[aria-pressed="true"] .chip-thumb { transform: translateX(11px); background: var(--surface-raised); }
  button.chip.chip-aligned.active { color: var(--status-aligned); }
  button.chip.chip-aligned.active .chip-track { background: var(--status-aligned-border); }
  button.chip.chip-stale.active { color: var(--status-stale); }
  button.chip.chip-stale.active .chip-track { background: var(--status-stale-border); }
  button.chip.chip-drifted.active { color: var(--status-drifted); }
  button.chip.chip-drifted.active .chip-track { background: var(--status-drifted-border); }
  button.chip.chip-unimplemented.active { color: var(--status-unimplemented); }
  button.chip.chip-unimplemented.active .chip-track { background: var(--status-unimplemented-border); }
  button.chip.chip-orphan.active, button.chip.chip-ai.active { color: var(--status-orphan); }
  button.chip.chip-orphan.active .chip-track, button.chip.chip-ai.active .chip-track { background: var(--status-orphan-border); }
  button.chip.chip-prq.active { color: var(--kind-prq); }
  button.chip.chip-prq.active .chip-track { background: var(--kind-prq); }
  button.chip.chip-epi.active { color: var(--kind-epi); }
  button.chip.chip-epi.active .chip-track { background: var(--kind-epi); }
  button.chip.chip-uc.active { color: var(--kind-uc); }
  button.chip.chip-uc.active .chip-track { background: var(--kind-uc); }
  button.chip.chip-srq.active { color: var(--kind-srq); }
  button.chip.chip-srq.active .chip-track { background: var(--kind-srq); }
  button.chip:hover:not(:disabled) { color: var(--text-primary); border-color: var(--ink-contour); background: var(--surface-hover); transform: none; box-shadow: 0 2px 0 var(--btn-skirt); }
  button.chip:active:not(:disabled) { transform: none; box-shadow: 0 2px 0 var(--btn-skirt); }
  button.chip:disabled { opacity: 0.36; cursor: not-allowed; background: var(--surface-base); color: var(--text-quiet); border-color: var(--border-subtle); box-shadow: none; transform: none; }
  button.chip.chip-clear { padding: 3px 11px; }
  button.chip[hidden] { display: none; }

  button:focus-visible, a:focus-visible, input:focus-visible, summary:focus-visible, [tabindex]:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: 2px;
  }
  input:focus { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 1px; }

  a.docs-link {
    display: inline-flex; align-items: center; gap: var(--space-1); padding: 4px 10px;
    border-radius: var(--radius-md); font-size: var(--text-sm); font-weight: 700;
    color: var(--text-primary); background: var(--surface-raised);
    border: 2px solid var(--ink-contour); text-decoration: none; flex-shrink: 0;
    min-height: var(--control-min-size);
    box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 2px 0 var(--btn-skirt);
    transition: background var(--duration-fast) ease, transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease;
  }
  a.docs-link:hover { background: var(--surface-hover); border-color: var(--ink-contour); transform: translateY(-1px); box-shadow: inset 0 1px 0 var(--paper-catchlight), 0 3px 0 var(--btn-skirt); }
  a.docs-link:active { transform: translateY(1px); box-shadow: none; }
  a.docs-link:focus-visible { outline: var(--focus-ring-width) solid var(--focus-ring-color); outline-offset: 2px; }

  /* Status pills — the colour never carries the state alone: a glyph does. */
  .pill { display: inline-flex; align-items: center; gap: var(--space-1); padding: var(--pill-padding-y) var(--pill-padding-x); border-radius: var(--radius-pill); font-size: var(--text-sm); font-weight: 700; background: var(--surface-sunken); border: 1.5px solid var(--ink-contour); color: var(--text-muted); white-space: nowrap; }
  .pill-glyph { font-weight: 700; line-height: 1; }
  .st-aligned { color: var(--status-aligned); border-color: var(--status-aligned-border); background: var(--status-aligned-bg); }
  .st-stale { color: var(--status-stale); border-color: var(--status-stale-border); background: var(--status-stale-bg); }
  .st-drifted { color: var(--status-drifted); border-color: var(--status-drifted-border); background: var(--status-drifted-bg); }
  .st-unimplemented { color: var(--status-unimplemented); border-color: var(--status-unimplemented-border); background: var(--status-unimplemented-bg); }
  .st-orphan { color: var(--status-orphan); border-color: var(--status-orphan-border); background: var(--status-orphan-bg); }
  .st-ai-generated { color: var(--status-ai-draft); border-color: var(--status-ai-draft-border); background: var(--status-ai-draft-bg); }
  .st-unknown { color: var(--text-quiet); border-color: var(--border-control); }
  .hr-fulfilled { color: var(--stamp-fulfilled); border-color: var(--stamp-fulfilled); background: var(--stamp-fulfilled-bg); }
  .hr-violated { color: var(--stamp-violated); border-color: var(--stamp-violated); background: var(--stamp-violated-bg); }
  .hr-unreviewed { color: var(--stamp-unreviewed); border-color: var(--border-control); border-style: dashed; background: transparent; }
  .hr-unavailable { color: var(--text-quiet); border-color: var(--border-control); border-style: dotted; background: transparent; }
  .pill-reqoncile { color: var(--ext-reqoncile-ink); border-color: var(--ext-reqoncile-stroke); background: var(--ext-reqoncile-wash); }
  .pill-rattorney { color: var(--ext-rattorney-ink); border-color: var(--ext-rattorney-line); background: var(--ext-rattorney-trace); }

  .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex-shrink: 0; border: 1.5px solid var(--ink-contour); }
  .dot-aligned { background: var(--status-aligned); }
  .dot-stale { background: var(--status-stale); }
  .dot-drifted { background: var(--status-drifted); }
  .dot-unimplemented { background: var(--status-unimplemented); }
  .dot-orphan { background: var(--status-orphan); }
  .dot-ai-generated { background: var(--status-ai-draft); }
  .dot-unknown { background: var(--text-quiet); }
  .dot-reqoncile { background: var(--ext-reqoncile-stroke); }
  .dot-rattorney { background: var(--ext-rattorney-line); }
  .state-glyph { font-weight: 700; line-height: 1; }

  /* ==========================================================================
     THE MARKS OF A CARD — crisp inked Ligne Claire ticket stamps
     ========================================================================== */
  .telemetry-tag, .human-stamp, .presence-tag, .conduit-marker-tag, .conduit-pen-tag { display: inline-flex; align-items: center; gap: var(--space-2); height: 25px; padding: 0 9px; font-family: var(--font-mono); font-size: var(--text-sm); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; white-space: nowrap; }
  .telemetry-tag { border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--border-control); border-radius: 4px; background: var(--surface-sunken); color: var(--text-secondary); box-shadow: 1px 2px 0 var(--ink-shadow); }
  .telemetry-tag .state-glyph { font-family: inherit; }
  .telemetry-led { width: 7px; height: 7px; flex-shrink: 0; border-radius: 2px; background: currentColor; border: 1px solid var(--ink-contour); }
  .telemetry-tag.st-aligned { color: var(--status-aligned); background: linear-gradient(var(--status-aligned-bg), var(--status-aligned-bg)), var(--surface-sunken); border-left-color: var(--status-aligned); }
  .telemetry-tag.st-stale { color: var(--status-stale); background: linear-gradient(var(--status-stale-bg), var(--status-stale-bg)), var(--surface-sunken); border-left-color: var(--status-stale); }
  .telemetry-tag.st-drifted { color: var(--status-drifted); background: linear-gradient(var(--status-drifted-bg), var(--status-drifted-bg)), var(--surface-sunken); border-left-color: var(--status-drifted); }
  .telemetry-tag.st-unimplemented { color: var(--status-unimplemented); background: linear-gradient(var(--status-unimplemented-bg), var(--status-unimplemented-bg)), var(--surface-sunken); border-left-color: var(--status-unimplemented); }
  .telemetry-tag.st-orphan { color: var(--status-orphan); background: linear-gradient(var(--status-orphan-bg), var(--status-orphan-bg)), var(--surface-sunken); border-left-color: var(--status-orphan); }
  .telemetry-tag.st-ai-generated { color: var(--status-ai-draft); background: linear-gradient(var(--status-ai-draft-bg), var(--status-ai-draft-bg)), var(--surface-sunken); border-left-color: var(--status-ai-draft); }

  .human-stamp { border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--border-control); border-radius: 4px; background: var(--surface-sunken); color: var(--text-secondary); box-shadow: 1px 2px 0 var(--ink-shadow); }
  .human-stamp .state-glyph { font-family: inherit; }
  .human-stamp.hr-fulfilled { color: var(--stamp-fulfilled); background: linear-gradient(var(--stamp-fulfilled-bg), var(--stamp-fulfilled-bg)), var(--surface-sunken); border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--stamp-fulfilled); }
  .human-stamp.hr-violated { color: var(--stamp-violated); background: linear-gradient(var(--stamp-violated-bg), var(--stamp-violated-bg)), var(--surface-sunken); border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--stamp-violated); }
  .human-stamp.hr-unreviewed { color: var(--text-secondary); background: var(--surface-sunken); border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--stamp-unreviewed); }
  .human-stamp.hr-unavailable { color: var(--text-quiet); background: var(--surface-sunken); border: 1.5px dashed var(--border-strong); border-left: 3px dotted var(--text-quiet); box-shadow: none; }
  .human-stamp.stamped { transform: rotate(-1.2deg); transform-origin: 0 100%; }

  .presence-tag { border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--border-control); border-radius: 4px; background: var(--surface-sunken); color: var(--text-secondary); }
  .presence-tag .state-glyph { font-family: inherit; }
  .presence-tag.missing { color: var(--status-drifted); border-left-color: var(--status-drifted); }

  .provenance-mark { display: inline-flex; align-items: center; gap: 6px; height: 22px; line-height: 1; padding: 0; border: none; background: none; color: var(--status-ai-draft); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; white-space: nowrap; }
  .provenance-mark .lc-icon { display: block; flex-shrink: 0; width: 14px; height: 14px; }

  .review-pill { display: inline-flex; align-items: center; gap: 6px; height: 23px; padding: 0 8px; border: 1.5px solid var(--ink-contour); border-left: 3px solid var(--border-control); border-radius: 4px; background: var(--surface-sunken); color: var(--text-secondary); font-family: var(--font-mono); font-size: var(--text-2xs); font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; white-space: nowrap; box-shadow: 1px 2px 0 var(--ink-shadow); }
  .review-pill .state-glyph { font-family: inherit; }
  .review-pill.rp-sound, .review-pill.rp-aligned { color: var(--status-aligned); border-left-color: var(--status-aligned); }
  .review-pill.rp-flawed, .review-pill.rp-drifted { color: var(--status-drifted); border-left-color: var(--status-drifted); }
  .review-pill.rp-human.rp-accepted, .review-pill.rp-human.rp-fulfilled { color: var(--stamp-fulfilled); border-left-color: var(--stamp-fulfilled); }
  .review-pill.rp-human.rp-disputed, .review-pill.rp-human.rp-violated { color: var(--stamp-violated); border-left-color: var(--stamp-violated); }
  .review-pill.rp-human.rp-unreviewed, .review-pill.rp-human.rp-unavailable { color: var(--text-secondary); border-left-color: var(--border-control); }
  .disagreement-mark { display: inline-flex; align-items: center; justify-content: center; min-width: 19px; height: 23px; padding: 0 4px; border: 1.5px solid var(--ink-contour); border-radius: 4px; background: var(--status-stale-bg); color: var(--status-stale); font-weight: 800; box-shadow: 1px 2px 0 var(--ink-shadow); }

  /* ==========================================================================
     THE CONDUITS — drafted ink tracks with crisp stroke separation
     ========================================================================== */
  .conduit-marker-flow { fill: none; stroke: var(--ext-reqoncile-wash); stroke-width: 7; stroke-linecap: square; stroke-linejoin: round; opacity: 0.92; }
  .conduit-marker-flow.strong { stroke: var(--ext-reqoncile-stroke); opacity: 0.65; }
  .conduit-pen-flow { fill: none; stroke: var(--ext-rattorney-line); stroke-width: 2; stroke-linecap: square; stroke-linejoin: round; }
  .conduit-pen-dot { fill: var(--ext-rattorney-line); stroke: var(--ink-contour); stroke-width: 1; }
  .conduit-marker-tag { border-radius: 4px; background: var(--ext-reqoncile-wash); border: 1.5px solid var(--ext-reqoncile-stroke); color: var(--ext-reqoncile-ink); font-weight: 750; letter-spacing: 0.04em; box-shadow: 1px 2px 0 var(--ink-shadow); }
  .conduit-pen-tag { border-radius: 4px; background: var(--ext-rattorney-trace); border: 1.5px solid var(--ext-rattorney-line); color: var(--ext-rattorney-ink); font-weight: 750; box-shadow: 1px 2px 0 var(--ink-shadow); }
  .tree-conduits { display: inline-flex; align-items: center; gap: var(--space-2); margin-left: var(--space-1); }

`
/**
 * The rules of the element of reqflect.
 *
 * The element of reqflect holds the chip of the requirement in a zone of the page.
 * It must not take part in the layout: `display: contents` lets the zone stay as it
 * was before reqflect came (SRQ-RFL-003). The sheet carries the rule only when the
 * page has the element — a page without reqflect has no trace of it.
 */
export const REQFLECT_CSS = `  reqflect-srq { display: contents; }
  /* Give areas with a top-left reqflect chip clean breathing room so the chip
     never covers titles, keep the rules-bar chip clean, and keep the
     floating-layer chip at bottom-left clear of the header raccoon icon. */
  #projectStrip:has(> .reqflect-chip) { padding-top: 40px; }
  #rizzRulesBar:has(> .reqflect-chip) { padding-top: 34px; }
  #floatingWindowsLayer:not(:has(.float-win)) > .reqflect-chip.reqflect-pinned { display: none; }
  #floatingWindowsLayer > .reqflect-chip.reqflect-pinned { top: auto; bottom: 12px; left: 12px; }
`
