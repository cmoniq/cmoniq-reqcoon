/**
 * Update and doctor lifecycle operations for Reqcoon (`reqcoon update`, `reqcoon doctor`).
 */
import {
  cmoniqToolsPath,
  readCmoniqToolsRegistry,
  readConnectionData,
  readMapExtension,
} from "@cmoniq/cmoniq-config"
import {
  formatDoctorConnectionLines,
  inspectDoctorConnections,
  type DoctorConnectionsReport,
} from "@cmoniq/cmoniq-map"
import {
  checkToolSkills,
  formatToolSkillDrift,
  formatToolSkillDriftSummary,
  installToolSkills,
  loadRizzdeck,
  skillDriftRemediation,
  validateRizzdeck,
  type ToolInstallInput,
} from "@cmoniq/cmoniq-rizzler"
import {
  REQCOON_PACKAGE,
  REQCOON_TOOL,
  registerReqcoon,
} from "./core/agent-permissions.js"
import { reqcoonDeckFolder, reqcoonPushFunction } from "./cli-lifecycle.js"
import { readReqcoonTelemetryStatus } from "./cli-telemetry.js"

type ReqcoonIde = NonNullable<ToolInstallInput["ides"]>[number]

/** One diagnostic check produced by `reqcoon doctor`. */
export interface ReqcoonDoctorCheck {
  readonly name: string
  readonly ok: boolean
  readonly detail: string
  readonly remediation?: string
}

/** Inputs for `runReqcoonUpdate`. */
export interface ReqcoonUpdateOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly dryRun?: boolean
  readonly ide?: ReqcoonIde
  readonly deckFolder?: string
}

/** Result of `runReqcoonUpdate`. */
export interface ReqcoonUpdateResult {
  readonly command: "update"
  readonly ok: true
  readonly tool: typeof REQCOON_TOOL
  readonly registryPath: string
  readonly dryRun: boolean
  readonly skills: {
    readonly written: readonly string[]
    readonly unchanged: readonly string[]
    readonly kept: readonly string[]
    readonly removed: readonly string[]
    readonly rizzplays: readonly string[]
  }
}

/** Inputs for `runReqcoonDoctor`. */
export interface ReqcoonDoctorOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly ide?: ReqcoonIde
  readonly deckFolder?: string
}

/** Result of `runReqcoonDoctor`. */
export interface ReqcoonDoctorResult {
  readonly command: "doctor"
  readonly ok: boolean
  readonly tool: typeof REQCOON_TOOL
  readonly registryPath: string
  readonly telemetry: { readonly dailyPulse: boolean; readonly checkIns: boolean }
  readonly checks: readonly ReqcoonDoctorCheck[]
  readonly connections: DoctorConnectionsReport
}

/** Refresh Reqcoon's tools-registry entry and compiled IDE skills idempotently. */
export function runReqcoonUpdate(options: ReqcoonUpdateOptions = {}): ReqcoonUpdateResult {
  const env = options.env ?? process.env
  const dryRun = options.dryRun === true
  const registryPath = cmoniqToolsPath(env)
  const deckDir = options.deckFolder ?? reqcoonDeckFolder()
  if (deckDir === undefined) {
    throw new Error("the deck of reqcoon is missing: expected rizzdeck/rizzdeck.json inside the package.")
  }
  const deck = loadRizzdeck(deckDir)
  validateRizzdeck(deck)
  const pushFunction = reqcoonPushFunction(deckDir)
  if (!dryRun) {
    registerReqcoon(deckDir, env, registryPath, pushFunction)
  }
  const skillReport = installToolSkills({
    tool: REQCOON_TOOL,
    deck,
    deckFolder: deckDir,
    pushFunction,
    ...(options.ide === undefined ? {} : { ides: [options.ide] }),
    dryRun,
    env,
  })
  return {
    command: "update",
    ok: true,
    tool: REQCOON_TOOL,
    registryPath,
    dryRun,
    skills: {
      written: skillReport.written,
      unchanged: skillReport.unchanged,
      kept: skillReport.kept,
      removed: skillReport.removed,
      rizzplays: skillReport.rizzplays,
    },
  }
}

/** Verify Reqcoon's deck, tools-registry entry, and installed IDE skills without writing files. */
export function runReqcoonDoctor(options: ReqcoonDoctorOptions = {}): ReqcoonDoctorResult {
  const env = options.env ?? process.env
  const registryPath = cmoniqToolsPath(env)
  const checks: ReqcoonDoctorCheck[] = []

  const deckDir = options.deckFolder ?? reqcoonDeckFolder()
  let deck: ReturnType<typeof loadRizzdeck> | undefined
  if (deckDir === undefined) {
    checks.push({
      name: "deck",
      ok: false,
      detail: "shipped rizzdeck/rizzdeck.json was not found inside the reqcoon package",
      remediation: "npm install -g @cmoniq/cmoniq-reqcoon",
    })
  } else {
    try {
      deck = loadRizzdeck(deckDir)
      validateRizzdeck(deck)
      checks.push({ name: "deck", ok: true, detail: `rizzdeck valid at ${deckDir}` })
    } catch (error) {
      checks.push({
        name: "deck",
        ok: false,
        detail: `rizzdeck invalid at ${deckDir}: ${error instanceof Error ? error.message : String(error)}`,
        remediation: "npm install -g @cmoniq/cmoniq-reqcoon",
      })
    }
  }

  try {
    const entry = readCmoniqToolsRegistry(registryPath).tools[REQCOON_TOOL]
    if (entry === undefined) {
      checks.push({
        name: "registry",
        ok: false,
        detail: `reqcoon is not registered in ${registryPath}`,
        remediation: "reqcoon init --yes",
      })
    } else if (entry.package !== REQCOON_PACKAGE || entry.rizzdeck === undefined) {
      checks.push({
        name: "registry",
        ok: false,
        detail: `reqcoon entry in ${registryPath} is incomplete`,
        remediation: "reqcoon update",
      })
    } else {
      checks.push({ name: "registry", ok: true, detail: `reqcoon registered in ${registryPath}` })
    }
  } catch (error) {
    checks.push({
      name: "registry",
      ok: false,
      detail: `registry unreadable at ${registryPath}: ${error instanceof Error ? error.message : String(error)}`,
      remediation: `repair ${registryPath} and run reqcoon init --yes`,
    })
  }

  if (deck !== undefined && deckDir !== undefined) {
    try {
      const report = checkToolSkills({
        tool: REQCOON_TOOL,
        deck,
        deckFolder: deckDir,
        ...(options.ide === undefined ? {} : { ides: [options.ide] }),
        env,
      })
      if (report.upToDate) {
        checks.push({ name: "skills", ok: true, detail: "installed reqcoon skills are up to date" })
      } else {
        const counts = formatToolSkillDriftSummary(report)
        const drift = formatToolSkillDrift(report)
        const detail =
          counts.length > 0
            ? `reqcoon skills need refresh (${counts.join(", ")}): ${drift.join(", ")}`
            : "reqcoon skills need refresh"
        checks.push({
          name: "skills",
          ok: false,
          detail,
          remediation: skillDriftRemediation(report, "reqcoon update"),
        })
      }
    } catch (error) {
      checks.push({
        name: "skills",
        ok: false,
        detail: `skill check failed: ${error instanceof Error ? error.message : String(error)}`,
        remediation: "reqcoon update",
      })
    }
  }

  return {
    command: "doctor",
    ok: checks.every((check) => check.ok),
    tool: REQCOON_TOOL,
    registryPath,
    telemetry: readReqcoonTelemetryStatus(env),
    checks,
    connections: inspectDoctorConnections(
      REQCOON_TOOL,
      () => readConnectionData(env),
      () => readMapExtension(env),
    ),
  }
}

/** Render human-readable output for `reqcoon update`. */
export function renderReqcoonUpdate(result: ReqcoonUpdateResult): string {
  const lines = [
    result.dryRun
      ? "reqcoon update preview (no files changed):"
      : "reqcoon installation is up to date.",
    `  registry: ${result.registryPath}`,
    `  skills: ${result.skills.written.length} written, ${result.skills.unchanged.length} unchanged, ${result.skills.rizzplays.length} rizzplay(s)`,
  ]
  for (const file of result.skills.written) {
    lines.push(`  ${result.dryRun ? "would write" : "written"}: ${file}`)
  }
  return lines.join("\n")
}

/** Render human-readable output for `reqcoon doctor`. */
export function renderReqcoonDoctor(result: ReqcoonDoctorResult): string {
  const lines = result.checks.map(
    (check) => `${check.ok ? "ok  " : "FAIL"} ${check.name}: ${check.detail}${check.remediation ? ` -> ${check.remediation}` : ""}`,
  )
  for (const line of formatDoctorConnectionLines(result.connections)) lines.push(`map  ${line}`)
  return lines.join("\n")
}
