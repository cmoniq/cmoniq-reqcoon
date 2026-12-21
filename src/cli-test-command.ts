import { discoverWorkspaceManifests, loadSystemManifest } from "./core/manifest.js"
import { tailOutput, TEST_RESULT_SCHEMA_VERSION, writeTestResultFile } from "./core/functional-test-results.js"
import { readReleaseRecord } from "./core/release.js"
import { runTestCommand } from "./core/functional-test-runner.js"
import type { SystemManifest, TestCaseResult, TestResultFile } from "./core/types.js"
import { printResult, reportRefusal } from "./logging/output.js"
import { eventOf } from "./logging/events.js"
import { testUnknownProjectRefusal } from "./cli-refusals.js"

/**
 * Run the functional tests of every project that declares a test command, and record
 * the outcome of each run.
 *
 * Report-only: the result is written to `.reqcoon/test-results/<id>.json` and read by
 * the alignment engine. Nothing here touches git, and no hook calls it.
 */
export async function runTests(root: string, projectId: string | undefined): Promise<number> {
  const all = discoverWorkspaceManifests(root).map((p) => loadSystemManifest(p))
  let targets = all.filter((m) => m.tests)

  if (projectId) {
    targets = targets.filter((m) => m.id === projectId)
    if (targets.length === 0) {
      reportRefusal(
        testUnknownProjectRefusal(projectId, all.map((m) => m.id)),
        eventOf("reqcoon", "test", "refused"),
      )
      return 1
    }
  }

  if (targets.length === 0) {
    printResult(`No project under ${root} declares a [tests] command — nothing to run.`)
    return 0
  }

  let failed = 0
  for (const manifest of targets) {
    const record = await runTestsOf(manifest)
    writeTestResultFile(manifest.paths.testResults, record)

    const mark = record.status === "passed" ? "✓" : "✗"
    const seconds = (record.durationMs / 1000).toFixed(1)
    printResult(
      `${mark} ${manifest.id} — ${record.command} — ${record.status} (${seconds}s) → ${manifest.paths.testResults}`,
    )
    for (const c of record.cases) {
      printResult(`    · ${c.srq} — ${c.status}`)
    }
    if (record.status !== "passed") failed++
  }

  return failed > 0 ? 1 : 0
}

/** Run the project-wide test command and every requirement-bound case of one project. */
async function runTestsOf(manifest: SystemManifest): Promise<TestResultFile> {
  const config = manifest.tests!
  const startedAt = Date.now()

  const projectRun = await runTestCommand(config.command, config.cwd, config.timeoutSeconds)

  const cases: TestCaseResult[] = []
  for (const c of config.cases) {
    const caseRun = await runTestCommand(c.command, config.cwd, config.timeoutSeconds)
    cases.push({
      srq: c.srq,
      status: caseRun.status === "passed" ? "passed" : "failed",
      exitCode: caseRun.exitCode,
      class: c.class,
      ...(caseRun.status === "passed" ? {} : { detail: tailOutput(caseRun.output).trim().slice(-600) }),
    })
  }

  // The release of the workspace the run was made against: a verdict belongs to the
  // revision it was produced at, so the report can tell a verdict of this release from
  // a verdict of another one.
  const release = readReleaseRecord(manifest.paths.release)

  return {
    schemaVersion: TEST_RESULT_SCHEMA_VERSION,
    system: manifest.id,
    generatedAt: new Date().toISOString(),
    command: config.command,
    status: projectRun.status,
    exitCode: projectRun.exitCode,
    durationMs: Date.now() - startedAt,
    output: tailOutput(projectRun.output),
    class: config.class,
    ...(release ? { release } : {}),
    cases,
  }
}
