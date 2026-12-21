/**
 * The refusals of the read-only bridge of reqcoon.
 *
 * Every message carries the structure of a refusal: the verdict on the first line, the cause
 * with the values that were given, the nearest match where there is one, and the way out as
 * a command that works as it is written.
 */

/** The command that starts the read-only bridge. */
const MCP_COMMAND = "reqcoon mcp --readonly"

/** The usage of the bridge: the flags that the command takes. */
const MCP_USAGE = `${MCP_COMMAND} --help`

/** The archive of the runs of reqcoon: the story of a run that broke. */
const ARCHIVE_DIR = "~/.local/state/cmon-logging/reqcoon"

/**
 * The projects of the allowlist of the bridge, as a reader can scan them.
 *
 * An allowlist without a project says so: the reader must see that the list holds no
 * project and not read the end of the line as the end of the list.
 */
function allowlistOf(allowed: readonly string[]): string {
  return allowed.length > 0 ? allowed.join(", ") : "(empty)"
}

/**
 * The flag of the allowlist, with the projects that the list names.
 *
 * A list that names no project carries no flag: the bridge then serves the projects of
 * the default allowlist.
 */
function allowFlag(allowed: readonly string[]): string {
  return allowed.length > 0 ? ` --allow ${allowed.join(",")}` : ""
}

/** The refusal of the bridge that does not serve the project that was asked for. */
export function projectNotAllowedRefusal(projectId: string, allowed: readonly string[]): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not serve the project.",
    `  the project "${projectId}" is not in the personal-project allowlist: ${allowlistOf(allowed)}`,
    `  to serve "${projectId}" the allowlist of the caller must name it: the change of that list is the decision of the human who starts the bridge.`,
    `  Run: ${MCP_COMMAND}${allowFlag(allowed)}`,
  ].join("\n")
}

/** The refusal of the bridge that was asked for a project without a name. */
export function emptyProjectRefusal(projectId: string, allowed: readonly string[]): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not serve the project.",
    `  the project id was given as "${projectId}": a project is named by its id.`,
    `  the projects the bridge may serve: ${allowlistOf(allowed)}`,
    `  Run: ${MCP_COMMAND}${allowFlag(allowed)}`,
  ].join("\n")
}

/** The refusal of the bridge that was asked for a filter it does not know. */
export function unknownFilterRefusal(filter: string, filters: readonly string[]): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not list the gaps.",
    `  unknown filter: "${filter}"`,
    `  the filters of the bridge: ${filters.join(", ")}`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/**
 * The refusal of the bridge that was asked for a limit it cannot honour.
 *
 * The limit is named as it was received and the range that the bridge accepts is named
 * with it: a caller that believes it read everything must never read a silently
 * shortened page.
 */
export function invalidLimitRefusal(limit: number, min: number, max: number): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not answer with that limit.",
    `  the limit was given as ${limit}: a limit is a whole number from ${min} to ${max}.`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/**
 * The refusal of the bridge that was asked for a kind of file it does not know.
 *
 * The kinds that the bridge knows are named with the refusal: a filter that matches
 * nothing would answer with an empty list, and the caller would read it as "this
 * requirement claims no file".
 */
export function unknownFileKindRefusal(kind: string, kinds: readonly string[]): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not answer with that kind of file.",
    `  unknown kind of file: "${kind}"`,
    `  the kinds of a file the bridge knows: ${kinds.join(", ")}`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/** The refusal of the bridge that was asked for no requirement at all. */
export function noIdsRefusal(): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not show a requirement.",
    "  the array ids was given as []: a requirement is named by its id, and the call names the ids of the requirements.",
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/** The refusal of the bridge that does not know the method of the call. */
export function unknownMethodRefusal(method: string): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not answer the call.",
    `  unknown method: "${method}"`,
    "  the methods of the bridge: initialize, ping, tools/list, tools/call",
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/** The refusal of the bridge that was asked for a tool it does not have. */
export function unknownToolRefusal(tool: string, tools: readonly string[]): string {
  return [
    `REFUSED: the read-only bridge of reqcoon did not answer the tool "${tool}".`,
    `  unknown tool: "${tool}"`,
    `  the tools of the bridge: ${tools.join(", ")}`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/**
 * The failure of the bridge, when something broke that was not expected.
 *
 * The way out reads the archive of the run: the file of the run that broke holds the line
 * that broke it.
 */
export function bridgeFailure(cause: string): string {
  return [
    "ERROR: the read-only bridge of reqcoon broke.",
    `  ${cause}`,
    `  The archive of the run holds the whole story: ${ARCHIVE_DIR}`,
    `  Run: tail -n 40 "$(ls -t ${ARCHIVE_DIR}/*_reqcoon*.log | head -1)"`,
  ].join("\n")
}

/**
 * The refusal of the bridge whose allowlist of the caller names a project without an id.
 *
 * The list is named as it was received, with the empty entry quoted, and the way out names
 * the projects of the list without that entry.
 */
export function blankAllowedProjectRefusal(received: readonly string[]): string {
  const named = received.map((id) => id.trim()).filter((id) => id !== "")
  const flag = named.length > 0 ? ` --allow ${named.join(",")}` : " --allow <project id>"
  return [
    "REFUSED: the read-only bridge of reqcoon did not read its allowlist.",
    `  the allowlist of the caller names an empty project id: the list of the caller is ${received
      .map((id) => `"${id}"`)
      .join(", ")}.`,
    `  Run: ${MCP_COMMAND}${flag}`,
  ].join("\n")
}

/**
 * The value of a caller, as it was received.
 *
 * The value is quoted, so that the reader of the refusal sees what the caller sent and
 * not what the bridge made of it. A value that is nothing is named as nothing.
 */
export function valueAsReceived(value: unknown): string {
  if (value === undefined) return "nothing"
  const text = JSON.stringify(value)
  return text ?? String(value)
}

/**
 * The refusal of the arguments of a tool call that do not fit the tool.
 *
 * The cause names the argument and the value that was given, and the arguments of the
 * tool are the nearest match that the caller can read.
 */
export function invalidToolArgumentsRefusal(
  tool: string,
  detail: string,
  argumentsOfTool: readonly string[],
): string {
  return [
    `REFUSED: the read-only bridge of reqcoon did not answer the tool "${tool}".`,
    `  ${detail}`,
    `  the arguments of the tool: ${argumentsOfTool.join(", ")}`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/**
 * The refusal of a tool call whose params carry no call that the bridge can answer.
 */
export function invalidToolCallRefusal(detail: string): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not answer the tool call.",
    `  ${detail}`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/**
 * The refusal of a message that is no JSON-RPC request.
 */
export function invalidRequestRefusal(detail: string): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not answer the message.",
    `  ${detail}`,
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}

/**
 * The refusal of a line that the bridge could not read as JSON.
 *
 * The line is named as it was received, so that the reader of the refusal sees the text
 * that broke the bridge and not only the verdict of the parser.
 */
export function parseErrorRefusal(line: string, cause: string): string {
  return [
    "ERROR: the read-only bridge of reqcoon could not read the message.",
    `  the line is no JSON: ${cause}`,
    `  the line that was received: ${line}`,
    "  the bridge reads one JSON-RPC message per line.",
    `  Run: ${MCP_USAGE}`,
  ].join("\n")
}
