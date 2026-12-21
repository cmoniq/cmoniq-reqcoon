import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"

/**
 * The local cache of a test.
 *
 * The cache is shared by every workspace of a machine: a test that used the cache of the
 * machine would write the records of its fixture into it, and another test would read
 * them as if they were its own. Every test that runs a client asks for a cache of its
 * own here.
 *
 * The cache of the test is removed when the process ends: the cache of a test is the
 * scratch of the test, and the scratch of a test does not stay behind.
 */
export function useTestCache(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-test-cache-"))
  process.env[REQCOON_CACHE_DIR_ENV] = dir
  process.on("exit", () => {
    rmSync(dir, { recursive: true, force: true })
  })
  return dir
}
