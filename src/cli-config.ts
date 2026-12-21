import { resolve } from "node:path"
import { readFlag } from "./cli-args.js"
import { migrateConfigs } from "./core/config/migrate-configs.js"
import type { LegacyConfig } from "./core/config/find-configs.js"
import { printResult, reportRefusal } from "./logging/output.js"
import { eventOf } from "./logging/events.js"
import { configUsageRefusal } from "./cli-refusals.js"

/**
 * The command line of the configs of a workspace.
 *
 * The tool reads the configs of a workspace as JSON. The command that migrates a
 * workspace that still carries the configs of the past is here: it reads the TOML
 * configs once, writes the JSON that replaces them, and writes nothing until "--apply"
 * is given.
 */

/** Run the commands of the configs of a workspace. */
export async function runConfigCommand(
  rest: readonly string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  const [sub, ...subRest] = rest
  if (sub === "migrate") {
    return await runMigrateCommand(subRest, root, writeOut)
  }
  reportRefusal(configUsageRefusal(), eventOf("reqcoon", "config", "refused"))
  return 2
}

/**
 * Migrate the configs of a workspace from TOML to JSON.
 *
 * Without "--apply" the command writes nothing and names the files it would write: the
 * developer sees the plan before the workspace changes.
 */
async function runMigrateCommand(
  rest: readonly string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  const dir = readFlag(rest, "--dir")
  const apply = rest.includes("--apply")
  const asJson = rest.includes("--json")
  const target = resolve(dir ?? root)

  const outcome = migrateConfigs(target, { apply })

  if (asJson) {
    await writeOut(
      `${JSON.stringify(
        {
          command: "config migrate",
          root: target,
          applied: apply,
          migrated: outcome.migrated.map(configEntry),
          alreadyPresent: outcome.alreadyPresent.map(configEntry),
        },
        null,
        2,
      )}\n`,
    )
    return 0
  }

  if (outcome.migrated.length === 0 && outcome.alreadyPresent.length === 0) {
    printResult(`No legacy config in ${target} — the workspace holds JSON configs only.`)
    return 0
  }
  for (const config of outcome.migrated) {
    printResult(`${config.legacyPath} → ${config.jsonPath}`)
  }
  for (const config of outcome.alreadyPresent) {
    printResult(`${config.legacyPath} — the JSON config is already there: ${config.jsonPath}`)
  }
  if (!apply) {
    printResult("Nothing was written. Run it again with --apply to migrate the configs.")
    return 0
  }
  printResult(`Migrated ${outcome.migrated.length} config(s) in ${target}.`)
  return 0
}

/** One migrated config, as the JSON output names it. */
function configEntry(config: LegacyConfig): { legacy: string; json: string } {
  return { legacy: config.legacyPath, json: config.jsonPath }
}
