import { writeFileSync } from "node:fs"

/**
 * The stub of the program of reqflect for the tests of the command line.
 *
 * The command line of Reqcoon hands the feedback over to the program of reqflect. The
 * stub writes down the arguments it was called with and stops with success — the test
 * sees what was handed over, without a service and without a workspace.
 */

/** The environment variable that names the file the stub writes down. */
export const FAKE_ARGS_ENV = "REQFLECT_FAKE_ARGS"

const target = process.env[FAKE_ARGS_ENV]
if (target) writeFileSync(target, JSON.stringify(process.argv.slice(2)))
process.exit(0)
