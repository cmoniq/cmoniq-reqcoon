/**
 * Layout-only rules for the rizzstructions Drafting Rules Bar and side-strip ledger
 * (all rules-bar, domain-chip, and badge looks come from core.css and components.css).
 */
export const OVERHEAD_PROJECTOR_CSS = `
  .rizz-rules-bar { position: relative; flex-shrink: 0; }
  .rizz-rules-bar[hidden] { display: none; }
  .rizz-bar-inner { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px 10px; width: 100%; }
  .rizz-domain-list { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1 1 auto; min-width: 0; }
  .rizz-studio-link { margin-left: auto; white-space: nowrap; }
  .strip-rizz { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; }
  .strip-rizz-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .strip-rizz-title { display: inline-flex; align-items: center; gap: 5px; }
  .strip-rizz-scopes { display: flex; flex-wrap: wrap; gap: 5px; }
  .strip-rizz-pills { display: flex; flex-wrap: wrap; gap: 4px; }
`
