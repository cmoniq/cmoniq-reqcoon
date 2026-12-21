import { createLogger, type Logger, type LoggerOptions } from "@cmoniq/cmoniq-logging"

/**
 * The helpers of reqcoon that write for it.
 *
 * The caller column of a line names the place that wrote it. A line that a helper of
 * reqcoon writes would name the helper instead of the place that refused, so the helper
 * is named here as a place that never counts as the caller.
 */
const OUTPUT_HELPERS = [new URL("./output.js", import.meta.url).href]

/** The name of the program that runs, when nothing else says which one it is. */
const DEFAULT_PROGRAM = "reqcoon"

/**
 * A logger of reqcoon: its own archive, and one verdict per line on the console.
 *
 * The console carries the verdicts and nothing else: a message that carries its own
 * verdict gets no second one (`consolePrefix: false`), and the notes of a run stay in the
 * archive. The command line owns its streams — the results go to the normal output, the
 * verdicts to the error output — and a usage prints nothing but the usage (TST-HRN-093).
 */
export function createReqcoonLogger(program: string, options: LoggerOptions = {}): Logger {
  return createLogger({
    name: program,
    consolePrefix: false,
    consoleLevel: "WARN",
    color: "never",
    callerSkipPaths: OUTPUT_HELPERS,
    ...options,
  })
}

let current: Logger | undefined

/**
 * The logger of this run; a run without one gets one.
 *
 * The name of the program is the name of the tool that runs: every command line of reqcoon
 * has its own archive and its own names of the events.
 */
export function getLogger(program: string = DEFAULT_PROGRAM): Logger {
  current ??= createReqcoonLogger(program)
  return current
}

/**
 * The logger of this run, when there is one.
 *
 * A host that mounts reqcoon brings its own logger or none at all: the service of the records
 * and the MCP bridge have to work in a host that has no logger of its own, and they must not
 * make one.
 */
export function optionalLogger(): Logger | undefined {
  return current
}

/** The logger that the next run uses. */
export function setLogger(logger: Logger | undefined): void {
  current = logger
}

/** Closes the logger of this run with the code the run ended with. */
export function closeLogger(exitCode?: number): void {
  current?.close(exitCode)
  current = undefined
}
