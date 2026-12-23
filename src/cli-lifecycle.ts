/**
 * Lifecycle commands for Reqcoon: `reqcoon init`, `update`, `doctor`, and `uninstall`.
 *
 * - `reqcoon init` previews changes unless `--yes` is given (and never writes with `--dry-run`).
 *   When applied, it registers `tools.reqcoon` (package, deck path, MCP agent permissions) in
 *   the Cmoniq tools registry and delivers compiled Reqcoon skills through `@cmoniq/cmoniq-rizzler`.
 * - `reqcoon update` refreshes the registry entry and the installed skills of the same shape.
 * - `reqcoon doctor` reports the deck, the registry entry, and the installed skills.
 * - `reqcoon uninstall` removes installed Reqcoon skills/rizzplays through `@cmoniq/cmoniq-rizzler`
 *   and removes `tools.reqcoon` from the Cmoniq tools registry, while preserving `.specify/`,
 *   `.reqcoon/`, and local records on disk. It takes no IDE: it always removes them all.
 */
import { existsSync, rmSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  removeCmoniqToolEntry,
  xdgConfigHome,
  type CmoniqPushFunction,
} from "@cmoniq/cmoniq-config"
import {
  installToolSkills,
  loadRizzdeck,
  pushRizzplay,
  removeToolSkills,
  validateRizzdeck,
  type PushRizzplayOptions,
  type PushRizzplayReport,
  type ToolInstallInput,
} from "@cmoniq/cmoniq-rizzler"
import { readFlag } from "./cli-args.js"
import { tokenize, unknownFlagOf, unknownWordRefusal } from "./cli-levels.js"
import { REQCOON_LEVELS, REQCOON_VALUE_FLAGS } from "./cli-level-tree.js"
import { clearReqcoonInstallIdIfLastPurged, maybeDispatchReqcoonUninstallPulse } from "./cli-telemetry.js"
import {
  REQCOON_PACKAGE,
  REQCOON_TOOL,
  registerReqcoon,
} from "./core/agent-permissions.js"
import {
  renderReqcoonDoctor,
  renderReqcoonUpdate,
  runReqcoonDoctor,
  runReqcoonUpdate,
} from "./cli-lifecycle-doctor.js"
import { eventOf } from "./logging/events.js"
import { printResult, reportRefusal } from "./logging/output.js"

const DECK_FOLDER_NAME = "rizzdeck"
const DECK_FILE_NAME = "rizzdeck.json"
const SUPPORTED_IDES = ["opencode", "claude-code", "antigravity", "codex"] as const
type ReqcoonIde = NonNullable<ToolInstallInput["ides"]>[number]

/** One step of `reqcoon init`. */
export interface ReqcoonInitStep {
  readonly what: string
  readonly ok: true
  readonly detail: string
}

/** Inputs for `runReqcoonInit`. */
export interface ReqcoonInitOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly yes?: boolean
  readonly dryRun?: boolean
  readonly ide?: ReqcoonIde
  readonly deckFolder?: string
}

/** Result of `runReqcoonInit`. */
export interface ReqcoonInitResult {
  readonly ok: true
  readonly tool: typeof REQCOON_TOOL
  readonly applied: boolean
  readonly registryPath: string
  readonly steps: readonly ReqcoonInitStep[]
  readonly skills: {
    readonly written: readonly string[]
    readonly unchanged: readonly string[]
    readonly kept: readonly string[]
    readonly removed: readonly string[]
    readonly rizzplays: readonly string[]
  }
}

/** Inputs for `runReqcoonUninstall`. */
export interface ReqcoonUninstallOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly dryRun?: boolean
  readonly purge?: boolean
}

/** Result of `runReqcoonUninstall`. */
export interface ReqcoonUninstallResult {
  readonly ok: true
  readonly tool: typeof REQCOON_TOOL
  readonly registryPath: string
  readonly registryRemoved: boolean
  readonly removed: readonly string[]
  readonly absent: readonly string[]
  readonly purged: readonly string[]
  readonly dryRun: boolean
}

/** Locate the `rizzdeck/` directory shipped with the Reqcoon package. */
export function reqcoonDeckFolder(start: string = dirname(fileURLToPath(import.meta.url))): string | undefined {
  let folder = start
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = join(folder, DECK_FOLDER_NAME)
    if (existsSync(join(candidate, DECK_FILE_NAME))) return candidate
    const parent = dirname(folder)
    if (parent === folder) return undefined
    folder = parent
  }
  return undefined
}

/** Resolve the pushFunction record for `tools.reqcoon` in `cmoniq-tools.json` (SRQ-REQ-092). */
export function reqcoonPushFunction(deckDir: string): CmoniqPushFunction {
  return { entry: resolve(deckDir, "../dist/src/cli-lifecycle.js"), push: "pushReqcoonRizzplay" }
}

/** Rizzplay push function invoked by rizzstructions to refresh reqcoon's compiled rizzplay (SRQ-REQ-092). */
export function pushReqcoonRizzplay(options: PushRizzplayOptions = {}): PushRizzplayReport {
  const deckDir = reqcoonDeckFolder()
  return pushRizzplay({
    tool: REQCOON_TOOL,
    ...(deckDir === undefined ? {} : { deckFolder: deckDir }),
    env: options.env,
    dryRun: options.dryRun,
    base: options.base,
  })
}

function loadValidatedDeck(folder: string) {
  const deck = loadRizzdeck(folder)
  validateRizzdeck(deck)
  return deck
}

function unknownIdeRefusal(command: "init" | "update" | "doctor", value: string): string {
  return [
    `REFUSED: the command line of reqcoon ${command} did not accept IDE "${value}".`,
    `  valid IDEs: ${SUPPORTED_IDES.join(", ")}`,
    `  Run: reqcoon ${command} --ide ${SUPPORTED_IDES[0]}`,
  ].join("\n")
}

/**
 * Initialize Reqcoon on the machine (or preview changes when `yes` is not true or `dryRun` is set).
 */
export function runReqcoonInit(options: ReqcoonInitOptions = {}): ReqcoonInitResult {
  const env = options.env ?? process.env
  const applied = options.yes === true && options.dryRun !== true
  const registryPath = cmoniqToolsPath(env)
  const deckDir = options.deckFolder ?? reqcoonDeckFolder()
  if (deckDir === undefined) {
    throw new Error(
      `the deck of reqcoon is missing: expected ${DECK_FOLDER_NAME}/${DECK_FILE_NAME} inside the package.`,
    )
  }

  const deck = loadValidatedDeck(deckDir)
  const steps: ReqcoonInitStep[] = []

  const existing = readCmoniqToolsRegistry(registryPath).tools[REQCOON_TOOL]
  const alreadyRegistered =
    existing !== undefined && existing.package === REQCOON_PACKAGE && existing.rizzdeck === deckDir

  const pushFunction = reqcoonPushFunction(deckDir)
  if (applied) {
    registerReqcoon(deckDir, env, registryPath, pushFunction)
    steps.push({
      what: "registry",
      ok: true,
      detail: `reqcoon and its agent permissions are recorded in ${registryPath}`,
    })
  } else {
    steps.push({
      what: "registry",
      ok: true,
      detail: alreadyRegistered
        ? `reqcoon is already recorded in ${registryPath}`
        : `reqcoon and its agent permissions would be recorded in ${registryPath}`,
    })
  }

  const skillReport = installToolSkills({
    tool: REQCOON_TOOL,
    deck,
    deckFolder: deckDir,
    pushFunction,
    ...(options.ide === undefined ? {} : { ides: [options.ide] }),
    dryRun: !applied,
    env,
  })
  const skillCount = skillReport.written.length + skillReport.rizzplays.length
  const verb = applied ? "installed" : "would install"
  steps.push({
    what: "skills",
    ok: true,
    detail: `rizzler ${verb} ${skillCount} skill/rizzplay file(s) (${skillReport.unchanged.length} already up to date)`,
  })

  return {
    ok: true,
    tool: REQCOON_TOOL,
    applied,
    registryPath,
    steps,
    skills: {
      written: skillReport.written,
      unchanged: skillReport.unchanged,
      kept: skillReport.kept,
      removed: skillReport.removed,
      rizzplays: skillReport.rizzplays,
    },
  }
}

/**
 * Remove installed Reqcoon skills and unregister `tools.reqcoon` from the Cmoniq tools registry.
 *
 * Repository `.specify/`, `.reqcoon/`, and local records stay untouched.
 */
export function runReqcoonUninstall(options: ReqcoonUninstallOptions = {}): ReqcoonUninstallResult {
  const env = options.env ?? process.env
  const dryRun = options.dryRun === true
  const registryPath = cmoniqToolsPath(env)
  const report = removeToolSkills({ tool: REQCOON_TOOL, env, dryRun })
  const registryRemoved = dryRun ? false : removeCmoniqToolEntry(registryPath, REQCOON_TOOL)
  const purged: string[] = []
  const userConfig = join(xdgConfigHome(env), "reqcoon", "config.json")
  if (options.purge === true && existsSync(userConfig)) {
    if (!dryRun) rmSync(userConfig, { force: true })
    purged.push(userConfig)
  }
  if (options.purge === true && !dryRun) {
    clearReqcoonInstallIdIfLastPurged(env)
  }
  return {
    ok: true,
    tool: REQCOON_TOOL,
    registryPath,
    registryRemoved,
    removed: report.removed,
    absent: report.absent,
    purged,
    dryRun,
  }
}

/** Render human-readable output for `reqcoon init`. */
export function renderReqcoonInit(result: ReqcoonInitResult): string {
  const lines = [
    result.applied
      ? "reqcoon is initialized on the machine."
      : "reqcoon init preview (no files changed):",
    ...result.steps.map((step) => `  ${step.what}: ${step.detail}`),
    ...result.skills.written.map((file) => `  ${result.applied ? "written" : "would write"}: ${file}`),
    ...result.skills.rizzplays.map((file) => `  ${result.applied ? "rizzplay" : "would write rizzplay"}: ${file}`),
  ]
  if (!result.applied) {
    lines.push('  Run "reqcoon init --yes" to apply these changes.')
  }
  return lines.join("\n")
}

/** Render human-readable output for `reqcoon uninstall`. */
export function renderReqcoonUninstall(result: ReqcoonUninstallResult): string {
  const lines = [
    result.dryRun
      ? `dry run: reqcoon would remove ${result.removed.length} skill/rizzplay file(s).`
      : `reqcoon was uninstalled from the machine: ${result.removed.length} file(s) removed, ${result.absent.length} not present.`,
    ...result.removed.map((file) => `  ${result.dryRun ? "would remove" : "removed"}: ${file}`),
    result.dryRun
      ? `  registry: dry run left ${result.registryPath} unchanged`
      : result.registryRemoved
        ? `  registry: removed reqcoon from ${result.registryPath}`
        : `  registry: reqcoon was not registered in ${result.registryPath}`,
    ...result.purged.map((file) => `  ${result.dryRun ? "would purge" : "purged"}: ${file}`),
    '  kept: repository .specify/ and .reqcoon/ directories stay untouched; run "npm uninstall -g @cmoniq/cmoniq-reqcoon" to remove the CLI itself',
  ]
  return lines.join("\n")
}

/** Dispatch `reqcoon init`, `update`, `doctor`, or `uninstall` from the CLI. */
export async function runLifecycleCommand(
  cmd: "init" | "update" | "doctor" | "uninstall",
  rest: readonly string[],
  writeOut: (text: string) => Promise<void>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  // The flags of the level are the flags of the command: a word the level does not know
  // is refused with the words of that level, on the command line and in the API alike.
  const level = REQCOON_LEVELS.children.find((child) => child.name === cmd)
  if (level !== undefined) {
    const unknownFlag = unknownFlagOf(level, tokenize(rest, REQCOON_VALUE_FLAGS))
    if (unknownFlag !== undefined) {
      reportRefusal(
        unknownWordRefusal("reqcoon", [cmd], level, unknownFlag, "flag"),
        eventOf("reqcoon", "cli", "refused"),
      )
      return 2
    }
  }

  const asJson = rest.includes("--json")
  const dryRun = rest.includes("--dry-run")

  // The uninstall takes no IDE: it always removes every recorded skill and unregisters
  // the tool, so there is nothing to choose.
  if (cmd === "uninstall") {
    if (!dryRun) await maybeDispatchReqcoonUninstallPulse({ env })
    const result = runReqcoonUninstall({
      env,
      dryRun,
      purge: rest.includes("--purge"),
    })
    if (asJson) await writeOut(`${JSON.stringify(result, null, 2)}\n`)
    else printResult(renderReqcoonUninstall(result))
    return 0
  }

  const ideRaw = readFlag(rest, "--ide")
  let ide: ReqcoonIde | undefined
  if (rest.includes("--ide")) {
    if (!ideRaw) {
      reportRefusal(unknownIdeRefusal(cmd, "(missing)"), eventOf("reqcoon", "cli", "refused"))
      return 2
    }
    const matched = SUPPORTED_IDES.find((candidate) => candidate === ideRaw)
    if (matched === undefined) {
      reportRefusal(unknownIdeRefusal(cmd, ideRaw), eventOf("reqcoon", "cli", "refused"))
      return 2
    }
    ide = matched
  }

  if (cmd === "init") {
    const result = runReqcoonInit({
      env,
      yes: rest.includes("--yes"),
      dryRun,
      ...(ide === undefined ? {} : { ide }),
    })
    if (asJson) await writeOut(`${JSON.stringify(result, null, 2)}\n`)
    else printResult(renderReqcoonInit(result))
    return 0
  }

  if (cmd === "update") {
    const result = runReqcoonUpdate({
      env,
      dryRun,
      ...(ide === undefined ? {} : { ide }),
    })
    if (asJson) await writeOut(`${JSON.stringify(result, null, 2)}\n`)
    else printResult(renderReqcoonUpdate(result))
    return 0
  }

  const result = runReqcoonDoctor({
    env,
    ...(ide === undefined ? {} : { ide }),
  })
  if (asJson) await writeOut(`${JSON.stringify(result, null, 2)}\n`)
  else printResult(renderReqcoonDoctor(result))
  return result.ok ? 0 : 1
}
