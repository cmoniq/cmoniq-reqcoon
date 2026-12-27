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
  #projectStrip:has(> .reqflect-chip) { padding-top: 40px; }
  #rizzRulesBar:has(> .reqflect-chip) { padding-top: 34px; }
  #floatingWindowsLayer:not(:has(.float-win)) > .reqflect-chip.reqflect-pinned { display: none; }
  #floatingWindowsLayer > .reqflect-chip.reqflect-pinned { top: auto; bottom: 12px; left: 12px; }
`
