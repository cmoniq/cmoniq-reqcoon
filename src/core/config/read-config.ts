import { existsSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { readJsonConfig } from "@cmoniq/cmoniq-config"
import {
  LEGACY_WORKSPACE_CONFIG_PATH,
  WORKSPACE_CONFIG_PATH,
  jsonPathOf,
} from "./config-paths.js"

/**
 * The reading of the configs of a workspace.
 *
 * Every config is JSON, and every config is read through the shared config layer of the
 * cmoniq tools: one place reads the JSON of every tool, so two tools never disagree
 * about what a config says. A config that cannot be read is a refusal and not an empty
 * config — a tool that acts on a config it does not understand acts on the wrong thing.
 *
 * A workspace that still carries a TOML config is refused as well: the tool reads JSON
 * only, and a silent fallback to the file of the past would let a workspace look
 * configured while the tool reads something else. The way out is the migration.
 */

/** The error of a workspace that carries a config the tool cannot read. */
export class LegacyConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "LegacyConfigError"
  }
}

/**
 * The refusal of a legacy TOML config.
 *
 * The message names the file that is there, the JSON file that belongs to it, and the
 * command that makes the workspace readable.
 */
export function legacyConfigRefusal(legacyPath: string): LegacyConfigError {
  const jsonPath = jsonPathOf(legacyPath)
  const folder = join(legacyPath, "..")
  const nearest = existsSync(jsonPath)
    ? `The JSON config that belongs to it is there: ${jsonPath}.`
    : `The folder ${folder} holds no JSON config for it.`
  return new LegacyConfigError(
    [
      `REFUSED: ${legacyPath} is a TOML config, and reqcoon reads the configs of a workspace as JSON.`,
      `  ${nearest}`,
      `  Migrate the workspace, then read it again: reqcoon config migrate --apply --dir ${folder}`,
    ].join("\n"),
  )
}

/**
 * The registry of the workspace, as JSON.
 *
 * A workspace without a registry registers nothing: the function returns `undefined`
 * and every caller stays as it was. A workspace that carries the registry of the past
 * is refused — the JSON registry is the one the tool reads.
 */
export function readWorkspaceConfig(workspaceRoot: string): Record<string, unknown> | undefined {
  const root = resolve(workspaceRoot)
  const jsonPath = join(root, WORKSPACE_CONFIG_PATH)
  const legacyPath = join(root, LEGACY_WORKSPACE_CONFIG_PATH)
  if (!existsSync(jsonPath)) {
    if (existsSync(legacyPath)) throw legacyConfigRefusal(legacyPath)
    return undefined
  }
  return readJsonConfig(jsonPath)
}

/**
 * The manifest of a project, as JSON.
 *
 * The manifest is a file of its own, and the file that is not there is a refusal of
 * the shared layer. A manifest that is a TOML file is refused as well: the tool reads
 * JSON only.
 */
export function readManifestConfig(manifestPath: string): Record<string, unknown> {
  const absPath = resolve(manifestPath)
  if (absPath.endsWith(".toml")) throw legacyConfigRefusal(absPath)
  return readJsonConfig(absPath)
}

/**
 * The legacy configs of a folder whose JSON config is not there.
 *
 * A TOML file without its JSON is a config the tool cannot read: the file that is
 * there is not the config the tool looks for.
 */
export function legacyConfigsWithoutJson(folder: string): string[] {
  if (!existsSync(folder)) return []
  let names: string[]
  try {
    names = readdirSync(folder)
  } catch {
    return []
  }
  return names
    .filter((name) => name.endsWith(".toml"))
    .filter((name) => !existsSync(join(folder, `${name.slice(0, -".toml".length)}.json`)))
    .map((name) => join(folder, name))
}
