import { cmoniqToolsPath, readCmoniqUiUrls } from "@cmoniq/cmoniq-config"
import { readWorkspaceConfig } from "./config/read-config.js"
import type { WorkspaceRattorneyConfig } from "./rattorney-types.js"

/**
 * The configuration of the ongoing work: the service of `rattorney` and its read-only
 * access.
 *
 * The service is the only source of the ongoing work — Reqcoon reads it and never the
 * database of `rattorney`, never an export of it. The service and the access come from
 * the environment of the process, because a secret never belongs in a tracked file; the
 * registry of the workspace may name the UI of `rattorney` and nothing else.
 */

/**
 * The environment variable that names the service of `rattorney`.
 *
 * The service is the only source of the ongoing work: Reqcoon reads it and never the
 * database of `rattorney`.
 */
export const SERVICE_URL_ENV = "REQCOON_RATTORNEY_URL"

/**
 * The environment variable that carries the read-only access of `rattorney`.
 *
 * A secret never belongs in a tracked file, so the access lives in the environment of the
 * process that reads the work.
 */
export const READ_TOKEN_ENV = "REQCOON_RATTORNEY_READ_TOKEN"

/**
 * Read the configuration of the ongoing work.
 *
 * A workspace that names no service is not connected to `rattorney`: the bridge then
 * returns `undefined` and nothing about Reqcoon changes. Both the service and the access
 * are needed — one of them alone connects to nothing.
 */
export function loadWorkspaceRattorneyConfig(
  workspaceRoot: string,
  env: NodeJS.ProcessEnv = process.env,
): WorkspaceRattorneyConfig | undefined {
  const serviceUrl = env[SERVICE_URL_ENV]?.trim()
  const readToken = env[READ_TOKEN_ENV]?.trim()
  if (!serviceUrl || !readToken) return undefined
  const uiUrl = readRegistryUiUrl(workspaceRoot) ?? readToolsUiUrl("rattorney", env)
  return {
    serviceUrl,
    readToken,
    ...(uiUrl ? { uiUrl } : {}),
  }
}

/** Fallback to the shared machine tools registry (`cmoniq-tools.json`) when workspace config omits `ui_url`. */
function readToolsUiUrl(toolName: string, env: NodeJS.ProcessEnv): string | undefined {
  try {
    return readCmoniqUiUrls(cmoniqToolsPath(env))[toolName]
  } catch {
    return undefined
  }
}

/** The UI of `rattorney`, as the registry of the workspace names it. */
function readRegistryUiUrl(workspaceRoot: string): string | undefined {
  const config = readWorkspaceConfig(workspaceRoot)
  if (!config) return undefined
  const sec = config.rattorney
  if (!sec || typeof sec !== "object" || Array.isArray(sec)) return undefined
  const uiUrl = (sec as Record<string, unknown>).ui_url
  return typeof uiUrl === "string" && uiUrl.trim() ? uiUrl.trim() : undefined
}
