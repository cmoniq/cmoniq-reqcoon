import { execFileSync, spawn, spawnSync } from "node:child_process"
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { connectTo } from "@cmoniq/cmoniq-logging"

/**
 * Serialized, coalescing background runner for post-landing audit planning (SRQ-HRN-111).
 *
 * One detached worker per repository drains coalesced commit ranges sequentially instead
 * of spawning one `reqoncile plan-audits` process per project on every landing.
 */

const STATE_LOCK_NAME = "reqcoon-landing-audits.state.lock"
const QUEUE_FILE_NAME = "reqcoon-landing-audits.queue.json"
const WORKER_FILE_NAME = "reqcoon-landing-audits.worker.json"
const STATE_LOCK_STALE_MS = 10_000
const STATE_LOCK_RETRY_MS = 15
const STATE_LOCK_MAX_ATTEMPTS = 250
/** Hard outer cap (ms) on one `records-cli test` subprocess so a wedged suite cannot stall the queue. */
const TEST_RECORD_SUBPROCESS_TIMEOUT_MS = 10 * 60 * 1000
/** Hard outer cap (ms) on one `reqoncile plan-audits` subprocess so a wedged planner cannot stall the queue. */
const PLAN_AUDITS_SUBPROCESS_TIMEOUT_MS = 10 * 60 * 1000

export interface LandingAuditJob {
  readonly from: string
  readonly to: string
  readonly auditor: string
  readonly workspaceRoot: string
  /** Whether to run `reqoncile plan-audits` (defaults to true for backwards compatibility). */
  readonly runAudits?: boolean
  /** Projects whose `tests.command` should be recorded as `test-report` records for `to`. */
  readonly testReportProjects?: readonly string[]
  /** Explicit project IDs for external-repository landings (scoped `--project <id>` calls). */
  readonly auditProjects?: readonly string[]
}

export interface LandingAuditScheduleResult {
  readonly status: "started" | "coalesced"
  readonly spawned: number
}

interface WorkerRecord {
  readonly pid: number
  readonly startedAt: string
}

/** Check whether an OS process id is currently alive. */
function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM"
  }
}

/** Pause synchronously for a brief backoff without spinning the CPU. */
function sleepSync(ms: number): void {
  const sab = new SharedArrayBuffer(4)
  Atomics.wait(new Int32Array(sab), 0, 0, ms)
}

/** Resolve a repository-scoped directory shared across linked worktrees for audit locks. */
export function resolveLandingAuditStateDir(repoRoot: string, workspaceRoot: string): string {
  try {
    const out = execFileSync("git", ["-C", repoRoot, "rev-parse", "--git-common-dir"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
    if (out) {
      const dir = resolve(repoRoot, out)
      mkdirSync(dir, { recursive: true })
      return dir
    }
  } catch {
    // Fall back to the workspace `.reqcoon` directory when outside a Git checkout.
  }
  const fallback = join(workspaceRoot, ".reqcoon")
  mkdirSync(fallback, { recursive: true })
  return fallback
}

/** Guard short reads/writes of the queue and worker record with a stale-safe lock file. */
function withStateLock<T>(stateDir: string, fn: () => T): T {
  mkdirSync(stateDir, { recursive: true })
  const lockPath = join(stateDir, STATE_LOCK_NAME)
  for (let attempt = 0; attempt < STATE_LOCK_MAX_ATTEMPTS; attempt += 1) {
    try {
      const fd = openSync(lockPath, "wx")
      try {
        writeFileSync(fd, `${process.pid}\n`, "utf8")
      } finally {
        closeSync(fd)
      }
      try {
        return fn()
      } finally {
        rmSync(lockPath, { force: true })
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err
      if (isStaleStateLock(lockPath)) {
        rmSync(lockPath, { force: true })
        continue
      }
      sleepSync(STATE_LOCK_RETRY_MS)
    }
  }
  throw new Error(`Timed out waiting for landing-audit state lock at ${lockPath}`)
}

function isStaleStateLock(lockPath: string): boolean {
  try {
    const pid = Number(readFileSync(lockPath, "utf8").trim())
    if (Number.isInteger(pid) && pid > 0 && !isPidAlive(pid)) return true
    const ageMs = Date.now() - statSync(lockPath).mtimeMs
    return ageMs > STATE_LOCK_STALE_MS
  } catch {
    return true
  }
}

function readJsonFile<T>(filePath: string): T | undefined {
  if (!existsSync(filePath)) return undefined
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T
  } catch {
    return undefined
  }
}

/**
 * Queue one workspace-wide audit planning range and spawn a single detached worker if
 * none is already draining this repository's queue.
 */
export function scheduleLandingAuditJob(input: {
  readonly stateDir: string
  readonly workspaceRoot: string
  readonly auditor: string
  readonly base: string
  readonly commit: string
  readonly runAudits?: boolean
  readonly testReportProjects?: readonly string[]
  readonly auditProjects?: readonly string[]
}): LandingAuditScheduleResult {
  const queuePath = join(input.stateDir, QUEUE_FILE_NAME)
  const workerPath = join(input.stateDir, WORKER_FILE_NAME)

  return withStateLock(input.stateDir, () => {
    const existing = readJsonFile<LandingAuditJob>(queuePath)
    const mergedProjects = [
      ...new Set([...(existing?.testReportProjects ?? []), ...(input.testReportProjects ?? [])]),
    ]
    const mergedAuditProjects = [
      ...new Set([...(existing?.auditProjects ?? []), ...(input.auditProjects ?? [])]),
    ]
    const nextJob: LandingAuditJob = {
      from: existing?.from || input.base,
      to: input.commit,
      auditor: input.auditor,
      workspaceRoot: input.workspaceRoot,
      runAudits: (existing?.runAudits ?? false) || (input.runAudits ?? true),
      ...(mergedProjects.length > 0 ? { testReportProjects: mergedProjects } : {}),
      ...(mergedAuditProjects.length > 0 ? { auditProjects: mergedAuditProjects } : {}),
    }
    writeFileSync(queuePath, `${JSON.stringify(nextJob)}\n`, "utf8")

    const activeWorker = readJsonFile<WorkerRecord>(workerPath)
    if (activeWorker && isPidAlive(activeWorker.pid)) {
      return { status: "coalesced", spawned: 0 }
    }

    const workerScript = fileURLToPath(new URL("./landing-audits-worker.js", import.meta.url))
    // connection: outside — a worker of reqcoon itself
    const child = spawn(process.execPath, [workerScript, input.stateDir], {
      detached: true,
      stdio: "ignore",
      cwd: input.workspaceRoot,
    })
    if (child.pid !== undefined) {
      const record: WorkerRecord = { pid: child.pid, startedAt: new Date().toISOString() }
      writeFileSync(workerPath, `${JSON.stringify(record)}\n`, "utf8")
    }
    child.unref()
    return { status: "started", spawned: 1 }
  })
}

/** Record the test report of one project with the command line of reqcoon itself. */
function recordTestReport(job: LandingAuditJob, projectId: string, recordsCli: string): void {
  // connection: outside — the command line of reqcoon itself
  spawnSync(
    process.execPath,
    [recordsCli, "test", "--system", projectId, "--workspace", job.workspaceRoot, "--commit", job.to],
    { cwd: job.workspaceRoot, stdio: "ignore", timeout: TEST_RECORD_SUBPROCESS_TIMEOUT_MS, killSignal: "SIGKILL" },
  )
}

/** Drain queued workspace audit jobs serially until no coalesced range remains. */
export function drainLandingAuditQueue(stateDir: string): void {
  const queuePath = join(stateDir, QUEUE_FILE_NAME)
  const workerPath = join(stateDir, WORKER_FILE_NAME)

  const takeNext = (): LandingAuditJob | undefined =>
    withStateLock(stateDir, () => {
      const job = readJsonFile<LandingAuditJob>(queuePath)
      if (!job) {
        const record = readJsonFile<WorkerRecord>(workerPath)
        if (!record || record.pid === process.pid || !isPidAlive(record.pid)) {
          rmSync(workerPath, { force: true })
        }
        return undefined
      }
      rmSync(queuePath, { force: true })
      return job
    })

  try {
    for (;;) {
      const job = takeNext()
      if (!job) return
      const recordsCli = fileURLToPath(new URL("./records-cli.js", import.meta.url))
      for (const projectId of job.testReportProjects ?? []) {
        recordTestReport(job, projectId, recordsCli)
      }
      if (job.runAudits !== false) {
        connectTo("reqoncile", "cli")
        if (job.auditProjects && job.auditProjects.length > 0) {
          for (const projectId of job.auditProjects) {
            spawnSync(
              process.execPath,
              [
                job.auditor,
                "plan-audits",
                "--from",
                job.from,
                "--to",
                job.to,
                "--project",
                projectId,
                "--root",
                job.workspaceRoot,
                "--plan-batch",
              ],
              {
                cwd: job.workspaceRoot,
                stdio: "ignore",
                timeout: PLAN_AUDITS_SUBPROCESS_TIMEOUT_MS,
                killSignal: "SIGKILL",
              },
            )
          }
        } else {
          spawnSync(
            process.execPath,
            [
              job.auditor,
              "plan-audits",
              "--from",
              job.from,
              "--to",
              job.to,
              "--root",
              job.workspaceRoot,
              "--plan-batch",
            ],
            {
              cwd: job.workspaceRoot,
              stdio: "ignore",
              timeout: PLAN_AUDITS_SUBPROCESS_TIMEOUT_MS,
              killSignal: "SIGKILL",
            },
          )
        }
      }
    }
  } finally {
    withStateLock(stateDir, () => {
      const record = readJsonFile<WorkerRecord>(workerPath)
      if (record && record.pid === process.pid) {
        rmSync(workerPath, { force: true })
      }
    })
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isEntrypoint) {
  const stateDir = process.argv[2]
  if (stateDir) drainLandingAuditQueue(stateDir)
}
