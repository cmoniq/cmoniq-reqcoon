import { readFlags } from "./cli-args.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./core/manifest.js"
import { readRecordsAs, recordsConnection } from "./records/records-connection.js"
import { importHumanReviews, planReviewImport, readOldHumanReviews } from "./records/review-import.js"
import { printResult, reportRefusal } from "./logging/output.js"
import { eventOf } from "./logging/events.js"
import {
  importAccessRefusal,
  importStoppedRefusal,
  importWithoutReviewsRefusal,
  importWithoutServiceRefusal,
} from "./cli-refusals.js"

/**
 * Bring the old human reviews into the service of the records.
 *
 * The comparison comes first and writes nothing: the old reviews are read from the
 * given directories and compared with the records of the service. Only "--apply" writes,
 * and the import stops at the first conflict — two different reviews of the same
 * requirement are a decision of the developer, not of the tool.
 */
export async function importReviews(rest: readonly string[], root: string): Promise<number> {
  const named = readFlags(rest, "--from")
  // Without a path the import takes the files of the three old places: the manifests of
  // the workspace know where the reviews of their system lived.
  const directories = named.length > 0 ? named : defaultReviewPaths(root)
  if (directories.length === 0) {
    reportRefusal(importWithoutReviewsRefusal(), eventOf("reqcoon", "import", "refused"))
    return 2
  }
  const oldReviews = readOldHumanReviews(directories)
  const records = await readRecordsAs("developer", { workspaceRoot: root })
  const plan = planReviewImport(oldReviews, records)
  printResult(`Old reviews found: ${oldReviews.length}`)
  printResult(
    `  to import: ${plan.newCount}, already in the service: ${plan.unchangedCount}, conflicts: ${plan.conflictCount}`,
  )
  for (const entry of plan.entries) {
    if (entry.state !== "conflict") continue
    printResult(
      `  [CONFLICT] ${entry.review.system}/${entry.review.srq}: ${entry.reason ?? "a conflict needs a decision"}`,
    )
  }
  if (!rest.includes("--apply")) {
    printResult("Nothing was written. Run it again with --apply to import the reviews.")
    return plan.conflictCount > 0 ? 1 : 0
  }
  let connection
  try {
    connection = recordsConnection("developer")
  } catch (err) {
    reportRefusal(
      importAccessRefusal(err instanceof Error ? err.message : String(err)),
      eventOf("reqcoon", "import", "refused"),
    )
    return 1
  }
  if (!connection) {
    reportRefusal(importWithoutServiceRefusal(), eventOf("reqcoon", "import", "refused"))
    return 1
  }
  const result = await importHumanReviews(plan, {
    endpoint: connection.endpoint,
    access: connection.access,
  })
  printResult(`Imported: ${result.imported.length}, already in the service: ${result.unchanged}, queued for the service: ${result.queued}`)
  if (result.stoppedAt) {
    reportRefusal(
      importStoppedRefusal(
        `${result.stoppedAt.review.system}/${result.stoppedAt.review.srq}: ${result.stoppedAt.reason}`,
      ),
      eventOf("reqcoon", "import", "refused"),
    )
    return 1
  }
  return 0
}

/**
 * The old review files of a workspace.
 *
 * The manifests know where the reviews of their system lived: `.reqcoon/reviews/<id>.json`
 * for a central workspace, `.alignment/reviews/<id>.json` for a project of its own, and the
 * writable state of a board that mounts the workspace read-only.
 */
function defaultReviewPaths(root: string): readonly string[] {
  const paths = new Set<string>()
  for (const manifestPath of discoverWorkspaceManifests(root)) {
    const manifest = loadSystemManifest(manifestPath)
    if (manifest.paths.reviews) paths.add(manifest.paths.reviews)
  }
  return [...paths]
}
