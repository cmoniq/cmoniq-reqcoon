import type { WorkspaceAlignmentReport } from "../core/types.js"
import { buildFontFacesCss } from "./fonts.js"
import { INFO_GALLERY_CSS } from "./info-gallery.js"
import { buildBrandFaviconDataUri } from "./page/brand-marks.js"
import { pageMarkup } from "./page/markup.js"
import { pageScript } from "./page/script/index.js"
import { compactReportForEmbed } from "./page/script/session.js"
import { pageStyles } from "./page/styles/index.js"
import type { ProposalViewsBySystem } from "./proposal-view.js"

/**
 * Reqcoon — Self-contained single-page Visual Topology UI.
 *
 * Design:
 * - Complete Left Side: Box-free top-down visual topology where every card identifies its own type
 *   (Intent / Epic / Use Case / Requirement / Code / Test / Doc) subtly and decisively.
 * - Focus by lineage: Selecting any node shows its connected upstream + downstream chain alone,
 *   centered in a compact vertical spine that makes maximum use of vertical space. The cards that
 *   do not belong to that chain leave the canvas; a control in the canvas brings the full graph
 *   back and clears the selection.
 * - Top-Right: Project circles (`reqcoon`, `rattorney`, `rizzstructions`) with a visual downward
 *   connector into the bottom-right panel whenever the panel is showing Project/System details.
 * - Bottom-Right: Scope-clear Details panel (System vs. Node) in plain English.
 *
 * The page itself lives in the modules of `./page/`: the sheet of the page, the markup of the
 * body and the script of the browser. This file holds what only the server knows and puts the
 * parts together in the order the browser expects them.
 */
export function renderCockpitHtml(
  initialReport: WorkspaceAlignmentReport,
  opts?: {
    liveMode?: boolean
    csrfToken?: string
    proposals?: ProposalViewsBySystem
    /**
     * The zones of reqflect.
     *
     * A page without reqflect carries no zone, no chip and no rule of reqflect: it is
     * the page of today, byte for byte (SRQ-RFL-003).
     */
    reqflect?: { zones?: Readonly<Record<string, string>> }
    auth?: { enabled?: boolean; loggedIn?: boolean; openDialogOnBoot?: boolean }
  },
): string {
  const liveMode = Boolean(opts?.liveMode)
  const csrf = opts?.csrfToken ?? ""
  const embeddedJson = JSON.stringify(compactReportForEmbed(initialReport)).replace(/<\//g, "<\\/")
  // The proposals travel beside the report: a proposal stands next to the requirement it
  // changes, and the requirement itself is part of the report.
  const embeddedProposals = JSON.stringify(opts?.proposals ?? {}).replace(/<\//g, "<\\/")
  // The overhead projector exists only where `rizzstructions` is connected: a workspace
  // without the extension renders neither the layer nor its toggle.
  const ohpAvailable = Boolean(
    initialReport.workspaceInstructions || initialReport.systems.some((sys) => sys.instructionSet),
  )
  const firstSys = initialReport.systems[0]
  const initialSystemLabel = firstSys ? firstSys.name || firstSys.id || "—" : "—"
  // The zones of reqflect: the parts of the page that a requirement is about.
  const zones = opts?.reqflect?.zones ?? {}

  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<link rel="icon" type="image/svg+xml" href="${buildBrandFaviconDataUri("reqcoon", "boxed")}" />
<title>Reqcoon</title>
<style>
${buildFontFacesCss(liveMode)}
${pageStyles(INFO_GALLERY_CSS, Object.keys(zones).length > 0)}</style>
</head>
<body>
${pageMarkup(liveMode, ohpAvailable, zones, initialSystemLabel, opts?.auth)}<script>
${pageScript(liveMode, csrf, embeddedJson, embeddedProposals, opts?.auth)}</script>
</body>
</html>`
}
