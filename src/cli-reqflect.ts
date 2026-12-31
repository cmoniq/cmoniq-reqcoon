import { spawnSyncCommand } from "@cmoniq/cmoniq-config"
import { connectTo } from "@cmoniq/cmoniq-logging"
import { srqsForCliCommand } from "./reqflect-map.js"
import { reqflectInvocation, resolveReqflectBinary } from "./reqflect-runtime.js"

/**
 * The command of reqflect in the command line of Reqcoon.
 *
 * `reqcoon reqflect <command>` runs the command of Reqcoon unchanged and names the
 * requirements that govern it on the error output. The stdout stays the output of the
 * command, so a pipe that reads the report of Reqcoon reads the report of Reqcoon
 * (SRQ-RFL-004).
 *
 * The feedback is the one command that Reqcoon does not run: it belongs to reqflect,
 * because reqflect is the one that hands a review and a proposal over to the service of
 * Reqcoon (SRQ-RFL-007, SRQ-RFL-011).
 */

interface ReqflectCommandOptions {
  /** The root of the workspace. */
  readonly root: string
  /** The command of Reqcoon that runs the inner command. */
  readonly runCommand: (args: string[]) => Promise<number>
}

/** Run the command of reqflect in the command line of Reqcoon. */
export async function runReqflectCommand(
  rest: readonly string[],
  options: ReqflectCommandOptions,
): Promise<number> {
  const [subcommand, ...args] = rest
  if (!subcommand) {
    process.stderr.write(
      "reqcoon reqflect <command> [options]\n" +
        "  The command runs as it does without reqflect; the requirements that govern it\n" +
        "  are named on the error output.\n" +
        "  reqcoon reqflect feedback <SRQ-ID> --kind requirement|alignment|proposal\n",
    )
    return 2
  }

  if (subcommand === "feedback") {
    return delegateFeedback(args, options.root)
  }

  const srqs = srqsForCliCommand(subcommand)
  if (srqs.length > 0) {
    process.stderr.write(`Governing requirements: ${srqs.join(", ")}\n`)
    process.stderr.write("Review them with: reqflect feedback <SRQ-ID> --kind requirement|alignment|proposal\n")
  }
  return await options.runCommand([subcommand, ...args])
}

/**
 * Hand the feedback over to reqflect.
 *
 * A Reqcoon without reqflect says that it cannot record the feedback and stops with a
 * failure — it never writes a review of its own (SRQ-RFL-003).
 */
function delegateFeedback(args: readonly string[], root: string): number {
  const binary = resolveReqflectBinary()
  if (!binary) {
    process.stderr.write(
      "reqflect is not installed: the feedback cannot be recorded here.\n" +
        "Install reqflect, or write the review in the Cockpit of Reqcoon.\n",
    )
    return 1
  }
  // The root travels with the command: the sink of reqflect writes into the workspace
  // of the caller, and the caller may have named it already.
  const withRoot = args.includes("--root") ? [...args] : [...args, "--root", root]
  const invocation = reqflectInvocation(binary, ["feedback", ...withRoot])
  let result
  try {
    connectTo("reqflect", "cli")
    result = spawnSyncCommand(invocation.command, invocation.args, { stdio: "inherit" })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`reqflect could not be started: ${message}\n`)
    return 1
  }
  if (result.error) {
    process.stderr.write(`reqflect could not be started: ${result.error.message}\n`)
    return 1
  }
  return result.status ?? 1
}
