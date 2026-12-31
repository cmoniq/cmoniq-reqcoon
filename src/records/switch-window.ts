/**
 * The window of the switch: the short time in which no new review is written.
 *
 * The switch needs a moment in which nothing new comes in, otherwise a review that is
 * written while the old reviews are imported would be lost or counted twice. The window
 * is a marker file: it is opened by the runner of the switch and closed by the same run,
 * and it is what the writers of a review look at before they write.
 *
 * The marker holds the numbers of the switch, never a review: the content of a review is
 * not written while the switch runs.
 *
 * The marker does not reach the remote server: the writers of the remote server read the same file, so
 * the operator mounts it or copies it to the machines that write reviews, and the runner
 * names that in its report.
 */

import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

/** The environment that names the marker of the window. */
export const SWITCH_WINDOW_ENV = "REQCOON_RECORDS_SWITCH_WINDOW"

/** What the marker holds. */
interface SwitchWindow {
  /** When the window was opened. */
  readonly openedAt: string
  /** The service the switch writes into. */
  readonly endpoint: string
  /** The number of the old reviews that are imported. */
  readonly reviews: number
  /** The number of the queued records that are handed over. */
  readonly queued: number
}

/**
 * The path of the marker.
 *
 * The argument wins over the environment: a runner that is given a path writes there,
 * and a writer that only knows the environment reads it from there.
 */
export function switchWindowPath(
  explicit?: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  return explicit ?? env[SWITCH_WINDOW_ENV]
}

/** Whether the window is open. */
export function switchWindowIsOpen(path: string): boolean {
  return existsSync(path)
}

/** Open the window: the marker holds the numbers of the switch. */
export function openSwitchWindow(path: string, window: SwitchWindow): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(window, null, 2)}\n`, { mode: 0o600 })
}

/** Close the window: the marker goes, and the writers write again. */
export function closeSwitchWindow(path: string): void {
  rmSync(path, { force: true })
}

/** The refusal of a write while the window is open. */
export class SwitchWindowOpenError extends Error {
  constructor(path: string) {
    super(
      `the window of the switch is open (${path}): no new review is written until it is closed`,
    )
    this.name = "SwitchWindowOpenError"
  }
}

/**
 * The check of the writers of a review.
 *
 * A writer that is given no path writes as usual: the window is only closed when the
 * operator named it, and a machine that does not know about the window is not stopped by
 * a file it never heard of.
 */
export function assertSwitchWindowClosed(path: string | undefined): void {
  if (path && switchWindowIsOpen(path)) throw new SwitchWindowOpenError(path)
}
