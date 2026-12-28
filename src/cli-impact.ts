import { readFlag, readFlags } from "./cli-args.js"
import { formatChangeStartText, lookupChangeStart } from "./core/change-start.js"
import { loadRattorneyOngoing } from "./core/rattorney-bridge.js"
import { writeOut } from "./logging/output.js"
import { readRecordsAs } from "./records/records-connection.js"

/**
 * The `reqcoon impact` subcommand (SRQ-REQ-022).
 *
 * Automatically inspects Git working-tree changes (plus an optional `--base <ref>` diff),
 * active `rattorney` work in flight, and any explicit `--path`, `--id`, or `--query`
 * arguments, and returns every affected requirement, its full chain, and all linked
 * artefacts (`impl`, `tests`, `docs`, `references`, and test commands).
 */
export async function runImpactCommand(root: string, rest: readonly string[]): Promise<number> {
  const project = readFlag(rest, "--project")
  const paths = readFlags(rest, "--path")
  const ids = readFlags(rest, "--id")
  const query = readFlag(rest, "--query")
  const baseRef = readFlag(rest, "--base")
  const includeGit = !rest.includes("--no-git")
  const json = rest.includes("--json")

  const [rattorneyOngoing, records] = await Promise.all([
    loadRattorneyOngoing(root),
    readRecordsAs("cli", { workspaceRoot: root }),
  ])

  const result = lookupChangeStart(root, {
    ...(project ? { project } : {}),
    ...(paths.length > 0 ? { paths } : {}),
    ...(ids.length > 0 ? { ids } : {}),
    ...(query ? { query } : {}),
    ...(baseRef ? { baseRef } : {}),
    includeGit,
    ...(rattorneyOngoing ? { rattorneyOngoing } : {}),
    records,
  })

  await writeOut(json ? `${JSON.stringify(result, null, 2)}\n` : formatChangeStartText(result))
  return 0
}
