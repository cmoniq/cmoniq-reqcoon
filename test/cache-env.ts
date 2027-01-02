import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"
import {
  RECORDS_ACCESS_DIRECTORY_ENV,
  RECORDS_ACCESS_FILE_ENV,
} from "../src/records/access-config.js"
import { RECORDS_SERVICE_URL_ENV } from "../src/records/records-connection.js"

/**
 * The environment of a test: its own cache, and no service of the machine.
 *
 * The machine that runs the tests may name a service of the records, and it may hold
 * accesses of its own. A test that proves the local store of the workspace, or that a
 * service which is not named leaves the records unavailable, would then prove something
 * else. Every test process asks for an environment of its own here.
 */

/** The directories that a test allocated and that are gone when the process ends. */
const allocatedDirs = new Set<string>()
let exitHookRegistered = false

function registerCleanupHook(): void {
  if (exitHookRegistered) return
  exitHookRegistered = true
  process.on("exit", () => {
    for (const dir of allocatedDirs) {
      rmSync(dir, { recursive: true, force: true })
    }
    allocatedDirs.clear()
  })
}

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
  allocatedDirs.add(dir)
  registerCleanupHook()
  process.env[REQCOON_CACHE_DIR_ENV] = dir
  return dir
}

/**
 * The service of the records of the machine must not decide what a test proves.
 *
 * The machine that runs the tests may name a service of the records — through
 * `REQCOON_RECORDS_URL` and the access files beside it. A test that proves the local
 * store of the workspace, or that a service that is not named leaves the records
 * unavailable, would then prove something else: the service of the machine would answer,
 * or the record would wait in the outbox.
 *
 * The environment of a test names no service of the records and holds no access of the
 * machine: the access directory of the test is a directory of its own that holds
 * nothing. A test that wants a service names one itself.
 */
const WORK_FOCUS_STATE_DIR_ENV = "CMONIQ_WORK_FOCUS_STATE_DIR"

export function useNoRecordsService(): string {
  delete process.env[RECORDS_SERVICE_URL_ENV]
  delete process.env[RECORDS_ACCESS_FILE_ENV]
  const directory = mkdtempSync(join(tmpdir(), "reqcoon-test-access-"))
  const workFocusDir = mkdtempSync(join(tmpdir(), "reqcoon-test-work-focus-"))
  allocatedDirs.add(directory)
  allocatedDirs.add(workFocusDir)
  registerCleanupHook()
  process.env[RECORDS_ACCESS_DIRECTORY_ENV] = directory
  process.env[WORK_FOCUS_STATE_DIR_ENV] = workFocusDir
  return directory
}
