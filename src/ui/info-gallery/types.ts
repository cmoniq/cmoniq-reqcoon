/**
 * Reqcoon v1.4.0 Drill-Down Project Flavor Registry & Info Dialog Builder.
 *
 * Implements the cross-project v1.4.0 Info Dialog architecture:
 *  1. Full clickable breadcrumb trail in the header starting with the project name
 *     (`Reqcoon / Main Canvas / Requirement Ticket / Perforated Inspection Stub`).
 *  2. Single in-place drill-down dialog (zero modal-on-modal stacks).
 *  3. Two-column anatomy split: full-height Left live specimen stage on the
 *     drafting-mat grid + independently scrollable Right explanation & structured
 *     clickable "Parts" list with quiet unboxed `›` chevrons.
 *  4. Two-way `data-part` hover-linking between Right part cards and Left specimen
 *     regions, plus direct click-to-drill on Left specimen regions.
 *  5. Flat-by-ID registry verified by automated tests for: no dangling child IDs,
 *     no cycles, live DOM anchors, and parent specimen `data-part` parity.
 */

export const REQCOON_PROJECT_NAME = "Reqcoon"

export const REQCOON_SECTION_ROOTS = {
  "Main Canvas": "reqcoon.section.main-canvas",
  "Projects Drawer": "reqcoon.section.projects-drawer",
  "Detail Window": "reqcoon.section.detail-window",
} as const

export type FlavorKind = "section" | "component" | "leaf"

/** One project-specific flavor of a core Ligne Claire component in Reqcoon. */
export interface ProjectFlavorEntry {
  /** Unique flavor ID across Reqcoon (`reqcoon.<slug>`). */
  id: string
  /** Project display name shown as the root breadcrumb (`Reqcoon`). */
  project: string
  /** Structural depth role inside the drill-down Info Dialog. */
  kind: FlavorKind
  /** Canonical Core component ID from the cross-project design system (`lc-*`). */
  coreComponent: string
  /** Human-readable name shown in breadcrumbs and used in conversation. */
  name: string
  /** Short 1-line role shown on clickable part cards inside a parent view. */
  summary: string
  /** Full narrative explanation shown in the Right pane when this flavor is active. */
  explanation: string
  /** Live CSS selector verified against the rendered Cockpit DOM by `test/ui-dom.test.ts`. */
  anchor: string
  /** Optional ordered list of child flavor IDs that live inside this section or component. */
  children?: readonly string[]
  /** Renders the complete live production specimen (with `data-part="<childId>"` on child regions). */
  renderSpecimen: () => string
  /** Optional compact non-executing mini-specimen shown on clickable parent part cards. */
  renderMiniSpecimen?: () => string
}

export const REQCOON_BRAND_HTML = `<span class="brand" style="font-size:18px;"><svg class="brand-mark" viewBox="0 0 32 32" width="22" height="22" style="width:22px;height:22px;" aria-hidden="true"><polygon class="bm-ear" points="5,13 8,4 14,9" /><polygon class="bm-ear" points="27,13 24,4 18,9" /><polygon class="bm-face" points="5,14 9,9 23,9 27,14 25,23 16,28 7,23" /><polygon class="bm-mask" points="6,15 14,14 14,20 8,20" /><polygon class="bm-mask" points="26,15 18,14 18,20 24,20" /><circle class="bm-eye" cx="11" cy="17" r="1.5" /><circle class="bm-eye" cx="21" cy="17" r="1.5" /><polygon class="bm-nose" points="14,22 18,22 16,25" /></svg><span class="brand-word"><span class="brand-word-a">Req</span><span class="brand-word-b">c</span><svg class="brand-word-eyes" viewBox="0 0 24 14" aria-hidden="true"><polygon class="bm-word-mask" points="1.0,2.8 10.6,1.3 10.6,12.5 2.8,12.5" /><circle class="bm-word-eye" cx="6.2" cy="7.2" r="2.15" /><polygon class="bm-word-mask" points="23.0,2.8 13.4,1.3 13.4,12.5 21.2,12.5" /><circle class="bm-word-eye" cx="17.8" cy="7.2" r="2.15" /></svg><span class="brand-word-b">n</span></span></span>`

export function buildMarksLegendHtml(): string {
  return `<section class="info-legend-block">
  <h3 class="info-legend-title">The marks of the Cockpit</h3>
  <div class="legend-group">
    <p class="legend-family">The states of the agent</p>
    <div class="legend">
      <span><svg class="lc-icon legend-ico st-aligned-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-aligned"/></svg>Up to date</span>
      <span><svg class="lc-icon legend-ico st-stale-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-stale"/></svg>Needs review</span>
      <span><svg class="lc-icon legend-ico st-drifted-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-drifted"/></svg>Broken</span>
      <span><svg class="lc-icon legend-ico st-planned-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-planned"/></svg>Planned</span>
      <span><svg class="lc-icon legend-ico st-unlinked-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-st-unlinked"/></svg>Unlinked file</span>
      <span><svg class="lc-icon legend-ico st-ai-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg>AI-drafted</span>
    </div>
  </div>
  <div class="legend-group">
    <p class="legend-family">The decisions of the human</p>
    <div class="legend">
      <span><svg class="lc-icon legend-ico hr-fulfilled-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-fulfilled"/></svg>Fulfilled / Accepted</span>
      <span><svg class="lc-icon legend-ico hr-violated-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-violated"/></svg>Violated / Disputed</span>
      <span><svg class="lc-icon legend-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-unreviewed"/></svg>Unreviewed</span>
      <span><svg class="lc-icon legend-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-hr-unavailable"/></svg>Unavailable</span>
    </div>
  </div>
  <div class="legend-group">
    <p class="legend-family">The presence on the disk</p>
    <div class="legend">
      <span><svg class="lc-icon legend-ico st-aligned-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-disk-present"/></svg>Present</span>
      <span><svg class="lc-icon legend-ico st-drifted-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-disk-missing"/></svg>Missing</span>
    </div>
  </div>
</section>`
}
