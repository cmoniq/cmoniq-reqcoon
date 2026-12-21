import { existsSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"
import {
  LEGACY_STANDALONE_MANIFEST_NAME,
  PROJECTS_FOLDER,
  STANDALONE_MANIFEST_NAME,
  jsonPathOf,
} from "./config-paths.js"

/**
 * The finding of the config files of a workspace.
 *
 * A workspace holds its configs in `.reqcoon/`: the registry of the workspace and the
 * manifest of every project. A project that is not in the registry holds its manifest
 * beside its own files, as `alignment.json`. The folders of the past are found as well,
 * so that the migration can find the files it has to convert.
 */

/** One legacy config and the JSON config that replaces it. */
export interface LegacyConfig {
  /** The TOML file of the past. */
  readonly legacyPath: string
  /** The JSON file that replaces it. */
  readonly jsonPath: string
}

/** The folders the walk of a workspace does not enter. */
export const SKIP_FOLDERS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".venv",
  "__pycache__",
  "06_agents_working_directory",
  "07_agents_docs",
])

/**
 * The standalone manifests of a workspace, by the name of the file.
 *
 * The walk goes four folders deep and does not enter the folders that hold no project.
 */
export function findStandaloneManifests(workspaceRoot: string, fileName: string): string[] {
  const root = resolve(workspaceRoot)
  const found: string[] = []
  const walk = (dir: string, depth: number): void => {
    if (depth > 4) return
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.isFile() && entry.name === fileName) {
        found.push(join(dir, entry.name))
      } else if (entry.isDirectory() && !SKIP_FOLDERS.has(entry.name) && !entry.name.startsWith(".")) {
        walk(join(dir, entry.name), depth + 1)
      }
    }
  }
  walk(root, 0)
  return found.sort()
}

/**
 * The legacy configs of a workspace, each with the JSON config that replaces it.
 *
 * The registry of the workspace, the manifests of the projects and the standalone
 * manifests of the projects that are not in the registry.
 */
export function findLegacyConfigs(workspaceRoot: string): LegacyConfig[] {
  const root = resolve(workspaceRoot)
  const configs: LegacyConfig[] = []

  const workspaceLegacy = join(root, ".reqcoon", "workspace.toml")
  if (existsSync(workspaceLegacy)) {
    configs.push({ legacyPath: workspaceLegacy, jsonPath: jsonPathOf(workspaceLegacy) })
  }

  const projectsFolder = join(root, PROJECTS_FOLDER)
  if (existsSync(projectsFolder)) {
    for (const name of readdirSync(projectsFolder).filter((entry) => entry.endsWith(".toml")).sort()) {
      const legacyPath = join(projectsFolder, name)
      configs.push({ legacyPath, jsonPath: jsonPathOf(legacyPath) })
    }
  }

  for (const legacyPath of findStandaloneManifests(root, LEGACY_STANDALONE_MANIFEST_NAME)) {
    configs.push({ legacyPath, jsonPath: jsonPathOf(legacyPath) })
  }

  return configs
}

/** The name of the standalone manifest of a project, as JSON. */
export const STANDALONE_MANIFEST_FILE = STANDALONE_MANIFEST_NAME
