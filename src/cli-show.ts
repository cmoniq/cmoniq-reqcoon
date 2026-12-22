import { readFlag, readPositionals } from "./cli-args.js"
import { showWithoutIdsRefusal } from "./cli-refusals.js"
import {
  formatRequirementHashesText,
  formatShowText,
  readRequirementTextHashes,
  showRequirements,
} from "./core/query.js"
import { eventOf } from "./logging/events.js"
import { reportRefusal, writeOut } from "./logging/output.js"
import { readRecordsAs } from "./records/records-connection.js"

/**
 * The command line of the show: `reqcoon show`.
 *
 * It lives in a module of its own, like the search: the command line is long enough without
 * it, and the show reads the records of the service, which the rest of the line does not.
 */
export async function runShowCommand(root: string, rest: string[]): Promise<number> {
  const project = readFlag(rest, "--project")
  const chain = rest.includes("--chain") || rest.includes("--tree")
  const tests = rest.includes("--tests")
  const hashesOnly = rest.includes("--hashes-only")
  const asJson = rest.includes("--json")

  const ids = readPositionals(rest, ["--root", "--project"])
  if (ids.length === 0) {
    reportRefusal(showWithoutIdsRefusal(), eventOf("reqcoon", "cli", "refused"))
    return 2
  }
  if (hashesOnly) {
    const result = readRequirementTextHashes(root, ids, { ...(project ? { project } : {}) })
    await writeOut(asJson ? `${JSON.stringify(result, null, 2)}\n` : formatRequirementHashesText(result))
    return 0
  }
  // The reviews live in the service of the records: the show names the kinds of review.
  const records = await readRecordsAs("cli", { workspaceRoot: root })
  const result = showRequirements(root, { ids, project, chain, tests, records })
  await writeOut(asJson ? `${JSON.stringify(result, null, 2)}\n` : formatShowText(result))
  return 0
}
