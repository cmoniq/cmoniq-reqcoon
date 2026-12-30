#!/usr/bin/env node
import { realpathSync } from "node:fs"
import { createInterface } from "node:readline"
import { pathToFileURL } from "node:url"
import { VERSION } from "../cli-help.js"
import {
  asksForUsage,
  levelUsage,
  resolveLevel,
  tokenize,
  unknownFlagOf,
  unknownWordRefusal,
} from "../cli-levels.js"
import { ACCESS_HELP, ACCESS_LEVELS, ACCESS_VALUE_FLAGS } from "./access-level-tree.js"
import {
  isBuiltInRecordsClientId,
  isValidCustomScopedClientId,
  RECORDS_CLIENT_IDS,
} from "./access.js"
import type { RecordsAccess, RecordsClientId, RecordsPassword } from "./access.js"
import {
  hashRecordsPassword,
  loadRecordsAccessDirectory,
  makeRecordsToken,
  recordsAccessDirectory,
  writeRecordsAccessFile,
} from "./access-config.js"
import { runLoggedCommand } from "../logging/command-run.js"
import { closeLogger } from "../logging/logger.js"
import { printResult, reportRefusal } from "../logging/output.js"
import { eventOf } from "../logging/events.js"
import { accessWithoutClientRefusal, accessWriteRefusal, unknownClientRefusal } from "./records-refusals.js"

/**
 * The tool that writes the accesses of the clients.
 *
 * Every client gets a file of its own, with a token of its own, so that one access can
 * be replaced without the others. The token is written into the file and nowhere else:
 * it is not printed, not an argument and not in a log. The password of the developer is
 * asked for without an echo and only its hash is kept.
 */

/** How long the password of the developer is read without an echo. */
const PROMPT = "Password of the developer: "

/** Read one line from the terminal without an echo — the password must not be seen. */
async function readHidden(prompt: string): Promise<string> {
  const input = process.stdin
  const output = process.stdout
  if (!input.isTTY) {
    // Without a terminal there is nothing to hide from: the line is read as it is.
    const rl = createInterface({ input, output })
    const answer = await new Promise<string>((resolve) => rl.question(prompt, resolve))
    rl.close()
    return answer
  }
  output.write(prompt)
  const wasRaw = Boolean(input.isRaw)
  input.setRawMode(true)
  input.resume()
  return new Promise<string>((resolve) => {
    let value = ""
    const finish = (): void => {
      input.off("data", onData)
      input.setRawMode(wasRaw)
      input.pause()
      output.write("\n")
      resolve(value)
    }
    const onData = (chunk: Buffer): void => {
      for (const character of chunk.toString("utf8")) {
        if (character === "\n" || character === "\r") {
          finish()
          return
        }
        if (character === "\u0003") {
          finish()
          process.exit(130)
        }
        if (character === "\u007f") continue
        value += character
      }
    }
    input.on("data", onData)
  })
}

/** Read a flag of the command line. */
function readFlag(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf(name)
  if (index === -1) return undefined
  const value = args[index + 1]
  return value !== undefined && !value.startsWith("--") ? value : undefined
}

/** Write the access of a client into its file. */
async function addAccess(args: readonly string[]): Promise<number> {
  const clientId = readFlag(args, "--client")
  if (clientId === undefined) {
    reportRefusal(accessWithoutClientRefusal(), eventOf("reqcoon-records-access", "cli", "refused"))
    return 2
  }
  const directory = readFlag(args, "--directory") ?? recordsAccessDirectory()
  const projects = readFlag(args, "--projects")
    ?.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  const isCustomScoped =
    !isBuiltInRecordsClientId(clientId) &&
    isValidCustomScopedClientId(clientId) &&
    projects !== undefined &&
    projects.length > 0
  if (!isBuiltInRecordsClientId(clientId) && !isCustomScoped) {
    reportRefusal(unknownClientRefusal(clientId, RECORDS_CLIENT_IDS), eventOf("reqcoon-records-access", "cli", "refused"))
    return 2
  }

  const passwordHash = clientId === "developer" ? await readDeveloperPassword() : undefined
  const access: RecordsAccess = {
    clientId: clientId as RecordsClientId,
    token: makeRecordsToken(),
    ...(projects !== undefined && projects.length > 0 ? { projects } : {}),
    ...(passwordHash !== undefined ? { passwordHash } : {}),
  }
  const path = writeRecordsAccessFile(directory, access)
  printResult(`The access of ${access.clientId} is written to ${path}`)
  printResult("The token is in that file and nowhere else.")
  return 0
}

/** Ask for the password of the developer twice, without an echo, and hash it. */
async function readDeveloperPassword(): Promise<RecordsPassword> {
  const typed = await readHidden(PROMPT)
  const again = await readHidden("Password again: ")
  if (typed !== again) throw new Error("the two passwords are not the same")
  if (typed.length < 8) throw new Error("the password is shorter than 8 characters")
  return hashRecordsPassword(typed)
}

/** Show the clients that have an access — never their tokens. */
function listAccesses(args: readonly string[]): number {
  const directory = readFlag(args, "--directory") ?? recordsAccessDirectory()
  const accesses = loadRecordsAccessDirectory(directory)
  for (const clientId of accesses.clientIds()) {
    const access = accesses.access(clientId)
    const projects = access?.projects?.length ? ` (projects: ${access.projects.join(", ")})` : ""
    printResult(`${clientId}${projects}`)
  }
  return 0
}

/** Run the tool. */
export async function runRecordsAccessCli(args: readonly string[]): Promise<number> {
  return await runLoggedCommand("reqcoon-records-access", args, () => runAccessCommand(args))
}

/** Carry out a command of the tool. */
async function runAccessCommand(args: readonly string[]): Promise<number> {
  const tokens = tokenize(args, ACCESS_VALUE_FLAGS)
  const { path, level, unknownCommand } = resolveLevel(ACCESS_LEVELS, tokens)
  if (unknownCommand !== undefined) {
    reportRefusal(
      unknownWordRefusal("reqcoon-records-access", path, level, unknownCommand, "command"),
      eventOf("reqcoon-records-access", "cli", "refused"),
    )
    return 2
  }
  if (asksForUsage(tokens)) {
    printResult(levelUsage("reqcoon-records-access", path, level))
    return 0
  }
  if (path.length === 0 && tokens.some((t) => t.kind === "flag" && (t.text === "--version" || t.text === "-V"))) {
    printResult(VERSION)
    return 0
  }
  const unknownFlag = unknownFlagOf(level, tokens)
  if (unknownFlag !== undefined) {
    reportRefusal(
      unknownWordRefusal("reqcoon-records-access", path, level, unknownFlag, "flag"),
      eventOf("reqcoon-records-access", "cli", "refused"),
    )
    return 2
  }

  const command = args[0]
  const rest = args.slice(1)
  if (command === undefined || command === "help") {
    printResult(ACCESS_HELP)
    return command === undefined ? 2 : 0
  }
  if (command === "add") {
    try {
      return await addAccess(rest)
    } catch (error) {
      reportRefusal(
        accessWriteRefusal(error instanceof Error ? error.message : String(error)),
        eventOf("reqcoon-records-access", "cli", "refused"),
      )
      return 2
    }
  }
  if (command === "list") return listAccesses(rest)
  // Every command of the level is answered above: the level model refuses a command it
  // does not know before the dispatch.
  return 0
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
  void runRecordsAccessCli(process.argv.slice(2)).then((code) => {
    closeLogger(code)
    process.exitCode = code
  })
}
