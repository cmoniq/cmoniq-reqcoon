/**
 * The permissions an agent needs to use reqcoon.
 *
 * The entry of reqcoon in the registry of the tools of the machine names them, so that the plan
 * of the settings of the agent reads them from the tool that needs them and not from the
 * personal file of the developer.
 */
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  upsertCmoniqToolEntry,
  type AgentPermissions,
  type CmoniqMcpServer,
  type CmoniqPushFunction,
} from "@cmoniq/cmoniq-config"

/** The name of reqcoon in the registry of the tools of the machine. */
export const REQCOON_TOOL = "reqcoon"

/** The npm package name of reqcoon. */
export const REQCOON_PACKAGE = "@cmoniq/cmoniq-reqcoon"

/** The permissions an agent needs to use reqcoon: the tools of its MCP server. */
export const REQCOON_AGENT_PERMISSIONS: AgentPermissions = [
  { kind: "mcp", resource: "reqcoon/*", effect: "allow" },
]

/** Neutral read-only MCP server declaration for `ide-adapter mcp` wiring. */
export const REQCOON_MCP_SERVER: CmoniqMcpServer = {
  command: "reqcoon",
  args: ["mcp", "--readonly"],
  ideOverrides: {
    "claude-code": {
      alwaysLoad: true,
    },
  },
}

/** Whether the entry of reqcoon names exactly these permissions. */
function namesAgentPermissions(named: AgentPermissions | undefined): boolean {
  return (
    named !== undefined &&
    named.length === REQCOON_AGENT_PERMISSIONS.length &&
    named.every(
      (permission, index) =>
        permission.kind === REQCOON_AGENT_PERMISSIONS[index]?.kind &&
        permission.resource === REQCOON_AGENT_PERMISSIONS[index]?.resource &&
        permission.effect === REQCOON_AGENT_PERMISSIONS[index]?.effect,
    )
  )
}

/**
 * Record the permissions of reqcoon in its entry of the registry of the tools of the machine.
 *
 * Every other field of the entry and every other tool of the registry stay as they are. A
 * registry that holds no entry of reqcoon is left as it is: reqcoon is not installed on this
 * machine.
 *
 * @returns whether the entry was written.
 */
export function registerReqcoonPermissions(
  env: NodeJS.ProcessEnv = process.env,
  registryPath: string = cmoniqToolsPath(env),
): boolean {
  const entry = readCmoniqToolsRegistry(registryPath).tools[REQCOON_TOOL]
  if (entry === undefined) return false
  if (namesAgentPermissions(entry.agentPermissions)) return false
  upsertCmoniqToolEntry(registryPath, REQCOON_TOOL, {
    ...entry,
    agentPermissions: REQCOON_AGENT_PERMISSIONS,
  })
  return true
}

/**
 * Register reqcoon in the Cmoniq tools registry with its package, deck path, and agent permissions.
 *
 * Keeps every existing field on `tools.reqcoon` and every other tool entry untouched.
 */
export function registerReqcoon(
  deckFolder: string,
  env: NodeJS.ProcessEnv = process.env,
  registryPath: string = cmoniqToolsPath(env),
  pushFunction?: CmoniqPushFunction,
): boolean {
  const existing = readCmoniqToolsRegistry(registryPath).tools[REQCOON_TOOL]
  if (
    existing !== undefined &&
    existing.package === REQCOON_PACKAGE &&
    existing.rizzdeck === deckFolder &&
    namesAgentPermissions(existing.agentPermissions) &&
    JSON.stringify(existing.mcpServer) === JSON.stringify(REQCOON_MCP_SERVER) &&
    (pushFunction === undefined || JSON.stringify(existing.pushFunction) === JSON.stringify(pushFunction))
  ) {
    return false
  }
  upsertCmoniqToolEntry(registryPath, REQCOON_TOOL, {
    ...existing,
    package: REQCOON_PACKAGE,
    enabled: existing?.enabled ?? true,
    rizzdeck: deckFolder,
    agentPermissions: REQCOON_AGENT_PERMISSIONS,
    mcpServer: REQCOON_MCP_SERVER,
    ...(pushFunction === undefined ? {} : { pushFunction }),
  })
  return true
}
