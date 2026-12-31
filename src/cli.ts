#!/usr/bin/env node
import {
  findRunningToolUi,
  openBrowserUrl,
  registerRunningToolUi,
} from "@cmoniq/cmoniq-config"
import { mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import {
  BridgeAccessError,
  reqcoonCheckDrift,
  reqcoonListGaps,
  reqcoonProjectSummary,
  type GapFilter,
} from "./bridge/readonly-bridge.js"
import { resolveWorkspaceAllowlist } from "./bridge/bridge-access.js"
import { evaluateWorkspace } from "./core/report.js"
import { loadRattorneyOngoing } from "./core/rattorney-bridge.js"
import { shownSystemVersions } from "./core/shown-versions.js"
import { readRecordsAs } from "./records/records-connection.js"
import { tailOutput, TEST_RESULT_SCHEMA_VERSION, writeTestResultFile } from "./core/functional-test-results.js"
import { readReleaseRecord } from "./core/release.js"
import { runTestCommand } from "./core/functional-test-runner.js"
import type {
  EvaluatedSrqNode,
  SystemManifest,
  TestCaseResult,
  TestResultFile,
} from "./core/types.js"
import { runOfflineCliCommand } from "./cli-offline.js"
import { runLandingRecordsCommand } from "./cli-landing-records.js"
import { runTests } from "./cli-test-command.js"
import { runConfigCommand } from "./cli-config.js"
import { LegacyConfigError } from "./core/config/read-config.js"
import { parsePortFlag, readFlag, readFlags, readPositionals } from "./cli-args.js"
import { printHelp, VERSION } from "./cli-help.js"
import {
  asksForUsage,
  levelUsage,
  resolveLevel,
  tokenize,
  unknownFlagOf,
  unknownWordRefusal,
} from "./cli-levels.js"
import { REQCOON_DELEGATED_LEVELS, REQCOON_LEVELS, REQCOON_VALUE_FLAGS } from "./cli-level-tree.js"
import { runMcpCommand } from "./cli-mcp.js"
import { runLifecycleCommand } from "./cli-lifecycle.js"
import { finalizeReqcoonCliTelemetry, runReqcoonFeedbackCommand, runReqcoonTelemetryCommand } from "./cli-telemetry.js"
import { runOntology } from "./cli-ontology.js"
import { runReportCommand } from "./cli-report.js"
import { runReqflectCommand } from "./cli-reqflect.js"
import { runProposeCommand } from "./cli-propose.js"
import { runSessionAuditCommand } from "./cli-session-audit.js"
import { runImpactCommand } from "./cli-impact.js"
import { runSearchCommand } from "./cli-search.js"
import { runShowCommand } from "./cli-show.js"
import { runWorkflowsCommand } from "./cli-workflows.js"
import { importReviews } from "./cli-import-reviews.js"
import { runLoggedCommand } from "./logging/command-run.js"
import { closeLogger } from "./logging/logger.js"
import { eventOf } from "./logging/events.js"
import { printResult, reportRefusal, writeOut } from "./logging/output.js"
import {
  bridgeAccessRefusal,
  bridgeWithoutProjectRefusal,
  cliFailure,
  cockpitWithoutOutRefusal,
  goneCommandRefusal,
  recordsRefusedRefusal,
  unknownCommandRefusal,
} from "./cli-refusals.js"
import { isRefusalOfRecords } from "./records/errors.js"
import {
  DEFAULT_REQCOON_UI_PORT,
  REQCOON_TOOL_KEY,
  REQCOON_UI_HEALTH_PATH,
  REQCOON_UI_LABEL,
} from "./ui/cockpit-links.js"
import { renderCockpitHtml } from "./ui/page.js"
import { startCockpitServer } from "./ui/server.js"
import { writeReportFile } from "./ui/report-file.js"

/**
 * The command line of reqcoon — the number is the exit code.
 *
 * The run is written into the archive of cmon-logging: the start of the command, its outcome
 * and the end of the run. The console stays what it was — the results on the standard output,
 * the refusals on the error output.
 */
export async function runCli(argv: string[]): Promise<number> {
  return await runLoggedCommand("reqcoon", argv, () => runCommand(argv))
}

/** The linked files that are not on disk — the proof that a requirement is not there. */
async function runCommand(argv: string[]): Promise<number> {
  if (argv[0] !== undefined && REQCOON_DELEGATED_LEVELS.includes(argv[0])) {
    const { runIdeAdapterCli } = await import("@cmoniq/cmoniq-ide-adapter")
    return runIdeAdapterCli(argv.slice(1))
  }
  // The level of the command line is resolved before anything runs: the tool answers the
  // usage of the level it was called at, and it refuses a word it does not know there.
  const tokens = tokenize(argv, REQCOON_VALUE_FLAGS)
  const { path, level, unknownCommand } = resolveLevel(REQCOON_LEVELS, tokens)
  if (unknownCommand !== undefined) {
    reportRefusal(
      unknownWordRefusal("reqcoon", path, level, unknownCommand, "command"),
      eventOf("reqcoon", "cli", "refused"),
    )
    return 2
  }
  if (asksForUsage(tokens)) {
    printResult(levelUsage("reqcoon", path, level))
    return 0
  }
  const unknownFlag = unknownFlagOf(level, tokens)
  if (unknownFlag !== undefined) {
    reportRefusal(
      unknownWordRefusal("reqcoon", path, level, unknownFlag, "flag"),
      eventOf("reqcoon", "cli", "refused"),
    )
    return 2
  }

  const [cmd, ...rest] = argv
  if (!cmd || cmd === "help") {
    printHelp()
    return 0
  }
  if (cmd === "version" || cmd === "--version" || cmd === "-v") {
    printResult(VERSION)
    return 0
  }

  if (cmd === "init" || cmd === "update" || cmd === "doctor" || cmd === "uninstall") {
    return await runLifecycleCommand(cmd, rest, writeOut)
  }

  if (cmd === "telemetry") {
    return runReqcoonTelemetryCommand(rest)
  }
  if (cmd === "feedback") {
    return await runReqcoonFeedbackCommand(rest)
  }

  const root = resolve(readFlag(rest, "--root") ?? process.cwd())

  // The pilot of reqflect: the command runs as it does without reqflect and names the
  // requirements that govern it on the error output. The feedback belongs to reqflect
  // itself and is handed over to it (SRQ-RFL-004, SRQ-RFL-007).
  if (cmd === "reqflect") {
    return await runReqflectCommand(rest, { root, runCommand: (args: string[]) => runCli(args) })
  }

  if (cmd === "ontology") return runOntology(rest, root, writeOut)

  if (cmd === "workflows") return await runWorkflowsCommand(rest, root, writeOut)

  if (cmd === "report") {
    return await runReportCommand(rest, root, writeOut)
  }

  if (cmd === "test") {
    return await runTests(root, readFlag(rest, "--project"))
  }

  if (cmd === "import-reviews") {
    return await importReviews(rest, root)
  }

  // The records of a landing: the snapshot of the landed commit and its audits.
  if (cmd === "landing-records") {
    return await runLandingRecordsCommand(rest, root)
  }

  if (cmd === "config") return await runConfigCommand(rest, root, writeOut)
  if (cmd === "propose") return await runProposeCommand(rest, root)
  if (cmd === "session-audit") return await runSessionAuditCommand(rest, root, writeOut)

  const offlineCode = await runOfflineCliCommand(cmd, rest, root, writeOut)
  if (offlineCode !== undefined) return offlineCode

  if (cmd === "cockpit") {
    const outPath = readFlag(rest, "--out")
    if (!outPath) {
      reportRefusal(cockpitWithoutOutRefusal(), eventOf("reqcoon", "cli", "refused"))
      return 2
    }
    const rattorney = await loadRattorneyOngoing(root)
    // The static Cockpit reads the records from the service as well: the file shows the
    // same records as the live Cockpit.
    const records = await readRecordsAs("cli", { workspaceRoot: root, shownVersions: shownSystemVersions(root) })
    const report = evaluateWorkspace(root, undefined, rattorney, records)
    const html = renderCockpitHtml(report, { liveMode: false })
    const absOut = resolve(outPath)
    mkdirSync(dirname(absOut), { recursive: true })
    writeFileSync(absOut, html, "utf8")
    printResult(`Wrote static Topology Cockpit (${report.systems.length} system(s)) to ${absOut}`)
    return 0
  }

  if (cmd === "attest" || cmd === "review") {
    reportRefusal(goneCommandRefusal(cmd), eventOf("reqcoon", "cli", "refused"))
    return 2
  }

  if (cmd === "search") {
    return await runSearchCommand(root, rest)
  }

  if (cmd === "impact") {
    return await runImpactCommand(root, rest)
  }

  if (cmd === "show") {
    return await runShowCommand(root, rest)
  }

  if (cmd === "bridge") {
    const [sub, ...subRest] = rest
    const bridgeRoot = resolve(readFlag(subRest, "--root") ?? root)
    const allowFlag = readFlag(subRest, "--allow")
    const envAllow = process.env.REQCOON_BRIDGE_ALLOW_PROJECTS?.trim()
    const allowProjects = allowFlag
      ? allowFlag
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : !envAllow
        ? resolveWorkspaceAllowlist(bridgeRoot)
        : undefined
    // The agents read the records only from the service: a service that cannot be
    // reached leaves them unavailable, never empty.
    const records = await readRecordsAs("agents", { workspaceRoot: bridgeRoot })
    const bridgeOpts = { workspaceRoot: bridgeRoot, records, ...(allowProjects ? { allowProjects } : {}) }

    if (!sub) {
      printResult(
        "Usage: reqcoon bridge <summary|gaps|drift> [--root <dir>] [--project <id>] [--filter <all|drifted|not-audited|outdated|review-outdated>] [--limit <n>] [--allow <csv>]",
      )
      return 0
    }

    try {
      if (sub === "summary") {
        const project = readFlag(subRest, "--project")
        const result = reqcoonProjectSummary(bridgeOpts, project)
        await writeOut(`${JSON.stringify(result, null, 2)}\n`)
        return 0
      }
      if (sub === "gaps") {
        const project = readFlag(subRest, "--project")
        if (!project) {
          reportRefusal(bridgeWithoutProjectRefusal(), eventOf("reqcoon", "cli", "refused"))
          return 2
        }
        const filter = readFlag(subRest, "--filter") as GapFilter | undefined
        const limitFlag = readFlag(subRest, "--limit")
        const limit = limitFlag !== undefined ? Number(limitFlag) : undefined
        const result = reqcoonListGaps(bridgeOpts, { project, filter, limit })
        await writeOut(`${JSON.stringify(result, null, 2)}\n`)
        return 0
      }
      const projectFlag = readFlag(subRest, "--project")
      const projects = projectFlag ? projectFlag.split(",").map((s) => s.trim()).filter(Boolean) : undefined
      const result = reqcoonCheckDrift(bridgeOpts, projects)
      await writeOut(`${JSON.stringify(result, null, 2)}\n`)
      return 0
    } catch (err) {
      if (err instanceof BridgeAccessError) {
        reportRefusal(bridgeAccessRefusal(err.code, err.message), eventOf("reqcoon", "cli", "refused"))
        return 2
      }
      throw err
    }
  }

  if (cmd === "mcp") return runMcpCommand(rest, root)

  if (cmd === "ui") {
    const portFlag = readFlag(rest, "--port")
    const parsedPort = parsePortFlag(portFlag, "reqcoon ui --port 4173")
    if (!parsedPort.ok) {
      reportRefusal(parsedPort.refusal, eventOf("reqcoon", "cli", "refused"))
      return 2
    }
    const { port } = parsedPort
    const host = readFlag(rest, "--host") ?? "127.0.0.1"
    const noOpen = rest.includes("--no-open")
    const reportFile = readFlag(rest, "--report-file")
    const intervalSeconds = Number(readFlag(rest, "--report-interval") ?? "300")
    const manifestPaths = readFlags(rest, "--manifest").map((path) => resolve(path))

    if (!noOpen && !reportFile && manifestPaths.length === 0) {
      const running = await findRunningToolUi({
        tool: REQCOON_TOOL_KEY,
        expectedService: "reqcoon",
        host,
        port,
        explicitPort: portFlag !== undefined,
        defaultPort: DEFAULT_REQCOON_UI_PORT,
        healthPath: REQCOON_UI_HEALTH_PATH,
      })
      if (running.running) {
        printResult(`Alignment Topology Cockpit already running at ${running.url}`)
        openBrowserUrl(running.url)
        return 0
      }
    }

    const server = await startCockpitServer({
      workspaceRoot: root,
      host,
      port,
      ...(manifestPaths.length > 0 ? { manifestPaths } : {}),
    })
    const registration = await registerRunningToolUi({
      tool: REQCOON_TOOL_KEY,
      url: server.url,
      label: REQCOON_UI_LABEL,
      healthPath: REQCOON_UI_HEALTH_PATH,
      expectedService: "reqcoon",
      package: "@cmoniq/cmoniq-reqcoon",
      ephemeral: server.port !== DEFAULT_REQCOON_UI_PORT,
    })
    printResult(`Alignment Topology Cockpit running at ${server.url}`)
    printResult(`Workspace: ${root}`)
    if (reportFile) {
      printResult(`Report file: ${reportFile} (every ${intervalSeconds}s)`)
      await writeReportFile(server.port, reportFile)
      const timer = setInterval(() => {
        void writeReportFile(server.port, reportFile)
      }, Math.max(1, intervalSeconds) * 1000)
      timer.unref()
    }
    printResult("Press Ctrl+C to exit.")
    if (!noOpen) openBrowserUrl(server.url)
    const onSig = () => {
      void server.close()
    }
    process.once("SIGINT", onSig)
    process.once("SIGTERM", onSig)
    try {
      await server.closed
    } finally {
      process.removeListener("SIGINT", onSig)
      process.removeListener("SIGTERM", onSig)
      registration.cleanup()
    }
    return 0
  }

  reportRefusal(
    unknownCommandRefusal(cmd, REQCOON_LEVELS.children.map((child) => child.name)),
    eventOf("reqcoon", "cli", "refused"),
  )
  return 2
}

function isDirectEntrypoint(): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href
  } catch {
    return false
  }
}

if (isDirectEntrypoint()) {
  const argv = process.argv.slice(2)
  runCli(argv)
    .then((code) => {
      finalizeReqcoonCliTelemetry(argv, code)
      closeLogger(code)
      process.exitCode = code
    })
    .catch((err) => {
      // A refusal is not a failure of the tool: the workspace carries a config the tool
      // does not read, and the message names the way out.
      if (err instanceof LegacyConfigError) {
        reportRefusal(err.message, eventOf("reqcoon", "cli", "refused"))
        closeLogger(2)
        process.exitCode = 2
        return
      }
      const cause = err instanceof Error ? err : new Error(String(err))
      if (isRefusalOfRecords(cause)) {
        reportRefusal(recordsRefusedRefusal(cause.message), eventOf("reqcoon", "cli", "refused"))
        closeLogger(2)
        process.exitCode = 2
        return
      }
      reportRefusal(cliFailure(cause.message), eventOf("reqcoon", "cli", "failed"), cause)
      closeLogger(1)
      process.exitCode = 1
    })
}
