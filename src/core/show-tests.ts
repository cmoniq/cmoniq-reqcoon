import { readTestResultFile } from "./functional-test-results.js"
import type { RequirementTestsInfo } from "./query-types.js"
import type { EvaluatedSrqNode, SrqTestStatus, SystemAlignmentReport, SystemManifest } from "./types.js"

/**
 * The proof of the requirements of a show: the tests they name and the last run.
 *
 * It lives in a module of its own, because the proof is a concern of its own — the show
 * names what a requirement is, and this says whether it is proved.
 */
export function buildTestsInfo(
  sys: SystemAlignmentReport,
  manifest: SystemManifest | undefined,
  srqs: readonly EvaluatedSrqNode[],
): RequirementTestsInfo {
  const fileMap = new Map<string, boolean>()
  for (const srq of srqs) {
    for (const t of srq.tests) fileMap.set(t.path, t.exists)
  }
  const linkedTestFiles = [...fileMap.entries()].map(([path, exists]) => ({ path, exists }))
  const srqIdSet = new Set(srqs.map((s) => s.id))
  const caseCommands = (manifest?.tests?.cases ?? [])
    .filter((c) => srqIdSet.has(c.srq))
    .map((c) => ({ srq: c.srq, command: c.command }))

  const testResult = manifest ? readTestResultFile(manifest.paths.testResults, sys.id) : undefined
  const matchingCases = testResult ? testResult.cases.filter((c) => srqIdSet.has(c.srq)) : []

  const testStatus: SrqTestStatus | SystemAlignmentReport["testStatus"] =
    srqs.length === 1 ? srqs[0]!.testStatus : sys.testStatus

  return {
    testStatus,
    linkedTestFiles,
    ...(manifest?.tests?.command ? { projectCommand: manifest.tests.command } : {}),
    ...(manifest?.tests?.cwd ? { projectCwd: manifest.tests.cwd } : {}),
    caseCommands,
    ...(testResult
      ? {
          lastRun: {
            generatedAt: testResult.generatedAt,
            status: testResult.status,
            exitCode: testResult.exitCode,
            durationMs: testResult.durationMs,
            cases: matchingCases,
            ...(testResult.status !== "passed" && testResult.output
              ? { outputTail: testResult.output.slice(-600) }
              : {}),
          },
        }
      : {}),
  }
}
