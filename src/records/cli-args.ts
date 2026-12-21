/**
 * The arguments of the commands of the tool.
 *
 * The commands of the records share the way they read their arguments and the way they
 * name the service and the access of a client. They live here, so that the commands of
 * the switch can use them without the entry point of the tool.
 */

import { loadRecordsAccessDirectory, recordsAccessDirectory } from "./access-config.js"
import { clientWithoutAccessRefusal, serviceNotNamedRefusal } from "./records-refusals.js"
import type { RecordsClientId } from "./access.js"

/** The arguments of a command, as they were given. */
export type Arguments = Record<string, string | boolean | string[]>

/** Read the arguments of a command. */
export function readArguments(argv: readonly string[]): Arguments {
  const args: Arguments = {}
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!
    if (!arg.startsWith("--")) continue
    const name = arg.slice(2)
    const next = argv[index + 1]
    if (next === undefined || next.startsWith("--")) {
      args[name] = true
      continue
    }
    index += 1
    const current = args[name]
    if (Array.isArray(current)) {
      current.push(next)
    } else if (typeof current === "string") {
      args[name] = [current, next]
    } else {
      args[name] = next
    }
  }
  return args
}

/** The value of an argument as a string. */
export function text(args: Arguments, name: string): string | undefined {
  const value = args[name]
  return typeof value === "string" ? value : undefined
}

/** The values of an argument as a list. */
export function list(args: Arguments, name: string): string[] {
  const value = args[name]
  if (Array.isArray(value)) return value
  return typeof value === "string" ? [value] : []
}

/** The error of a command that could not be carried out. */
export class CommandError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CommandError"
  }
}

/**
 * Where the service listens and which access this client uses.
 *
 * The settings are read once, so that a command that needs both — the comparison of the
 * switch — does not read the access directory twice.
 */
export function clientSettings(args: Arguments, clientId: RecordsClientId): {
  readonly endpoint: string
  readonly access: string
} {
  const url = text(args, "url") ?? process.env.REQCOON_RECORDS_URL
  if (!url) {
    throw new CommandError(serviceNotNamedRefusal())
  }
  const registry = loadRecordsAccessDirectory(recordsAccessDirectory())
  const access = registry.access(clientId)
  if (!access) {
    throw new CommandError(clientWithoutAccessRefusal(clientId, recordsAccessDirectory()))
  }
  return { endpoint: url, access: access.token }
}

