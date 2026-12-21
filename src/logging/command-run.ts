import { runStarted } from "./events.js"
import { getLogger } from "./logger.js"

/**
 * Run one command of a command line and write what it did into the archive of the run.
 *
 * The archive keeps the start of the command and one line for its outcome: the command that
 * was called and the code it ended with. A command that refused ends as `refused` and a
 * command that broke ends as `failed` — both are errors of the run, because the command did
 * not do what it was asked to do.
 */
export async function runLoggedCommand(
  program: string,
  args: readonly string[],
  run: () => Promise<number>,
): Promise<number> {
  const logger = getLogger(program)
  const command = args[0] ?? program
  logger.info("the command line was called.", {
    event: runStarted(program),
    command,
    args: args.join(" "),
  })
  const call = logger.outcomeLine("command", ["command", "exit_code"])
  try {
    const code = await run()
    call.set({ command, exit_code: code })
    if (code === 0) {
      call.end("done")
    } else {
      call.end(outcomeOfExitCode(code), {
        level: "ERROR",
        message: `the command "${command}" ${outcomeOfExitCode(code)}`,
      })
    }
    return code
  } catch (error) {
    // The error rides on the line of the command: it is written once, where it is handled.
    call.set({ command, exit_code: null })
    call.end("failed", { level: "ERROR", err: error instanceof Error ? error : new Error(String(error)) })
    throw error
  }
}

/**
 * The outcome of a command, by the code it ended with.
 *
 * The code 2 is a wrong use of the command line, the code 1 is a command that could not do
 * what it was asked to do.
 */
function outcomeOfExitCode(exitCode: number): string {
  if (exitCode === 2) return "refused"
  return "failed"
}
