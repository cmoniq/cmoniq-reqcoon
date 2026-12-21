import { writeFileSync } from "node:fs"

/**
 * The writer of a config of a workspace, for the tests.
 *
 * The configs of a workspace are JSON: the tests write them the way the tool reads them,
 * so a test never proves something about a format the tool does not read.
 */
export function writeConfig(path: string, config: Record<string, unknown>): void {
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`)
}
