import { CHROME_FLAVORS } from "./info-gallery/chrome-flavors.js"
import { DETAIL_WINDOW_FLAVORS } from "./info-gallery/detail-window.js"
import { PROJECTS_DRAWER_FLAVORS } from "./info-gallery/projects-drawer.js"
import { TICKET_FLAVORS } from "./info-gallery/ticket-flavors.js"
import {
  REQCOON_PROJECT_NAME,
  REQCOON_SECTION_ROOTS,
  buildMarksLegendHtml,
  type FlavorKind,
  type ProjectFlavorEntry,
} from "./info-gallery/types.js"

export { INFO_GALLERY_CSS } from "./info-gallery/styles.js"

export const REQCOON_FLAVORS: ProjectFlavorEntry[] = [
  ...CHROME_FLAVORS,
  ...TICKET_FLAVORS,
  ...PROJECTS_DRAWER_FLAVORS,
  ...DETAIL_WINDOW_FLAVORS,
]

interface SerializedInfoFlavor {
  id: string
  project: string
  kind: FlavorKind
  coreComponent: string
  name: string
  summary: string
  explanation: string
  anchor: string
  children: readonly string[]
  specimenHtml: string
  miniHtml: string
}

/** Pre-renders every flavor specimen for the client drill-down navigator (zero raw hex in JS). */
function buildInfoRegistryPayload(): {
  project: string
  sectionRoots: Record<string, string>
  flavors: SerializedInfoFlavor[]
} {
  return {
    project: REQCOON_PROJECT_NAME,
    sectionRoots: { ...REQCOON_SECTION_ROOTS },
    flavors: REQCOON_FLAVORS.map((f) => ({
      id: f.id,
      project: f.project,
      kind: f.kind,
      coreComponent: f.coreComponent,
      name: f.name,
      summary: f.summary,
      explanation: f.explanation,
      anchor: f.anchor,
      children: f.children ? [...f.children] : [],
      specimenHtml: f.renderSpecimen(),
      miniHtml: (f.renderMiniSpecimen ?? f.renderSpecimen)(),
    })),
  }
}

/**
 * Serializes the flavor registry JSON safely inside `<script type="application/json">`
 * alongside a hidden `<template>` holding the SSR provenance legend for static inspection.
 */
export function buildInfoGalleryHtml(): string {
  const safeText = JSON.stringify(buildInfoRegistryPayload())
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
  return `      <div id="reqcoonInfoRegistry" hidden>${safeText}</div>
      <template id="reqcoonMarksLegend">${buildMarksLegendHtml()}</template>`
}

/**
 * Styles for the v1.4.0 Breadcrumb Drill-Down Anatomy Info Dialog.
 * Full-height Left live specimen pane + independently scrollable Right explanation
 * & quiet unboxed `›` part cards + two-way `data-part` hover-linking.
 * Zero fake `.mk-*` shadow CSS and zero raw colors outside the token table.
 */
