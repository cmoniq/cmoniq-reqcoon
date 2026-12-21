import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import type { JudgedRelease, TestCaseResult, TestResultFile, TestRunStatus } from "./types.js"

/**
 * The recorded functional test run of one system.
 *
 * The file is written by `reqcoon test` and read by the alignment engine. It is a
 * record of what happened, not a claim: the engine only ever reads what a run wrote.
 */

export const TEST_RESULT_SCHEMA_VERSION = 1

/** Maximum length of the recorded output — the tail is what explains a failure. */
export const MAX_RECORDED_OUTPUT_CHARS = 8000

/**
 * Read the recorded test result of a system.
 *
 * `undefined` means "no run was ever recorded" — the honest answer for a project whose
 * tests were never run. A file that exists but cannot be read is an *error*, not a
 * missing run: the proof is unreadable, and that must not read like a passing proof.
 */
export function readTestResultFile(filePath: string | undefined, systemId: string): TestResultFile | undefined {
  if (!filePath || !existsSync(filePath)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<TestResultFile>
    const release = readRelease(parsed.release)
    return {
      schemaVersion:
        typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : TEST_RESULT_SCHEMA_VERSION,
      system: typeof parsed.system === "string" ? parsed.system : systemId,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      command: typeof parsed.command === "string" ? parsed.command : "",
      status: normaliseStatus(parsed.status),
      exitCode: typeof parsed.exitCode === "number" ? parsed.exitCode : -1,
      durationMs: typeof parsed.durationMs === "number" ? parsed.durationMs : 0,
      output: typeof parsed.output === "string" ? parsed.output : "",
      class: parsed.class === "deployment_test" ? "deployment_test" : "unit_test",
      ...(release ? { release } : {}),
      cases: Array.isArray(parsed.cases) ? parsed.cases.map(normaliseCase).filter((c) => c !== undefined) : [],
    }
  } catch (err) {
    return {
      schemaVersion: TEST_RESULT_SCHEMA_VERSION,
      system: systemId,
      generatedAt: "",
      command: "",
      status: "error",
      exitCode: -1,
      durationMs: 0,
      output: `the recorded test result could not be read: ${err instanceof Error ? err.message : String(err)}`,
      cases: [],
    }
  }
}

/** Write the recorded test result, through a temporary file, so an interrupted run leaves nothing half-written. */
export function writeTestResultFile(filePath: string, data: TestResultFile): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8")
  renameSync(tmp, filePath)
}

/** Keep the tail of the output: the failure is at the end, and the file stays small. */
export function tailOutput(text: string): string {
  if (text.length <= MAX_RECORDED_OUTPUT_CHARS) return text
  return `… ${text.slice(text.length - MAX_RECORDED_OUTPUT_CHARS)}`
}

function normaliseStatus(status: unknown): TestRunStatus {
  if (status === "passed" || status === "failed" || status === "error") return status
  return "error"
}

function normaliseCase(raw: unknown): TestCaseResult | undefined {
  const c = raw as Partial<TestCaseResult> | undefined
  if (!c || typeof c.srq !== "string" || !c.srq) return undefined
  return {
    srq: c.srq,
    status: c.status === "passed" ? "passed" : "failed",
    exitCode: typeof c.exitCode === "number" ? c.exitCode : -1,
    class: c.class === "deployment_test" ? "deployment_test" : "unit_test",
    ...(typeof c.detail === "string" && c.detail ? { detail: c.detail } : {}),
  }
}

/** Read the release a run was made against, if the file names one. */
function readRelease(raw: unknown): JudgedRelease | undefined {
  const r = raw as Partial<JudgedRelease> | undefined
  if (!r) return undefined
  const tag = typeof r.tag === "string" ? r.tag.trim() : ""
  const revision = typeof r.revision === "string" ? r.revision.trim() : ""
  if (!tag || !revision) return undefined
  return { tag, revision }
}
