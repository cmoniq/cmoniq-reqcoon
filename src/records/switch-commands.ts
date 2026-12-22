/**
 * The commands of the switch: the rehearsal, the comparison and the run.
 *
 * The rehearsal and the comparison work with invented or with real data, and neither of
 * them writes a review. The rehearsal walks the whole switch with a fault at every step;
 * the comparison says what the switch would import, with counts and ids only.
 *
 * The run is the real thing: it writes into the service. It stops on a conflict and it
 * goes back when a step fails, so the old system writes again and no record is lost.
 */

import { readOldHumanReviews } from "./review-import.js"
import { runSwitchAgainstService } from "./switch-run.js"
import { serviceSwitchWorld } from "./switch-world.js"
import { rehearseSwitch } from "./switch-rehearsal.js"
import { printResult } from "../logging/output.js"
import {
  comparisonWithoutReviewsRefusal,
  rehearsalRefusal,
  switchNotCutOverRefusal,
  switchWithoutReviewsRefusal,
} from "./records-refusals.js"

/** The failure of a command of the switch. */
export class SwitchCommandError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SwitchCommandError"
  }
}

/**
 * Rehearse the switch from the old system of reviews to the service.
 *
 * The rehearsal runs against invented data: it never reads a real review and never
 * writes into a real service. Every step of the switch fails once, and the rehearsal
 * watches what the way back leaves behind.
 */
export async function runSwitchRehearse(options: { readonly json: boolean }): Promise<void> {
  const report = await rehearseSwitch()
  if (options.json) {
    printResult(JSON.stringify(report, null, 2))
  } else {
    for (const entry of report.cases) {
      const failed = entry.steps.find((step) => step.status === "failed")
      const label = entry.faultAt === "none" ? "without a fault" : `the fault at ${entry.faultAt}`
      printResult(
        `${label}: ${failed ? `failed at ${failed.step}` : "reached the cutover"}, ` +
          `${entry.recordsAfter} records kept, the old system closed while the service wrote: ` +
          `${entry.oldClosedWhileTheServiceWrote ? "yes" : "NO"}`,
      )
    }
    printResult(
      `the rehearsal holds: ${report.ok ? "yes" : "NO"} — no record lost: ${report.noRecordLost ? "yes" : "NO"}, ` +
        `never two writers: ${report.noTwoWritersAtOnce ? "yes" : "NO"}`,
    )
  }
  if (!report.ok) {
    const failed = report.cases
      .map((entry) => entry.steps.find((step) => step.status === "failed"))
      .filter((step): step is NonNullable<typeof step> => step !== undefined)
      .map((step) => step.step)
    throw new SwitchCommandError(
      rehearsalRefusal(
        failed.length > 0 ? `the run failed at ${failed.join(", ")}` : "a case of the rehearsal did not hold",
      ),
    )
  }
}

/**
 * Compare the old reviews with the records of the service.
 *
 * The comparison writes nothing and shows counts and ids: the content of a review is
 * not printed, because reading the real reviews is the reviewer's decision.
 */
export async function runSwitchCompare(options: {
  readonly reviewDirectories: readonly string[]
  readonly endpoint: string
  readonly access: string
  readonly json: boolean
}): Promise<void> {
  if (options.reviewDirectories.length === 0) {
    throw new SwitchCommandError(comparisonWithoutReviewsRefusal())
  }
  const reviews = readOldHumanReviews([...options.reviewDirectories])
  const world = serviceSwitchWorld({
    endpoint: options.endpoint,
    access: options.access,
    reviews,
    queued: [],
    freezeOldWrites: async () => {},
    restoreOldWrites: async () => {},
  })
  const comparison = await world.compare()
  if (options.json) {
    printResult(
      JSON.stringify(
        {
          oldReviews: reviews.length,
          toImport: comparison.entries.map((entry) => entry.recordId),
          conflicts: comparison.conflicts,
          serviceRecords: comparison.serviceRecordIds.length,
        },
        null,
        2,
      ),
    )
    return
  }
  printResult(`the old system holds ${reviews.length} reviews`)
  printResult(`the service holds ${comparison.serviceRecordIds.length} records`)
  printResult(`${comparison.entries.length} reviews would be imported as human-alignment-review`)
  for (const entry of comparison.entries) {
    printResult(`  ${entry.recordId}`)
  }
  if (comparison.conflicts.length > 0) {
    printResult(`${comparison.conflicts.length} conflicts stop the import:`)
    for (const conflict of comparison.conflicts) {
      printResult(`  ${conflict.reviewId}: ${conflict.reason}`)
    }
  }
}

/**
 * Run the switch against the real service.
 *
 * The command writes into the service, so it is the command of the cutover and not a
 * rehearsal: it opens the window in which no new review is written, imports the old
 * reviews, takes the outboxes in, checks that the service holds what was written and
 * ends at the cutover. A conflict stops it before a single review is written, and a
 * failure of a later step goes back: the old system writes again, the records that were
 * written stay.
 *
 * The report holds counts and ids, never the content of a review.
 */
export async function runSwitchRun(options: {
  readonly reviewDirectories: readonly string[]
  readonly endpoint: string
  readonly access: string
  readonly workspaceRoot?: string
  readonly windowPath?: string
  readonly json: boolean
}): Promise<void> {
  if (options.reviewDirectories.length === 0) {
    throw new SwitchCommandError(switchWithoutReviewsRefusal())
  }
  const report = await runSwitchAgainstService({
    reviewDirectories: options.reviewDirectories,
    endpoint: options.endpoint,
    access: options.access,
    ...(options.workspaceRoot ? { workspaceRoot: options.workspaceRoot } : {}),
    ...(options.windowPath ? { windowPath: options.windowPath } : {}),
  })
  if (options.json) {
    printResult(JSON.stringify(report, null, 2))
  } else {
    printResult(`the old system holds ${report.oldReviews} reviews`)
    for (const step of report.steps) {
      printResult(`  ${step.step}: ${step.status}${step.reason ? ` — ${step.reason}` : ""}`)
    }
    printResult(
      `${report.imported.length} reviews imported, ${report.delivered.length} records handed over`,
    )
    printResult(
      `the outboxes hold ${report.pending} pending and ${report.parked} parked records`,
    )
    printResult(`the window of the switch: ${report.window.open ? "open" : "closed"}`)
    printResult(
      report.cutOver
        ? "the service writes now — point the clients at it"
        : "the switch did not reach the cutover — the old system writes again",
    )
  }
  if (!report.cutOver) {
    throw new SwitchCommandError(switchNotCutOverRefusal())
  }
}
