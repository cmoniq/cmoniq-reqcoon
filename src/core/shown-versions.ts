import type { ShownSystemVersions } from "../records/needed-records.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import type { EvaluateWorkspaceOptions } from "./report.js"
import { resolveSystemVersionRecord } from "./system-version.js"

/**
 * The system versions that a report of the workspace shows: the selected one, the one of the
 * checkout, or the newest one of each project — by the rule of the report itself.
 *
 * A reader hands this to its reading of the records, because only the shown system versions
 * and the ones that audits name come with their snapshot.
 */
export function shownSystemVersions(
  workspaceRoot: string,
  options: Pick<EvaluateWorkspaceOptions, "selectedVersion" | "selectedVersions"> = {},
): ShownSystemVersions {
  return (records) => {
    const checkoutHeads = new Map<string, string | undefined>()
    return discoverWorkspaceManifests(workspaceRoot).flatMap((path) => {
      const { id, rootDir } = loadSystemManifest(path)
      const selected = options.selectedVersions?.[id] ?? options.selectedVersion
      return resolveSystemVersionRecord(records, id, selected, rootDir, checkoutHeads)?.id ?? []
    })
  }
}
