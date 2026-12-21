import { join } from "node:path"

/**
 * The names of the config files of a workspace.
 *
 * Every config of Reqcoon is JSON: the registry of the workspace, the manifest of every
 * project and the standalone manifest of a project. The names of the files of the past
 * are here as well, because the tool has to find them to migrate them, and because a
 * workspace that still carries one is a workspace the tool cannot read.
 */

/** The folder of the configs of a workspace. */
export const CONFIG_FOLDER = ".reqcoon"

/** The registry of the workspace, as JSON. */
export const WORKSPACE_CONFIG_PATH = join(CONFIG_FOLDER, "workspace.json")

/** The registry of the workspace, as it was in TOML. */
export const LEGACY_WORKSPACE_CONFIG_PATH = join(CONFIG_FOLDER, "workspace.toml")

/** The folder of the manifests of the projects. */
export const PROJECTS_FOLDER = join(CONFIG_FOLDER, "projects")

/** The standalone manifest of a project, as JSON. */
export const STANDALONE_MANIFEST_NAME = "alignment.json"

/** The standalone manifest of a project, as it was in TOML. */
export const LEGACY_STANDALONE_MANIFEST_NAME = "alignment.toml"

/**
 * The JSON config that replaces a legacy TOML config.
 *
 * The name of the file changes and nothing else: the folder of the config and the name
 * of the project stay as they are, so the migration writes the config where the tool
 * looks for it.
 */
export function jsonPathOf(legacyPath: string): string {
  return legacyPath.endsWith(".toml") ? `${legacyPath.slice(0, -".toml".length)}.json` : legacyPath
}
