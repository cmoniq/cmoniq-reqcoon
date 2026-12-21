import { blankAllowedProjectRefusal, emptyProjectRefusal, projectNotAllowedRefusal } from "./bridge-refusals.js"
import { readWorkspaceConfig } from "../core/config/read-config.js"
import { strArr } from "../core/config/config-value.js"

/**
 * Which projects the read-only bridge may serve.
 *
 * The bridge is for the personal projects of Simon: it names them in an allowlist and
 * refuses every other one. The allowlist is the one wall — there is no second rule
 * behind it, and the rule about what the board may hold is not this project's.
 */

/**
 * Default personal-project allowlist for Marvin's read-only Reqcoon bridge.
 *
 * A project that is not named here is refused, whatever the caller asks for.
 */
export const DEFAULT_PERSONAL_PROJECT_ALLOWLIST: readonly string[] = [
  "marvin",
  "board",
  "simon-workbench",
  "rattorney",
  "rizzstructions",
  "reqcoon",
  "noble-rot",
  "noble-rot-development",
]

/** The reasons why the bridge refuses a call. */
export type BridgeErrorCode = "PROJECT_NOT_ALLOWED" | "WRITE_REFUSED" | "INVALID_ARGUMENT"

/** The refusal of the bridge, with the code that names what was refused. */
export class BridgeAccessError extends Error {
  readonly code: BridgeErrorCode

  /**
   * Build the error of a refusal: the code tells what was refused, the message carries
   * the verdict, the cause and the way out.
   */
  constructor(code: BridgeErrorCode, message: string) {
    super(message)
    this.name = "BridgeAccessError"
    this.code = code
  }
}

/**
 * The projects the bridge may serve: the list of the caller, `REQCOON_BRIDGE_ALLOW_PROJECTS`
 * (comma-separated), or the fallback allowlist.
 *
 * A blank id of the list of the caller is refused, never dropped: the list is a request,
 * and a request that names no project is a mistake that has to be seen.
 */
export function resolveAllowedProjectSet(allowProjects?: readonly string[]): Set<string> {
  const fromEnv = process.env.REQCOON_BRIDGE_ALLOW_PROJECTS
  // A blank segment of the environment variable names no project and is dropped, so that a
  // stray comma in the shell does not take the bridge down.
  const fromEnvIds =
    fromEnv === undefined
      ? []
      : fromEnv
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s !== "")
  const ids =
    allowProjects !== undefined && allowProjects.length > 0
      ? allowProjects
      : fromEnvIds.length > 0
        ? fromEnvIds
        : DEFAULT_PERSONAL_PROJECT_ALLOWLIST
  const allowed = new Set<string>()
  for (const raw of ids) {
    const id = raw.trim()
    if (id === "") {
      throw new BridgeAccessError("INVALID_ARGUMENT", blankAllowedProjectRefusal(ids))
    }
    allowed.add(id)
  }
  return allowed
}

/**
 * Projects declared in `<workspaceRoot>/.reqcoon/workspace.json` (`workspace.projects`),
 * or `undefined` when the workspace declares none.
 *
 * Used only as the workstation default for non-Marvin bridge clients (`--client agents`)
 * when neither `--allow` nor `REQCOON_BRIDGE_ALLOW_PROJECTS` is set, so Marvin's narrow
 * `DEFAULT_PERSONAL_PROJECT_ALLOWLIST` is never widened implicitly.
 */
export function resolveWorkspaceAllowlist(workspaceRoot: string): readonly string[] | undefined {
  const parsed = readWorkspaceConfig(workspaceRoot)
  if (!parsed) return undefined
  const ws = parsed.workspace
  if (!ws || typeof ws !== "object" || Array.isArray(ws)) return undefined
  const projects = strArr((ws as Record<string, unknown>).projects)
  return projects.length > 0 ? projects : undefined
}

/** Refuse a project the bridge may not serve, and say why. */
export function assertProjectAllowed(projectId: string, allowedSet: ReadonlySet<string>): void {
  const id = projectId.trim()
  if (!id) {
    throw new BridgeAccessError("INVALID_ARGUMENT", emptyProjectRefusal(projectId, [...allowedSet]))
  }
  if (!allowedSet.has(id)) {
    throw new BridgeAccessError("PROJECT_NOT_ALLOWED", projectNotAllowedRefusal(id, [...allowedSet]))
  }
}
