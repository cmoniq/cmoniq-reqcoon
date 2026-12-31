/**
 * The script of the browser: the concerns of the page in the order the browser runs them.
 *
 * The script is one program: the parts share the state of the page and call each
 * other, so they are cut by concern and put back together in the same order here.
 * A part that needs a value of the server takes it; a part that needs nothing is
 * a constant.
 */

import { SCRIPT_AUTH_DIALOG } from "./auth-dialog.js"
import { SCRIPT_CAMERA_HUD } from "./camera-hud.js"
import { SCRIPT_CAMERA } from "./camera.js"
import { SCRIPT_CHAIN_EDGES } from "./chain-edges.js"
import { SCRIPT_CHAIN_GRAPH_MOTION } from "./chain-graph-motion.js"
import { SCRIPT_CHAIN_GRAPH } from "./chain-graph.js"
import { SCRIPT_COCKPIT_SWITCHER } from "./cockpit-switcher.js"
import { SCRIPT_DAG } from "./dag.js"
import { SCRIPT_DEEP_LINK } from "./deep-link.js"
import { SCRIPT_EXPLANATION } from "./explanation.js"
import { SCRIPT_EXTENSIONS } from "./extensions.js"
import { SCRIPT_FILTERS } from "./filters.js"
import { SCRIPT_INFO_DIALOG } from "./info-dialog.js"
import { SCRIPT_INSTRUCTION_PANEL } from "./instruction-panel.js"
import { SCRIPT_NODE_DETAIL_ARTEFACTS } from "./node-detail-artefacts.js"
import { SCRIPT_NODE_DETAIL } from "./node-detail.js"
import { SCRIPT_OVERHEAD_PROJECTOR } from "./overhead-projector.js"
import { SCRIPT_OVERVIEW } from "./overview.js"
import { SCRIPT_PALETTE_ACTIONS } from "./palette-actions.js"
import { SCRIPT_PANELS } from "./panels.js"
import { SCRIPT_PROJECT_STRIP } from "./project-strip.js"
import { SCRIPT_PROPOSALS } from "./proposals.js"
import { renderScriptSession, type ScriptAuthOptions } from "./session.js"
import { SCRIPT_STATE } from "./state.js"
import { SCRIPT_STICKY_ANCESTORS } from "./sticky-ancestors.js"
import { SCRIPT_SYSTEM_MAP } from "./system-map.js"
import { SCRIPT_THEME } from "./theme.js"
import { SCRIPT_TOP_DOWN_GRAPH } from "./top-down-graph.js"
import { SCRIPT_TOP_DOWN_LAYOUT } from "./top-down-layout.js"
import { SCRIPT_VIEW } from "./view.js"
import { SCRIPT_WINDOW_CONTROLS } from "./window-controls.js"
import { SCRIPT_WINDOW_PLACEMENT } from "./window-placement.js"
import { SCRIPT_WINDOWS } from "./windows.js"

/**
 * The whole client script of the page, as one text.
 *
 * The three values of the server open the script: the live flag, the token of the
 * live mode and the report. Everything else the script knows, it knows itself.
 */
export function pageScript(
  liveMode: boolean,
  csrf: string,
  embeddedJson: string,
  embeddedProposals: string,
  auth?: ScriptAuthOptions,
): string {
  return [
    renderScriptSession(liveMode, csrf, embeddedJson, embeddedProposals, auth),
    SCRIPT_STATE,
    SCRIPT_DAG,
    SCRIPT_OVERHEAD_PROJECTOR,
    SCRIPT_PROJECT_STRIP,
    SCRIPT_WINDOW_PLACEMENT,
    SCRIPT_WINDOWS,
    SCRIPT_WINDOW_CONTROLS,
    SCRIPT_TOP_DOWN_LAYOUT,
    SCRIPT_TOP_DOWN_GRAPH,
    SCRIPT_STICKY_ANCESTORS,
    SCRIPT_CAMERA,
    SCRIPT_CAMERA_HUD,
    SCRIPT_CHAIN_EDGES,
    SCRIPT_CHAIN_GRAPH_MOTION,
    SCRIPT_CHAIN_GRAPH,
    SCRIPT_FILTERS,
    SCRIPT_THEME,
    SCRIPT_EXTENSIONS,
    SCRIPT_EXPLANATION,
    SCRIPT_NODE_DETAIL,
    SCRIPT_NODE_DETAIL_ARTEFACTS,
    SCRIPT_INSTRUCTION_PANEL,
    SCRIPT_PROPOSALS,
    SCRIPT_PANELS,
    SCRIPT_OVERVIEW,
    SCRIPT_INFO_DIALOG,
    SCRIPT_DEEP_LINK,
    SCRIPT_SYSTEM_MAP,
    SCRIPT_PALETTE_ACTIONS,
    SCRIPT_COCKPIT_SWITCHER,
    SCRIPT_VIEW,
    SCRIPT_AUTH_DIALOG,
  ].join("")
}
