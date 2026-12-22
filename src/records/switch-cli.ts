/**
 * The commands of the switch as the tool carries them out.
 *
 * The rehearsal, the comparison and the run of the switch share the way they read their
 * arguments: they live here, so that the entry point of the tool stays small.
 */

import { CommandError, list, text } from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import { clientSettings } from "./cli-args.js"
import { runSwitchCompare, runSwitchRehearse, runSwitchRun } from "./switch-commands.js"
import { unknownSwitchCommandRefusal } from "./records-refusals.js"

/**
 * Rehearse the switch from the old system of reviews to the service.
 *
 * The rehearsal runs against invented data: it never reads a real review and never
 * writes into a real service.
 */
async function commandSwitchRehearse(args: Arguments): Promise<void> {
  await runSwitchRehearse({ json: args.json === true })
}

/**
 * Compare the old reviews with the records of the service.
 *
 * The comparison writes nothing and shows counts and ids: the content of a review is
 * not printed, because reading the real reviews is the reviewer's decision.
 */
async function commandSwitchCompare(args: Arguments): Promise<void> {
  const settings = clientSettings(args, "developer")
  await runSwitchCompare({
    reviewDirectories: list(args, "reviews"),
    endpoint: settings.endpoint,
    access: settings.access,
    json: args.json === true,
  })
}

/**
 * Run the switch against the real service.
 *
 * The run is the cutover: it writes into the service. It opens the window in which no
 * new review is written, imports the old reviews, takes the outboxes in and ends at the
 * cutover. A conflict stops it, and a failure goes back.
 */
async function commandSwitchRun(args: Arguments): Promise<void> {
  const settings = clientSettings(args, "developer")
  await runSwitchRun({
    reviewDirectories: list(args, "reviews"),
    endpoint: settings.endpoint,
    access: settings.access,
    ...(text(args, "workspace") ? { workspaceRoot: text(args, "workspace") } : {}),
    ...(text(args, "window") ? { windowPath: text(args, "window") } : {}),
    json: args.json === true,
  })
}


/**
 * Carry out one action of the switch.
 *
 * The action is one of the three the switch knows; anything else is refused, so that a
 * typo does not turn into a switch that nobody meant.
 */
export async function runSwitchCommand(action: string | undefined, args: Arguments): Promise<void> {
  if (action === "rehearse") {
    await commandSwitchRehearse(args)
    return
  }
  if (action === "compare") {
    await commandSwitchCompare(args)
    return
  }
  if (action === "run") {
    await commandSwitchRun(args)
    return
  }
  throw new CommandError(unknownSwitchCommandRefusal(action ?? ""))
}
