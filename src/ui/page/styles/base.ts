/**
 * Layout-only base rules for reqcoon (all look rules come from tokens/core/components/lockups.css).
 */
export const BASE_CSS = `
  html, body { height: 100%; margin: 0; overflow: hidden; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  #lc-icon-sprite { display: none !important; position: absolute; width: 0; height: 0; overflow: hidden; }
  .tree-conduits { display: inline-flex; align-items: center; gap: var(--space-2); margin-left: var(--space-1); }
`

/**
 * Layout-only reqflect placement rules (present only when reqflect zones are mounted, SRQ-RFL-003).
 */
export const REQFLECT_CSS = `
  reqflect-srq { display: contents; }
  #projectStrip:has(> :is(.lc-overlay-chip, .reqflect-chip)) { padding-top: 44px; }
  #rizzRulesBar:has(> :is(.lc-overlay-chip, .reqflect-chip)) { padding-top: 40px; }
  #floatingWindowsLayer:not(:has(.float-win)) > :is(.lc-overlay-chip, .reqflect-chip).reqflect-pinned { display: none; }
  #floatingWindowsLayer > :is(.lc-overlay-chip, .reqflect-chip).reqflect-pinned { top: auto; bottom: 12px; left: 12px; pointer-events: auto; }
  #graphViewport > :is(.lc-overlay-chip, .reqflect-chip).reqflect-pinned { top: 8px; left: 8px; z-index: 45; }
  @media (max-width: 880px) {
    #graphViewport > :is(.lc-overlay-chip, .reqflect-chip).reqflect-pinned { top: 52px; left: 8px; }
    #graphViewport:has(> :is(.lc-overlay-chip, .reqflect-chip)) .canvas-header { padding-top: 52px; }
  }
`
