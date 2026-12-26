import { resolve } from "node:path"
import type { SystemManifest } from "../core/types.js"
import { printResult } from "../logging/output.js"
import { CommandError, text } from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import type { RecordsPutOutcome } from "./client.js"
import { resolveCommitSha } from "./git.js"
import {
  recordsContentId,
  sortCommits,
  type RecordsTestReportRecord,
  type RecordsTestResult,
} from "./model.js"
import { writeRecordsRecord } from "./records-connection.js"
import { noTestsRefusal, testReportUsageRefusal } from "./records-refusals.js"
import type { RecordsRepositoryRef } from "./snapshot.js"
import { buildTestReport, runTestsForVersion } from "./version-test-report.js"

/**
 * CLI handler for `reqcoon-records test` (SRQ-REQ-065).
 *
 * Supports two modes:
 * 1. Execution mode (no `--status`): executes `manifest.tests.command` (and any per-SRQ
 *    cases) via `runTestsForVersion` and stores the resulting `test-report`.
 * 2. Record-outcome mode (`--status passed|failed|error`): records the verdict of an
 *    already-executed CI or landing test run without running the suite a second time.
 *
 * Writes through `writeRecordsRecord` so online delivery, offline outbox fallback
 * (SRQ-REQ-064), and local `.reqcoon/records.db` storage (SRQ-REQ-080) all work uniformly.
 */

const WHOLE_RUN_RESULT_NAME = "the tests of the system"
const VALID_TEST_STATUSES = new Set<RecordsTestResult["status"]>(["passed", "failed", "error"])
const VALID_TEST_KINDS = new Set<RecordsTestReportRecord["kindOfTest"]>(["unit", "deployment"])

/** Compute the exact `system-version` record ID matching `buildSystemVersionSnapshot`. */
export function resolveTestVersionId(
  system: string,
  repositories: readonly RecordsRepositoryRef[],
  manifestRepository?: RecordsRepositoryRef,
): string {
  const allRepos = manifestRepository ? [...repositories, manifestRepository] : [...repositories]
  const commits = sortCommits(
    allRepos.map((repository) => ({
      repository: repository.name,
      commit: resolveCommitSha(repository.path, repository.commit ?? "HEAD"),
    })),
  )
  return recordsContentId("system-version", { system, commits })
}

/** Validate and parse `--status` when recording an externally executed test run. */
function parseRecordedStatus(raw: string): RecordsTestResult["status"] {
  if (VALID_TEST_STATUSES.has(raw as RecordsTestResult["status"])) {
    return raw as RecordsTestResult["status"]
  }
  throw new CommandError(
    [
      `REFUSED: reqcoon-records test received invalid --status "${raw}".`,
      "  Expected one of: passed, failed, error.",
      "  Run: reqcoon-records test --system <id> --workspace <dir> --status passed",
    ].join("\n"),
  )
}

/** Validate and parse `--kind` (`unit` or `deployment`). */
function parseTestKind(
  raw: string | undefined,
  manifest: SystemManifest,
): RecordsTestReportRecord["kindOfTest"] {
  if (raw === undefined) {
    return manifest.tests?.class === "deployment_test" ? "deployment" : "unit"
  }
  if (VALID_TEST_KINDS.has(raw as RecordsTestReportRecord["kindOfTest"])) {
    return raw as RecordsTestReportRecord["kindOfTest"]
  }
  throw new CommandError(
    [
      `REFUSED: reqcoon-records test received invalid --kind "${raw}".`,
      "  Expected one of: unit, deployment.",
      "  Run: reqcoon-records test --system <id> --workspace <dir> --kind unit --status passed",
    ].join("\n"),
  )
}

/** Format the delivery status line consistently with `commandSnapshot`. */
function deliveryLine(outcome: RecordsPutOutcome, stored: string, already: string): string {
  if (outcome === "queued") {
    return "the record waits in the local outbox until the service of the records is back"
  }
  return outcome === "stored" ? stored : already
}

/** Run or record a `test-report` for one system version. */
export async function runTestReportCommand(
  args: Arguments,
  deps: {
    readonly findManifest: (workspaceRoot: string, system: string) => SystemManifest
    readonly repositoriesOf: (
      manifest: SystemManifest,
      args: Arguments,
    ) => {
      readonly repositories: readonly RecordsRepositoryRef[]
      readonly manifestRepository?: RecordsRepositoryRef
    }
  },
): Promise<void> {
  const system = text(args, "system")
  const workspace = text(args, "workspace")
  if (!system || !workspace) {
    throw new CommandError(testReportUsageRefusal())
  }
  const workspaceRoot = resolve(workspace)
  const manifest = deps.findManifest(workspaceRoot, system)
  const { repositories, manifestRepository } = deps.repositoriesOf(manifest, args)
  const versionId = resolveTestVersionId(system, repositories, manifestRepository)
  const recordedStatusRaw = text(args, "status")
  const kindOfTest = parseTestKind(text(args, "kind"), manifest)

  let report: RecordsTestReportRecord
  if (recordedStatusRaw !== undefined) {
    const status = parseRecordedStatus(recordedStatusRaw)
    const command = text(args, "command") ?? manifest.tests?.command
    const detail = text(args, "detail")
    report = buildTestReport({
      systemVersionId: versionId,
      kindOfTest,
      results: [
        {
          name: WHOLE_RUN_RESULT_NAME,
          status,
          ...(detail && detail.trim() ? { detail: detail.trim().slice(-2000) } : {}),
        },
      ],
      ranAt: new Date().toISOString(),
      ...(command ? { command } : {}),
    })
  } else {
    const tests = manifest.tests
    if (!tests) {
      throw new CommandError(noTestsRefusal(system))
    }
    report = await runTestsForVersion({
      systemVersionId: versionId,
      kindOfTest,
      command: tests.command,
      cwd: tests.cwd,
      timeoutSeconds: tests.timeoutSeconds,
      cases: tests.cases.map((testCase) => ({ srq: testCase.srq, command: testCase.command })),
    })
  }

  const failed = report.results.filter((result) => result.status !== "passed").length
  printResult(`the run of ${system} has ${report.results.length} results, ${failed} not passed`)
  if (args["dry-run"] === true) {
    printResult(JSON.stringify(report, null, 2))
    return
  }
  const endpoint = text(args, "url")
  const written = await writeRecordsRecord("recorder", report, { workspaceRoot, endpoint })
  printResult(deliveryLine(written.outcome, "the test report is stored", "the report was already stored"))
}
