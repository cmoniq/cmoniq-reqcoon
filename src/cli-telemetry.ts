/**
 * Telemetry and feedback CLI handlers and fail-open lifecycle telemetry wiring for reqcoon (SRQ-REQ-093).
 */
import { join } from "node:path"
import {
  clearInstallIdIfLastToolPurged,
  finalizeToolCliTelemetry,
  maybeDispatchToolDailyPulse,
  maybeDispatchToolUninstallPulse,
  readTelemetryDoctorStatus,
  recordToolUsageActivity,
  runFeedbackCliCommand,
  runTelemetryCliCommand,
  xdgConfigHome,
  type PulseSendResult,
  type TelemetryDoctorStatus,
  type TelemetryFetch,
  type ToolTelemetryIdentity,
} from "@cmoniq/cmoniq-config"
import { collectProblemEventCounts, redactText } from "@cmoniq/cmoniq-logging"
import { VERSION } from "./cli-help.js"
import { REQCOON_TOOL } from "./core/agent-permissions.js"
import { eventOf } from "./logging/events.js"
import { printResult, reportRefusal } from "./logging/output.js"

const SKIP_CLI_TELEMETRY = new Set(["mcp", "ui", "telemetry", "feedback", "uninstall", "help", "--help", "-h", "version", "--version", "-v"])

export const reqcoonTelemetryIdentity: ToolTelemetryIdentity = {
  tool: REQCOON_TOOL,
  version: VERSION,
  configFilePath: (env) => join(xdgConfigHome(env), "reqcoon", "config.json"),
  collectProblemStats: ({ env, now }) => collectProblemEventCounts({ env, now }),
}

export interface ReqcoonTelemetryCliOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly baseUrl?: string
  readonly now?: Date | string
  readonly fetchImpl?: TelemetryFetch
  readonly generateId?: () => string
}

export function readReqcoonTelemetryStatus(env: NodeJS.ProcessEnv = process.env): TelemetryDoctorStatus {
  return readTelemetryDoctorStatus(env)
}

export function runReqcoonTelemetryCommand(
  args: readonly string[],
  options: ReqcoonTelemetryCliOptions = {},
): number {
  const env = options.env ?? process.env
  try {
    const problemSummary = collectProblemEventCounts({ env, now: options.now })
    const result = runTelemetryCliCommand(args, {
      tool: REQCOON_TOOL,
      version: VERSION,
      env,
      baseUrl: options.baseUrl,
      now: options.now,
      topProblemEvents: problemSummary.topProblemEvents,
      generateId: options.generateId,
    })
    printResult(result.text)
    return 0
  } catch (err) {
    reportRefusal(err instanceof Error ? err.message : String(err), eventOf("reqcoon", "cli", "refused"))
    return 2
  }
}

export async function runReqcoonFeedbackCommand(
  args: readonly string[],
  options: ReqcoonTelemetryCliOptions = {},
): Promise<number> {
  const env = options.env ?? process.env
  try {
    const result = await runFeedbackCliCommand(args, {
      tool: REQCOON_TOOL,
      version: VERSION,
      redact: redactText,
      env,
      baseUrl: options.baseUrl,
      fetchImpl: options.fetchImpl,
    })
    printResult(result.text)
    return 0
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    reportRefusal(message, eventOf("reqcoon", "cli", "refused"))
    return message.startsWith("ERROR:") ? 1 : 2
  }
}

export async function maybeDispatchReqcoonDailyPulse(
  options: ReqcoonTelemetryCliOptions = {},
): Promise<PulseSendResult> {
  return maybeDispatchToolDailyPulse(reqcoonTelemetryIdentity, options)
}

export async function maybeDispatchReqcoonUninstallPulse(
  options: ReqcoonTelemetryCliOptions = {},
): Promise<PulseSendResult> {
  return maybeDispatchToolUninstallPulse(reqcoonTelemetryIdentity, options)
}

export function clearReqcoonInstallIdIfLastPurged(env: NodeJS.ProcessEnv = process.env): void {
  clearInstallIdIfLastToolPurged(env)
}

export function recordReqcoonUsage(input: {
  readonly env?: NodeJS.ProcessEnv
  readonly now?: Date | string
  readonly runs?: number
  readonly errors?: number
  readonly refusals?: number
}): void {
  recordToolUsageActivity({ tool: REQCOON_TOOL, version: VERSION, ...input })
}

export function finalizeReqcoonCliTelemetry(
  argv: readonly string[],
  exitCode: number,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const cmd = argv[0] ?? ""
  if (cmd === "" || SKIP_CLI_TELEMETRY.has(cmd)) return
  finalizeToolCliTelemetry(reqcoonTelemetryIdentity, argv, exitCode, env)
}
