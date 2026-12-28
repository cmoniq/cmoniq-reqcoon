#!/usr/bin/env node
import { realpathSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { discoverWorkspaceManifests, loadSystemManifest } from "../core/manifest.js"
import { VERSION } from "../cli-help.js"
import {
  asksForUsage,
  levelUsage,
  resolveLevel,
  tokenize,
  unknownFlagOf,
  unknownWordRefusal,
} from "../cli-levels.js"
import { RECORDS_HELP, RECORDS_LEVELS, RECORDS_VALUE_FLAGS } from "./records-level-tree.js"
import type { SystemManifest } from "../core/types.js"
import { writeRecordsRecord } from "./records-connection.js"
import { runServeCommand } from "./serve-command.js"
import { RecordsServeError } from "./serve.js"
import { isRefusalOfRecords } from "./errors.js"
import { runSwitchCommand } from "./switch-cli.js"
import { runVersionCommand } from "./version-cli.js"
import { runPromptCommand } from "./prompt-cli.js"
import { CommandError, list, readArguments, text } from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import { buildSystemVersionSnapshot } from "./snapshot.js"
import type { RecordsRepositoryRef } from "./snapshot.js"
import { runTestReportCommand } from "./records-test-report-cli.js"
import { commandReleaseNotes, commandShow, deliveryLine } from "./records-version-commands.js"
import { resolveRepositoryRoot } from "./git.js"
import { runLoggedCommand } from "../logging/command-run.js"
import { printResult, reportRefusal } from "../logging/output.js"
import { eventOf } from "../logging/events.js"
import {
  recordsCliFailure,
  recordsCommandRefusal,
  repositoryRefusal,
  snapshotUsageRefusal,
  unknownSystemRefusal,
} from "./records-refusals.js"
import { closeLogger } from "../logging/logger.js"

/**
 * The command line of the records of Reqcoon.
 *
 * The tool makes the records of a version — the snapshot, the test report, the release
 * notes — and shows what a version has and what it does not have. It reaches the
 * records only through the service; it never gets the login of the database, and it
 * never prints an access.
 */

/** The manifest of a system in a workspace. */
function findManifest(workspaceRoot: string, system: string): SystemManifest {
  const manifests = discoverWorkspaceManifests(workspaceRoot)
  const systems: string[] = []
  for (const path of manifests) {
    const manifest = loadSystemManifest(path)
    if (manifest.id === system) return manifest
    systems.push(manifest.id)
  }
  throw new CommandError(unknownSystemRefusal(system, systems))
}

/** The repositories of a version — the one of the project, and the ones that are named. */
function repositoriesOf(
  manifest: SystemManifest,
  args: Arguments,
): {
  readonly repositories: readonly RecordsRepositoryRef[]
  readonly manifestPath: string
  readonly manifestRepository?: RecordsRepositoryRef
  readonly projectRootInRepo?: string
} {
  const repoRoot = realpathSync(resolveRepositoryRoot(manifest.rootDir))
  const realRootDir = realpathSync(manifest.rootDir)
  const realManifestPath = realpathSync(manifest.manifestPath)
  const manifestRepoRoot = realpathSync(resolveRepositoryRoot(dirname(realManifestPath)))
  const crossRepo = manifestRepoRoot !== repoRoot
  const manifestPath = relative(crossRepo ? manifestRepoRoot : repoRoot, realManifestPath).replace(/\\/g, "/")
  const projectRootInRepo = crossRepo
    ? relative(repoRoot, realRootDir).replace(/\\/g, "/") || "."
    : undefined
  const named = list(args, "repository")
  const repositories: RecordsRepositoryRef[] = [
    { name: "the project", path: repoRoot, commit: text(args, "commit") },
  ]
  for (const entry of named) {
    const [name, path] = entry.split("=", 2)
    if (!name || !path) throw new CommandError(repositoryRefusal(entry))
    repositories.push({ name, path: resolve(path), commit: text(args, "commit") })
  }
  return {
    repositories,
    manifestPath,
    ...(crossRepo ? { manifestRepository: { name: "workspace", path: manifestRepoRoot }, projectRootInRepo } : {}),
  }
}

/** Make the snapshot of a version and send it to the service or local workspace store. */
async function commandSnapshot(args: Arguments): Promise<void> {
  const system = text(args, "system")
  const workspace = text(args, "workspace")
  if (!system || !workspace) {
    throw new CommandError(snapshotUsageRefusal())
  }
  const workspaceRoot = resolve(workspace)
  const manifest = findManifest(workspaceRoot, system)
  const { repositories, manifestPath, manifestRepository, projectRootInRepo } = repositoriesOf(manifest, args)
  const record = buildSystemVersionSnapshot({
    system,
    repositories,
    manifestPath,
    ...(manifestRepository ? { manifestRepository, projectRootInRepo } : {}),
  })
  const nodes = record.snapshot?.nodes ?? []
  printResult(`the version ${record.id} of ${system} has ${nodes.length} nodes`)
  if (args["dry-run"] === true) {
    printResult(JSON.stringify(record, null, 2))
    return
  }
  const endpoint = text(args, "url")
  const written = await writeRecordsRecord("recorder", record, { workspaceRoot, endpoint })
  printResult(deliveryLine(written.outcome, "the version is stored", "the version was already stored"))
}

/** Run or record the tests of a system and send the report to the records store. */
async function commandTest(args: Arguments): Promise<void> {
  await runTestReportCommand(args, { findManifest, repositoriesOf })
}

/**
 * Serve the service of the records.
 *
 * The command holds the login of the database and gives nothing of it away: the clients
 * reach the service with their own access.
 */
async function commandServe(args: Arguments): Promise<void> {
  const host = text(args, "host")
  const port = text(args, "port")
  const endpoint = text(args, "endpoint")
  const accessDirectory = text(args, "access-dir")
  await runServeCommand({
    ...(host ? { host } : {}),
    ...(port ? { port: Number(port) } : {}),
    ...(endpoint ? { endpoint } : {}),
    ...(accessDirectory ? { accessDirectory } : {}),
  })
}

/** Carry out a command; the number is the exit code of the command line. */
async function main(argv: readonly string[]): Promise<number> {
  const tokens = tokenize(argv, RECORDS_VALUE_FLAGS)
  const { path, level, unknownCommand } = resolveLevel(RECORDS_LEVELS, tokens)
  if (unknownCommand !== undefined) {
    reportRefusal(
      unknownWordRefusal("reqcoon-records", path, level, unknownCommand, "command"),
      eventOf("reqcoon-records", "cli", "refused"),
    )
    return 2
  }
  if (asksForUsage(tokens)) {
    printResult(levelUsage("reqcoon-records", path, level))
    return 0
  }
  if (path.length === 0 && tokens.some((t) => t.kind === "flag" && (t.text === "--version" || t.text === "-V"))) {
    printResult(VERSION)
    return 0
  }
  const unknownFlag = unknownFlagOf(level, tokens)
  if (unknownFlag !== undefined) {
    reportRefusal(
      unknownWordRefusal("reqcoon-records", path, level, unknownFlag, "flag"),
      eventOf("reqcoon-records", "cli", "refused"),
    )
    return 2
  }

  const command = argv[0]
  const args = readArguments(argv.slice(1))
  switch (command) {
    case "snapshot":
      await commandSnapshot(args)
      return 0
    case "test":
      await commandTest(args)
      return 0
    case "release-notes":
      await commandReleaseNotes(args)
      return 0
    case "show":
      await commandShow(args)
      return 0
    case "serve":
      await commandServe(args)
      return 0
    case "switch": {
      const action = argv[1]
      const switchArgs = readArguments(argv.slice(2))
      await runSwitchCommand(action, switchArgs)
      return 0
    }
    case "version": {
      const action = argv[1]
      const versionArgs = readArguments(argv.slice(2))
      await runVersionCommand(action, versionArgs)
      return 0
    }
    case "prompt": {
      const action = argv[1]
      const rest = argv.slice(2)
      const positionalId = rest[0] && !rest[0].startsWith("--") ? rest[0] : undefined
      const promptArgs = readArguments(rest)
      await runPromptCommand(action, promptArgs, undefined, positionalId)
      return 0
    }
    case "help":
    case undefined:
      printResult(RECORDS_HELP)
      return 0
  }
  // The level of the command line refuses a word it does not know before the dispatch.
  return 2
}

export async function runRecordsCli(args: readonly string[]): Promise<number> {
  return await runLoggedCommand("reqcoon-records", args, () => main(args))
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
  runRecordsCli(argv)
    .then((code) => {
      closeLogger(code)
      process.exitCode = code
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      // A refusal of a command is not a failure of the tool: the message of the refusal
      // names the way out, and the run ends with the code of a refusal.
      if (error instanceof CommandError) {
        reportRefusal(message, eventOf("reqcoon-records", "cli", "refused"))
        closeLogger(2)
        process.exitCode = 2
        return
      }
      if (isRefusalOfRecords(error) || error instanceof RecordsServeError) {
        reportRefusal(recordsCommandRefusal(message), eventOf("reqcoon-records", "cli", "refused"))
        closeLogger(2)
        process.exitCode = 2
        return
      }
      const cause = error instanceof Error ? error : new Error(message)
      reportRefusal(recordsCliFailure(message), eventOf("reqcoon-records", "cli", "failed"), cause)
      closeLogger(1)
      process.exitCode = 1
    })
}
