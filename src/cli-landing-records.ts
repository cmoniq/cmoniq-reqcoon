import { readArguments, text } from "./records/cli-args.js"
import {
  LandingRecordsError,
  readLandingRecordsRules,
  scheduleLandingAudits,
  storeLandingSnapshots,
} from "./records/landing-records.js"
import { eventOf } from "./logging/events.js"
import { printResult, reportRefusal } from "./logging/output.js"

/**
 * The command `reqcoon landing-records` — the records of a landing (SRQ-HRN-111).
 *
 * The command stores the snapshot of the landed commit in the service of the records and
 * starts the audits of the nodes that changed with it. The rules live in the repository
 * that is landed (`.reqcoon/records.json`); a repository that names none makes no records
 * of its landings, and that is not a failure.
 */
export async function runLandingRecordsCommand(rest: string[], root: string): Promise<number> {
  const args = readArguments(rest)
  const base = text(args, "base")
  const commit = text(args, "commit")
  if (!base || !commit) {
    reportRefusal(
      [
        "REFUSED: reqcoon did not make the records of the landing.",
        "  the flag --base or --commit is missing.",
        "  Run: reqcoon landing-records --base <sha> --commit <sha>",
      ].join("\n"),
      eventOf("reqcoon", "landing_records", "refused"),
    )
    return 2
  }

  let rules
  try {
    rules = readLandingRecordsRules(root)
  } catch (err) {
    reportRefusal(
      [
        "REFUSED: reqcoon did not make the records of the landing.",
        `  the rules of the records could not be read: ${err instanceof Error ? err.message : String(err)}`,
        `  Fix the file ${".reqcoon/records.json"}, or take it out of the repository.`,
      ].join("\n"),
      eventOf("reqcoon", "landing_records", "refused"),
    )
    return 1
  }
  if (!rules) {
    printResult("this repository makes no records of its landings")
    return 0
  }

  let snapshottedProjects: readonly string[] = []
  try {
    const result = await storeLandingSnapshots(rules, root, base, commit, args)
    snapshottedProjects = result.projects
    const countSuffix = result.projects.length > 1 ? ` (${result.projects.length} project(s))` : ""
    printResult(
      result.queuedCount > 0
        ? `the snapshot of the landing is queued in the local outbox${countSuffix}`
        : `the snapshot of the landing is stored${countSuffix}`,
    )
  } catch (err) {
    const message = err instanceof LandingRecordsError ? err.message : String(err)
    reportRefusal(
      [
        "REFUSED: reqcoon did not store the snapshot of the landing.",
        `  ${message}`,
        "  Run: reqcoon landing-records --base <sha> --commit <sha>",
      ].join("\n"),
      eventOf("reqcoon", "landing_records", "refused"),
    )
    return 1
  }

  if (args["snapshots-only"] === true) {
    printResult("background audits skipped (--snapshots-only)")
    return 0
  }

  const audits = scheduleLandingAudits(rules, root, base, commit, snapshottedProjects)
  printResult(
    audits.status === "started"
      ? "workspace audit planning runs in the background"
      : audits.status === "coalesced"
        ? "workspace audit planning is coalesced into the active background pass"
        : "the rules of this repository ask for no audits",
  )
  return 0
}
