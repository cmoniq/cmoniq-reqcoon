import { getLogger, optionalLogger } from "./logger.js"

/**
 * The output of reqcoon: the result on the normal output, the verdicts on the error output.
 *
 * A step that refuses writes its line once and hands the refusal to the entry point; the
 * entry point answers with an exit code or a status and writes no second line. A host that
 * has no logger of its own gets no line at all and loses nothing.
 */

/**
 * The result of a command, on the standard output.
 *
 * The result goes through the logger of the run, so that the command line and the archive
 * of the run tell the same story.
 */
export function printResult(text: string): void {
  getLogger().cprint("INFO", text)
}

/**
 * Waits until the standard output has taken everything that was written to it.
 *
 * A report of a real workspace is far bigger than one pipe buffer, and a write that is not
 * awaited is truncated when the process ends. The report must arrive whole.
 */
export async function flushResults(): Promise<void> {
  if (process.stdout.writableLength === 0) return
  await new Promise<void>((resolveDrain) => process.stdout.once("drain", () => resolveDrain()))
}

/**
 * Write a result to the standard output and wait for the pipe to take it.
 *
 * The result goes through the logger of the run, so that the command line and the archive
 * of the run tell the same story.
 */
export async function writeOut(text: string): Promise<void> {
  printResult(text)
  await flushResults()
}

/** The refusal of a step: the verdict, the cause and the event of the step. */
export function reportRefusal(message: string, event: string, cause?: Error): void {
  optionalLogger()?.error(message, cause === undefined ? { event } : { event, err: cause })
}

/** The warning of a step: the verdict, the cause and the event of the step. */
export function reportWarning(message: string, event: string, cause?: Error): void {
  optionalLogger()?.warn(message, cause === undefined ? { event } : { event, err: cause })
}
