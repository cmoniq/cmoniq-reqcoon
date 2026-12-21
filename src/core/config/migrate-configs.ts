import { existsSync, readFileSync, rmSync } from "node:fs"
import { writeJsonConfigAtomic } from "@cmoniq/cmoniq-config"
import { findLegacyConfigs, type LegacyConfig } from "./find-configs.js"
import { parseLegacyToml } from "./parse-legacy-toml.js"

/**
 * The migration of the legacy TOML configs of a workspace to JSON.
 *
 * The tool reads JSON only. The migration reads the TOML configs of a workspace once,
 * writes the JSON that replaces them, and leaves the workspace with one format. It
 * writes nothing until "--apply" is given, and it removes a TOML file only after the
 * JSON that holds its content is written.
 */

/** What the migration did, or what it would do. */
export interface MigrationOutcome {
  /** The configs that were written, or that would be written. */
  readonly migrated: readonly LegacyConfig[]
  /** The configs whose JSON is already there; the TOML file was left alone. */
  readonly alreadyPresent: readonly LegacyConfig[]
}

/**
 * Migrate the legacy configs of a workspace to JSON.
 *
 * A config whose JSON is already there is not written again: the JSON is the config
 * the tool reads, and the TOML file beside it is a leftover of the past.
 */
export function migrateConfigs(
  workspaceRoot: string,
  options: { readonly apply: boolean },
): MigrationOutcome {
  const migrated: LegacyConfig[] = []
  const alreadyPresent: LegacyConfig[] = []

  for (const config of findLegacyConfigs(workspaceRoot)) {
    if (existsSync(config.jsonPath)) {
      alreadyPresent.push(config)
      continue
    }
    const parsed = parseLegacyConfig(config.legacyPath)
    if (options.apply) {
      writeJsonConfigAtomic(config.jsonPath, parsed)
      rmSync(config.legacyPath)
    }
    migrated.push(config)
  }

  return { migrated, alreadyPresent }
}

/**
 * The content of a legacy config.
 *
 * A file the reader does not understand is a refusal and not an empty config: a config
 * that lost its content is worse than a config that was not migrated.
 */
function parseLegacyConfig(legacyPath: string): Record<string, unknown> {
  let parsed: Record<string, unknown>
  try {
    parsed = parseLegacyToml(readFileSync(legacyPath, "utf8"))
  } catch (cause) {
    throw new Error(
      `ERROR: the legacy config ${legacyPath} cannot be read: ${cause instanceof Error ? cause.message : String(cause)}\n` +
        `  Fix the file, or migrate it by hand, then read the workspace again.`,
      { cause },
    )
  }
  if (Object.keys(parsed).length === 0) {
    throw new Error(
      `ERROR: the legacy config ${legacyPath} holds nothing the reader understands.\n` +
        `  Migrate it by hand into ${legacyPath.replace(/\.toml$/, ".json")}, then read the workspace again.`,
    )
  }
  return parsed
}
