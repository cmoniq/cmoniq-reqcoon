import { runTestCommand } from "../core/functional-test-runner.js"
import { RECORDS_SCHEMA_VERSION, recordsContentId, recordsIdentityContent } from "./model.js"
import type { RecordsTestReportRecord, RecordsTestResult } from "./model.js"

/**
 * The test report of one run.
 *
 * A report holds the results of one run and never changes. A run that was stopped is
 * not a success, and a test that did not run is not in the report — the view of a
 * version names the requirement that no test covers.
 */

/** One test of a system. */
export interface RecordsTestCase {
  /** The requirement the test proves. */
  readonly srq: string
  /** The command of the test. */
  readonly command: string
}

/** The settings of a test run. */
export interface RecordsTestRunOptions {
  /** The system version the run was made against. */
  readonly systemVersionId: string
  /** Which kind of tests ran. */
  readonly kindOfTest: "unit" | "deployment"
  /** The command that runs the tests of the system. */
  readonly command: string
  /** The folder the command runs in. */
  readonly cwd: string
  /** How long a run may take before it is stopped. */
  readonly timeoutSeconds: number
  /** The tests of the requirements, one command each. */
  readonly cases: readonly RecordsTestCase[]
  /** The clock — the test uses its own. */
  readonly now?: () => number
}

/** The name of the result of the run of the whole system. */
const WHOLE_RUN = "the tests of the system"

/** Build the report of a run out of its results. */
export function buildTestReport(options: {
  readonly systemVersionId: string
  readonly kindOfTest: "unit" | "deployment"
  readonly results: readonly RecordsTestResult[]
  readonly ranAt: string
  readonly command?: string
}): RecordsTestReportRecord {
  const content = {
    kind: "test-report" as const,
    schemaVersion: RECORDS_SCHEMA_VERSION,
    systemVersionId: options.systemVersionId,
    kindOfTest: options.kindOfTest,
    results: options.results,
    ranAt: options.ranAt,
    command: options.command,
  }
  const id = recordsContentId("test-report", recordsIdentityContent(content))
  return { ...content, id } as RecordsTestReportRecord
}

/**
 * Run the tests of a system and build the report of the run.
 *
 * The run of the whole system comes first, and every test of a requirement is a result
 * of its own. A run that was stopped is an error and never a pass.
 */
export async function runTestsForVersion(
  options: RecordsTestRunOptions,
): Promise<RecordsTestReportRecord> {
  const now = options.now ?? (() => Date.now())
  const results: RecordsTestResult[] = []

  const whole = await runTestCommand(options.command, options.cwd, options.timeoutSeconds)
  results.push({
    name: WHOLE_RUN,
    status: whole.status,
    ...(whole.output.trim() ? { detail: whole.output.trim().slice(-2000) } : {}),
  })

  for (const testCase of options.cases) {
    const outcome = await runTestCommand(testCase.command, options.cwd, options.timeoutSeconds)
    results.push({
      name: testCase.srq,
      status: outcome.status,
      ...(outcome.output.trim() ? { detail: outcome.output.trim().slice(-2000) } : {}),
    })
  }

  return buildTestReport({
    systemVersionId: options.systemVersionId,
    kindOfTest: options.kindOfTest,
    results,
    ranAt: new Date(now()).toISOString(),
    command: options.command,
  })
}
