import { invalidToolArgumentsRefusal, valueAsReceived } from "./bridge-refusals.js"
import {
  FILE_KINDS,
  FILE_KINDS_WITH_ALL,
  GAP_FILTERS,
  isOneOf,
  type FileKind,
  type ShowFileKind,
} from "./bridge-arguments.js"
import {
  CHECK_DRIFT_TOOL,
  LIST_GAPS_TOOL,
  PROJECT_SUMMARY_TOOL,
  SEARCH_TOOL,
  SHOW_TOOL,
  type McpTool,
} from "./mcp-tools.js"
import type { GapFilter } from "./readonly-bridge.js"

/**
 * The arguments of a tool call, read against the schema of the tool.
 *
 * The schema of the tool is the one source of what a tool takes: the names of the
 * arguments, the ones that are required and the values an argument may hold are read
 * from there. An argument that the tool does not know, a required argument that is
 * missing and a value that is not of the type the schema names are refused — never
 * dropped, never replaced by a value that the caller did not ask for.
 */

/** The arguments of a tool call, as the caller sent them. */
export type ToolArguments = Readonly<Record<string, unknown>>

/**
 * The refusal of the arguments of a tool call that do not fit the tool.
 *
 * The refusal is an error of its own: the bridge did not understand the call, so it
 * answers the call with the error of the protocol and not with the answer of the tool.
 */
export class ToolArgumentsRefusal extends Error {
  constructor(readonly refusal: string) {
    super(refusal)
    this.name = "ToolArgumentsRefusal"
  }
}

/**
 * The refusal of the arguments of a tool call, with the cause that named it.
 */
function refuse(tool: McpTool, detail: string): never {
  throw new ToolArgumentsRefusal(
    invalidToolArgumentsRefusal(tool.name, detail, Object.keys(tool.inputSchema.properties)),
  )
}

/**
 * The arguments that the tool takes — the schema of the tool is the one source of their
 * names, so an argument that the schema does not name is refused.
 */
function checkKnownArguments(tool: McpTool, args: ToolArguments): void {
  for (const name of Object.keys(args)) {
    if (name in tool.inputSchema.properties) continue
    refuse(tool, `unknown argument: "${name}"`)
  }
  for (const name of tool.inputSchema.required ?? []) {
    if (args[name] !== undefined) continue
    refuse(tool, `the required argument "${name}" is missing`)
  }
}

/**
 * The value of an argument that must be a string.
 */
function requiredStringArgument(tool: McpTool, args: ToolArguments, name: string): string {
  const value = args[name]
  if (typeof value !== "string") {
    refuse(tool, `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes a string`)
  }
  return value
}

/**
 * The value of an argument that must be a string, when the caller gave one.
 */
function optionalStringArgument(tool: McpTool, args: ToolArguments, name: string): string | undefined {
  const value = args[name]
  if (value === undefined) return undefined
  if (typeof value !== "string") {
    refuse(tool, `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes a string`)
  }
  return value
}

/**
 * The value of an argument that must be one of the values that the schema names.
 */
function optionalEnumArgument<T extends string>(
  tool: McpTool,
  args: ToolArguments,
  name: string,
  values: readonly T[],
): T | undefined {
  const value = args[name]
  if (value === undefined) return undefined
  if (!isOneOf(value, values)) {
    refuse(
      tool,
      `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes one of: ${values.join(", ")}`,
    )
  }
  return value
}

/**
 * The value of an argument that must be a whole number within the range of the schema.
 */
function optionalIntegerArgument(tool: McpTool, args: ToolArguments, name: string): number | undefined {
  const value = args[name]
  if (value === undefined) return undefined
  if (typeof value !== "number" || !Number.isInteger(value)) {
    refuse(
      tool,
      `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes a whole number`,
    )
  }
  const schema = tool.inputSchema.properties[name]
  const minimum = schema?.minimum
  const maximum = schema?.maximum
  if (minimum !== undefined && value < minimum) {
    refuse(
      tool,
      `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes at least ${minimum}`,
    )
  }
  if (maximum !== undefined && value > maximum) {
    refuse(
      tool,
      `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes at most ${maximum}`,
    )
  }
  return value
}

/**
 * The value of an argument that must be an array of strings, when the caller gave one.
 */
function optionalStringArrayArgument(
  tool: McpTool,
  args: ToolArguments,
  name: string,
): string[] | undefined {
  const value = args[name]
  if (value === undefined) return undefined
  return stringArrayArgument(tool, value, name)
}

/**
 * The value of an argument that must be an array of strings.
 */
function requiredStringArrayArgument(tool: McpTool, args: ToolArguments, name: string): string[] {
  const value = args[name]
  if (value === undefined) {
    refuse(tool, `the required argument "${name}" is missing`)
  }
  return stringArrayArgument(tool, value, name)
}

/**
 * The entries of an argument that must be an array of strings.
 */
function stringArrayArgument(tool: McpTool, value: unknown, name: string): string[] {
  if (!Array.isArray(value)) {
    refuse(
      tool,
      `the argument "${name}" was given as ${valueAsReceived(value)}: the argument takes an array of strings`,
    )
  }
  const entries: string[] = []
  for (const entry of value) {
    if (typeof entry !== "string") {
      refuse(
        tool,
        `the argument "${name}" holds ${valueAsReceived(entry)}: the argument takes an array of strings`,
      )
    }
    entries.push(entry)
  }
  const minItems = tool.inputSchema.properties[name]?.minItems
  if (minItems !== undefined && entries.length < minItems) {
    refuse(tool, `the argument "${name}" holds ${entries.length} entries: the argument takes at least ${minItems}`)
  }
  return entries
}

/**
 * The arguments of the summary tool: the project to summarize, or every allowed project.
 */
export function projectSummaryArguments(args: ToolArguments): { readonly project?: string } {
  checkKnownArguments(PROJECT_SUMMARY_TOOL, args)
  const project = optionalStringArgument(PROJECT_SUMMARY_TOOL, args, "project")
  return { project }
}

/**
 * The arguments of the gap list: the project, the filter and the limit.
 */
export function listGapsArguments(args: ToolArguments): {
  readonly project: string
  readonly filter?: GapFilter
  readonly limit?: number
} {
  checkKnownArguments(LIST_GAPS_TOOL, args)
  const project = requiredStringArgument(LIST_GAPS_TOOL, args, "project")
  const filter = optionalEnumArgument(LIST_GAPS_TOOL, args, "filter", GAP_FILTERS)
  const limit = optionalIntegerArgument(LIST_GAPS_TOOL, args, "limit")
  return { project, filter, limit }
}

/**
 * The arguments of the drift digest: the projects to check, or every allowed project.
 */
export function checkDriftArguments(args: ToolArguments): readonly string[] | undefined {
  checkKnownArguments(CHECK_DRIFT_TOOL, args)
  return optionalStringArrayArgument(CHECK_DRIFT_TOOL, args, "projects")
}

/**
 * The arguments of the search: the project, the keyword, the path, the kind and the limit.
 */
export function searchArguments(args: ToolArguments): {
  readonly project?: string
  readonly query?: string
  readonly path?: string
  readonly kind?: FileKind
  readonly limit?: number
} {
  checkKnownArguments(SEARCH_TOOL, args)
  const project = optionalStringArgument(SEARCH_TOOL, args, "project")
  const query = optionalStringArgument(SEARCH_TOOL, args, "query")
  const path = optionalStringArgument(SEARCH_TOOL, args, "path")
  const kind = optionalEnumArgument(SEARCH_TOOL, args, "kind", FILE_KINDS)
  const limit = optionalIntegerArgument(SEARCH_TOOL, args, "limit")
  return { project, query, path, kind, limit }
}

/**
 * The arguments of the detail view: the ids, the project and the files to show.
 */
export function showArguments(args: ToolArguments): {
  readonly ids: readonly string[]
  readonly project?: string
  readonly files?: ShowFileKind
} {
  checkKnownArguments(SHOW_TOOL, args)
  const ids = requiredStringArrayArgument(SHOW_TOOL, args, "ids")
  const project = optionalStringArgument(SHOW_TOOL, args, "project")
  const files = optionalEnumArgument(SHOW_TOOL, args, "files", FILE_KINDS_WITH_ALL)
  return { ids, project, files }
}
