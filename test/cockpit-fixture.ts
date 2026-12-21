import { join } from "node:path"
import { startCockpitServer } from "../src/index.js"

/**
 * The Cockpit of the tests.
 *
 * The tests run the Cockpit without a login: the access directory holds no access at
 * all — the directory is never created — so the Cockpit opens reduced and shows the
 * requirements and the links of the workspace.
 */

/** Start the Cockpit of a test, without a login. */
export function startTestCockpit(workspaceRoot: string): ReturnType<typeof startCockpitServer> {
  return startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory: join(workspaceRoot, "no-access"),
  })
}
