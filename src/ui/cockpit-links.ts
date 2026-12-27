import {
  cmoniqToolsPath,
  createCmoniqUiDiscoveryCache,
  setCmoniqToolUi,
  validateToolUiUrl,
  type CmoniqAvailableUisResult,
} from "@cmoniq/cmoniq-config"

/** Tool key of reqcoon in `~/.config/cmoniq/cmoniq-tools.json`. */
export const REQCOON_TOOL_KEY = "reqcoon"

/** Default loopback port used by `reqcoon-ui.service`. */
export const DEFAULT_REQCOON_UI_PORT = 4173

/** Display label registered for reqcoon's Cockpit UI in `cmoniq-tools.json`. */
export const REQCOON_UI_LABEL = "Reqcoon Cockpit"

/** Health route registered for reqcoon's Cockpit UI in `cmoniq-tools.json`. */
export const REQCOON_UI_HEALTH_PATH = "/healthz"

/** Create a short-TTL live discovery cache probing sibling cockpits in `cmoniq-tools.json`. */
export function createReqcoonCockpitDiscovery(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
): { discover(force?: boolean): Promise<CmoniqAvailableUisResult>; invalidate(): void } {
  return createCmoniqUiDiscoveryCache({
    excludeTool: REQCOON_TOOL_KEY,
    env,
    ...(fetchImpl ? { fetchImpl } : {}),
  })
}

/** Register or update `tools.reqcoon.{uiUrl,uiLabel,uiHealthPath}` in `cmoniq-tools.json`. */
export function registerReqcoonUiUrl(
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): { readonly path: string; readonly uiUrl: string } {
  const validated = validateToolUiUrl(url, "reqcoon uiUrl")
  if (!validated) {
    throw new Error(`REFUSED: invalid reqcoon uiUrl "${url}".`)
  }
  const path = cmoniqToolsPath(env)
  setCmoniqToolUi(path, REQCOON_TOOL_KEY, {
    uiUrl: validated,
    uiLabel: REQCOON_UI_LABEL,
    uiHealthPath: REQCOON_UI_HEALTH_PATH,
    package: "@cmoniq/cmoniq-reqcoon",
  })
  return { path, uiUrl: validated }
}
