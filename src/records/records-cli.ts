#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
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
import { RecordsClient, type RecordsPutOutcome } from "./client.js"
import { writeRecordsRecord } from "./records-connection.js"
import { runServeCommand } from "./serve-command.js"
import { RecordsServeError } from "./serve.js"
import { isRefusalOfRecords } from "./errors.js"
import { runSwitchCommand } from "./switch-cli.js"
import { runVersionCommand } from "./version-cli.js"
import { runPromptCommand } from "./prompt-cli.js"
import {
  clientSettings,
  CommandError,
  list,
  readArguments,
  text,
} from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import type { RecordsClientId } from "./access.js"
import { buildSystemVersionSnapshot, RecordsSnapshotError } from "./snapshot.js"
import type { RecordsRepositoryRef } from "./snapshot.js"
import { buildTestReport, runTestsForVersion } from "./version-test-report.js"
import { buildVersionView, renderVersionView } from "./version-view.js"
import { resolveCommitSha, resolveRepositoryRoot } from "./git.js"
import { RECORDS_SCHEMA_VERSION, recordsContentId, recordsIdentityContent } from "./model.js"
import type { RecordsRecord, RecordsSystemVersionRecord } from "./model.js"
import { runLoggedCommand } from "../logging/command-run.js"
import { printResult, reportRefusal } from "../logging/output.js"
import { eventOf } from "../logging/events.js"
import {
  noTestsRefusal,
  recordsCliFailure,
  recordsCommandRefusal,
  releaseNotesUsageRefusal,
  repositoryRefusal,
  snapshotUsageRefusal,
  testReportUsageRefusal,
  unknownSystemRefusal,
  unknownVersionRefusal,
  versionViewUsageRefusal,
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

/** The client of the service, with the access of a client out of the access directory. */
function makeClient(args: Arguments, clientId: RecordsClientId): RecordsClient {
  const settings = clientSettings(args, clientId)
  return new RecordsClient({ endpoint: settings.endpoint, access: settings.access })
}

/**
 * What a delivery to the service answered.
 *
 * A record that waits in the local outbox is not stored yet: the line says so, so that
 * nobody believes a record is in the service while it is only queued.
 */
function deliveryLine(outcome: RecordsPutOutcome, stored: string, already: string): string {
  if (outcome === "queued") {
    return "the record waits in the local outbox until the service of the records is back"
  }
  return outcome === "stored" ? stored : already
}

/** The system version of a system at the head of its repository. */
function versionIdOf(system: string, repositories: readonly RecordsRepositoryRef[]): string {
  const commits = repositories.map((repository) => ({
    repository: repository.name,
    commit: resolveCommitSha(repository.path, repository.commit ?? "HEAD"),
  }))
  return recordsContentId("system-version", { system, commits })
}

/** The record of a version, as it is stored. */
async function readVersion(
  client: RecordsClient,
  versionId: string,
): Promise<RecordsSystemVersionRecord | undefined> {
  try {
    const stored = await client.getRecord(versionId)
    return stored as RecordsSystemVersionRecord
  } catch {
    return undefined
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

/** Run the tests of a system and send the report to the service. */
async function commandTest(args: Arguments): Promise<void> {
  const system = text(args, "system")
  const workspace = text(args, "workspace")
  if (!system || !workspace) {
    throw new CommandError(testReportUsageRefusal())
  }
  const manifest = findManifest(resolve(workspace), system)
  const { repositories } = repositoriesOf(manifest, args)
  const versionId = versionIdOf(system, repositories)
  const tests = manifest.tests
  if (!tests) {
    throw new CommandError(noTestsRefusal(system))
  }
  const report = await runTestsForVersion({
    systemVersionId: versionId,
    kindOfTest: tests.class === "deployment_test" ? "deployment" : "unit",
    command: tests.command,
    cwd: tests.cwd,
    timeoutSeconds: tests.timeoutSeconds,
    cases: tests.cases.map((testCase) => ({ srq: testCase.srq, command: testCase.command })),
  })
  const failed = report.results.filter((result) => result.status !== "passed").length
  printResult(`the run of ${system} has ${report.results.length} results, ${failed} not passed`)
  if (args["dry-run"] === true) {
    printResult(JSON.stringify(report, null, 2))
    return
  }
  const client = makeClient(args, "recorder")
  const stored = await readVersion(client, versionId)
  if (!stored) {
    throw new CommandError(unknownVersionRefusal(versionId, "test report"))
  }
  const written = await client.putRecord(report)
  printResult(deliveryLine(written.outcome, "the test report is stored", "the report was already stored"))
}

/** Add the name of a version and send its release notes. */
async function commandReleaseNotes(args: Arguments): Promise<void> {
  const versionId = text(args, "system-version")
  const file = text(args, "file")
  if (!versionId || !file) {
    throw new CommandError(releaseNotesUsageRefusal())
  }
  const body = readFileSync(resolve(file), "utf8")
  const client = makeClient(args, "developer")
  const stored = await readVersion(client, versionId)
  if (!stored) {
    throw new CommandError(unknownVersionRefusal(versionId, "release notes"))
  }
  const name = text(args, "name")
  if (name) {
    const named: RecordsSystemVersionRecord = { ...stored, name }
    const id = recordsContentId("system-version", recordsIdentityContent(named))
    await client.putRecord({ ...named, id })
    printResult(`the version ${versionId} has the name ${name}`)
  }
  const record = {
    kind: "release-notes" as const,
    schemaVersion: RECORDS_SCHEMA_VERSION,
    systemVersionId: versionId,
    text: body,
    author: text(args, "author") ?? "simon",
    writtenAt: new Date().toISOString(),
  }
  const id = recordsContentId("release-notes", recordsIdentityContent(record))
  const written = await client.putRecord({ ...record, id } as RecordsRecord)
  printResult(deliveryLine(written.outcome, "the release notes are stored", "the notes were already stored"))
}

/** Show a version with everything it has and everything it does not have. */
async function commandShow(args: Arguments): Promise<void> {
  const versionId = list(args, "id")[0] ?? text(args, "system-version")
  if (!versionId) {
    throw new CommandError(versionViewUsageRefusal())
  }
  const client = makeClient(args, "cli")
  const version = (await readVersion(client, versionId)) as RecordsSystemVersionRecord | undefined
  if (!version) {
    throw new CommandError(unknownVersionRefusal(versionId, "release notes"))
  }
  const page = await client.listRecords({ systemVersionId: versionId, limit: 200 })
  const view = buildVersionView({ systemVersion: version, records: page.records })
  if (args.json === true) {
    printResult(JSON.stringify(view, null, 2))
    return
  }
  printResult(renderVersionView(view))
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

const argv = process.argv.slice(2)
runLoggedCommand("reqcoon-records", argv, () => main(argv))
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
