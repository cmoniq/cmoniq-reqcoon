import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

/**
 * The report of the test run.
 *
 * The database tests are skipped only when docker is not installed, and the report of the
 * run must name the skipped tests: a skipped test may not hide behind a green line.
 */

/** The files of the tests that need the database. */
const DATABASE_TESTS = ["dist/test/records-service.test.js", "dist/test/records-reader.test.js"]

test("the database tests are skipped and named when docker is not installed", () => {
  const withoutDocker = mkdtempSync(join(tmpdir(), "reqcoon-records-path-"))
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: withoutDocker }
  // The child must run as a run of its own: without this it would send its report to the
  // run of this test instead of writing it out.
  delete env.NODE_TEST_CONTEXT
  const run = spawnSync(process.execPath, ["--test", ...DATABASE_TESTS], {
    cwd: process.cwd(),
    encoding: "utf8",
    env,
  })

  assert.equal(run.status, 0, `the run of the tests without docker failed:\n${run.stdout}\n${run.stderr}`)
  assert.match(run.stdout, /fail 0/, "the run without docker has no failing test")
  assert.match(run.stdout, /skipped [1-9]\d*/, "the run without docker skips the database tests")
  assert.match(
    run.stdout,
    /every kind of record is stored and read through the service/,
    "the report names the skipped test",
  )
  assert.match(
    run.stdout,
    /scoped reader sees only the records of its own projects/,
    "the report names the skipped test of the other file",
  )
})
