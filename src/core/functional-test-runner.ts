import { spawn } from "node:child_process"
import type { TestRunStatus } from "./types.js"

/**
 * Runs the functional test command of a project.
 *
 * The runner is deliberately dumb: it starts the command, waits for it, and reports
 * what happened. It never interprets the output — a suite that fails says so through
 * its exit code, and the engine decides what that means for an alignment.
 */

export interface TestRunOutcome {
  readonly status: TestRunStatus
  readonly exitCode: number
  readonly durationMs: number
  readonly output: string
}

/** Run `command` in `cwd` and report its outcome. */
export function runTestCommand(
  command: string,
  cwd: string,
  timeoutSeconds: number,
): Promise<TestRunOutcome> {
  return new Promise<TestRunOutcome>((resolve) => {
    const startedAt = Date.now()
    let output = ""
    let timedOut = false
    let settled = false

    const child = spawn(command, {
      cwd,
      shell: true,
      env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
    })

    const timer = setTimeout(() => {
      timedOut = true
      child.kill("SIGKILL")
    }, Math.max(1, timeoutSeconds) * 1000)

    const collect = (chunk: Buffer): void => {
      output += chunk.toString("utf8")
    }
    child.stdout?.on("data", collect)
    child.stderr?.on("data", collect)

    const finish = (status: TestRunStatus, exitCode: number): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ status, exitCode, durationMs: Date.now() - startedAt, output })
    }

    child.on("error", (err) => {
      output += `\n${err instanceof Error ? err.message : String(err)}\n`
      finish("error", -1)
    })

    child.on("close", (code) => {
      if (timedOut) {
        output += `\nthe test run was killed after ${timeoutSeconds}s\n`
        finish("error", -1)
        return
      }
      finish(code === 0 ? "passed" : "failed", code ?? -1)
    })
  })
}
