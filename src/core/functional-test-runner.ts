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

/** Grace period (ms) after direct child exit for buffered stdio to drain before closing leaked handles. */
const STDIO_DRAIN_GRACE_MS = 250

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
    let exitGraceTimer: NodeJS.Timeout | undefined

    const useProcessGroup = process.platform !== "win32"
    // connection: outside — the test command of the project
    const child = spawn(command, {
      cwd,
      shell: true,
      detached: useProcessGroup,
      env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
    })

    const killProcessTree = (): void => {
      if (useProcessGroup && child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGKILL")
          return
        } catch {
          // Process group may already have exited; fall through to direct child kill.
        }
      }
      try {
        child.kill("SIGKILL")
      } catch {
        // Child already exited.
      }
    }

    const closeStdio = (): void => {
      child.stdout?.destroy()
      child.stderr?.destroy()
    }

    const collect = (chunk: Buffer): void => {
      output += chunk.toString("utf8")
    }
    child.stdout?.on("data", collect)
    child.stderr?.on("data", collect)

    const finish = (status: TestRunStatus, exitCode: number): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (exitGraceTimer !== undefined) clearTimeout(exitGraceTimer)
      resolve({ status, exitCode, durationMs: Date.now() - startedAt, output })
    }

    const settleFromCode = (code: number | null): void => {
      if (timedOut) {
        output += `\nthe test run was killed after ${timeoutSeconds}s\n`
        finish("error", -1)
        return
      }
      finish(code === 0 ? "passed" : "failed", code ?? -1)
    }

    const timer = setTimeout(() => {
      timedOut = true
      killProcessTree()
      closeStdio()
      output += `\nthe test run was killed after ${timeoutSeconds}s\n`
      finish("error", -1)
    }, Math.max(1, timeoutSeconds) * 1000)

    child.on("error", (err) => {
      output += `\n${err instanceof Error ? err.message : String(err)}\n`
      killProcessTree()
      closeStdio()
      finish("error", -1)
    })

    child.on("exit", (code) => {
      if (settled) return
      // A daemonized descendant (e.g. an SSH ControlPersist mux master) can inherit
      // stdout/stderr and block `close` indefinitely even after the test command exits.
      exitGraceTimer = setTimeout(() => {
        killProcessTree()
        closeStdio()
        settleFromCode(code)
      }, STDIO_DRAIN_GRACE_MS)
      exitGraceTimer.unref()
    })

    child.on("close", (code) => {
      settleFromCode(code)
    })
  })
}
