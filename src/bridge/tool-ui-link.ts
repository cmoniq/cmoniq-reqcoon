import { buildToolUiLink, type ToolUiLink } from "@cmoniq/cmoniq-config"

const REQCOON_TOOL_KEY = "reqcoon"

/**
 * Build a direct loopback IDE-pane `uiLink` pointing to a Reqcoon requirement node,
 * or `undefined` when `reqcoon` has no registered enabled `uiUrl` in `cmoniq-tools.json`.
 */
export function buildReqcoonNodeUiLink(
  project: string,
  nodeId: string,
  moment: string,
  env?: NodeJS.ProcessEnv,
): ToolUiLink | undefined {
  return buildToolUiLink(
    REQCOON_TOOL_KEY,
    {
      hash: { project, node: nodeId },
      label: `Inspect ${nodeId} in Reqcoon`,
      moment,
    },
    { env, embed: "pane" },
  )
}
