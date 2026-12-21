import { readFlag, readPositionals } from "./cli-args.js"
import { unknownSearchKindRefusal } from "./cli-refusals.js"
import { formatSearchText, searchRequirements, QUERY_NODE_KINDS } from "./core/query.js"
import { eventOf } from "./logging/events.js"
import { reportRefusal, writeOut } from "./logging/output.js"

/**
 * The command line of the search: `reqcoon search`.
 *
 * It lives in a module of its own, like the report: the command line is long enough without
 * it, and the search has a kind of node of its own to name.
 */
export async function runSearchCommand(root: string, rest: string[]): Promise<number> {
  const project = readFlag(rest, "--project")
  const path = readFlag(rest, "--path")
  const kindFlag = readFlag(rest, "--kind")
  const kindRaw = kindFlag?.trim().toUpperCase()
  const kind = kindRaw === undefined ? undefined : QUERY_NODE_KINDS.find((k) => k === kindRaw)
  // A kind that nobody knows is a refusal, not a search of everything: the reader asked
  // for one kind of node and would get every kind.
  if (rest.includes("--kind") && kind === undefined) {
    reportRefusal(unknownSearchKindRefusal(kindRaw ?? "", QUERY_NODE_KINDS), eventOf("reqcoon", "cli", "refused"))
    return 2
  }
  const limitFlag = readFlag(rest, "--limit")
  const limit = limitFlag !== undefined ? Number(limitFlag) : undefined
  const asJson = rest.includes("--json")

  const flagsWithVal = ["--root", "--project", "--path", "--kind", "--limit"]
  const positionals = readPositionals(rest, flagsWithVal)
  const query = positionals.length ? positionals.join(" ") : undefined
  const result = searchRequirements(root, { project, query, path, kind, limit })
  await writeOut(asJson ? `${JSON.stringify(result, null, 2)}\n` : formatSearchText(result))
  return 0
}
