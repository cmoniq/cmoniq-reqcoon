/**
 * The narrow screen: what the page does when there is no room for the canvas.
 *
 * This block stands at the end of the sheet on purpose: a media query with the
 * same specificity as a base rule loses to the rule that comes later.
 */
export const NARROW_SCREEN_CSS = `  /* ==========================================================================
     THE NARROW SCREEN
     This block stands at the end of the sheet on purpose: a media query with
     the same specificity as a base rule loses to the rule that comes later,
     so an override placed in the middle of the sheet is a dead rule.
     ========================================================================== */
  @media (max-width: 880px) {
    html, body { overflow: auto; height: auto; }
    .app-shell { height: auto; width: 100%; }
    /* The canvas keeps its room on a narrow screen. The bar stands in three
       rows there and the legend wraps into two, so a column capped at 50vh
       left the graph itself 98 pixels tall - a picture frame without a
       picture. The column grows with its content and the canvas asks for
       58vh of the screen; the page scrolls the rest. */
    .left-col { height: auto; min-height: 0; }
    .stage-body { flex: 1 0 auto; height: 58vh; min-height: 320px; }
    /* The drawer takes the whole width, and the projects graph gets a row of its own. */
    .projects-drawer-shell { width: 100%; }
    .projects-drawer { width: 100%; max-height: 96vh; }
    .drawer-body { grid-template-columns: 1fr; }
    .drawer-side { max-height: 40vh; overflow-y: auto; }
    button, .chip, a.docs-link { min-height: 44px; min-width: 44px; }
    /* Domain chips stay comfortable touch targets on narrow screens. */
    .rizz-domain-chip { min-height: 44px; min-width: 44px; }
    /* The bar stands in three rows instead of three columns: the pull-tab is
       centred on a wide screen, and it gets a row of its own on a narrow one. */
    header.top-bar { grid-template-columns: 1fr; grid-template-areas: "left" "right"; row-gap: var(--space-2); }
    header.top-bar .top-zone-right { justify-self: start; justify-content: flex-start; }
    header.top-bar .filters-popover { width: min(320px, calc(100vw - 32px)); }
  }

  /* Below 640 pixels a window becomes a sheet: it docks at the bottom of the
     screen, takes the whole width and never overflows sideways. The inline
     position of the window is overridden on purpose: the drag sets it in px. */
  @media (max-width: 640px) {
    .float-win { left: 8px !important; right: 8px; top: auto !important; bottom: 8px; width: auto; max-height: 82vh; }
  }
`
