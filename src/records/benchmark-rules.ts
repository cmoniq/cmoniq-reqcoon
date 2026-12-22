import { checkRecordsRead } from "./access.js"
import type { RecordsAccess } from "./access.js"
import type { RecordsBenchmarkRecord, RecordsBenchmarkRunRecord, RecordsBenchmarkSetupRecord } from "./benchmark-model.js"
import { checkEvent } from "./benchmark-event-rules.js"
import { checkVersion, refused } from "./benchmark-verdict.js"
import type { BenchmarkRecordReader, BenchmarkVerdict } from "./benchmark-verdict.js"

/**
 * The rules of the lifecycle of a benchmark.
 *
 * The shape of a record says that it is well formed; these rules say that it may be
 * stored: that its parent is there, that its version is one the writer may use, that the
 * events of a run come in the order of the run, that a key of the run is claimed once and
 * that a run that is sealed takes no more events.
 *
 * A refused record is not stored. The verdict names the kind of the refusal — a delivery
 * that is not understood, a delivery of another project and a delivery that contradicts
 * one that is stored are three different things — and the field that is wrong.
 */

/**
 * Check a benchmark record against the rules of its lifecycle.
 *
 * The rules of the kind decide: a setup is judged by its links, a run by its assignments
 * and an event by the run it belongs to.
 */
export async function checkBenchmarkRecord(
  record: RecordsBenchmarkRecord,
  reader: BenchmarkRecordReader,
  access: RecordsAccess,
): Promise<BenchmarkVerdict> {
  if (record.kind === "benchmark-setup") return await checkSetup(record, reader, access)
  if (record.kind === "benchmark-run") return await checkRun(record, reader, access)
  return await checkEvent(record, reader, access)
}

async function checkSetup(
  setup: RecordsBenchmarkSetupRecord,
  reader: BenchmarkRecordReader,
  access: RecordsAccess,
): Promise<BenchmarkVerdict> {
  const version = await checkVersion(setup.systemVersionId, reader, access)
  if (!version.ok) return version

  if (setup.previous !== null) {
    const previous = await reader.read(setup.previous)
    if (!previous || previous.kind !== "benchmark-setup") {
      return refused("invalid_request", "previous", "a setup that is stored")
    }
  }
  if (setup.previousRun !== null) {
    const previousRun = await reader.read(setup.previousRun)
    if (!previousRun || previousRun.kind !== "benchmark-run") {
      return refused("invalid_request", "previousRun", "a run that is stored")
    }
  }

  const taskIds = new Set<string>()
  for (const task of setup.tasks) {
    if (taskIds.has(task.taskId)) {
      return refused("invalid_request", "tasks", "every task of the setup once")
    }
    taskIds.add(task.taskId)
    if (task.promptVersionId !== undefined) {
      const prompt = await reader.read(task.promptVersionId)
      if (!prompt || prompt.kind !== "prompt-version") {
        return refused("invalid_request", "tasks.promptVersionId", "a prompt version that is stored")
      }
      const right = checkRecordsRead(access, prompt.system)
      if (!right.ok) {
        return refused(
          "forbidden",
          "tasks.promptVersionId",
          "a prompt version of a system the client may read",
        )
      }
    }
  }

  for (const part of [setup.settings.runner, setup.settings.ide, ...setup.settings.components]) {
    if (part.systemVersionId === undefined) continue
    const partVersion = await checkVersion(part.systemVersionId, reader, access)
    if (!partVersion.ok) return partVersion
  }

  for (const expectation of setup.expectations) {
    const source = await checkVersion(expectation.source.systemVersionId, reader, access)
    if (!source.ok) return source
  }
  return { ok: true }
}

/** Check the run of a benchmark: its setup, its assignments and its execution. */
async function checkRun(
  run: RecordsBenchmarkRunRecord,
  reader: BenchmarkRecordReader,
  access: RecordsAccess,
): Promise<BenchmarkVerdict> {
  const stored = await reader.read(run.setupId)
  if (!stored || stored.kind !== "benchmark-setup") {
    return refused("invalid_request", "setupId", "a setup that is stored")
  }
  const setup = stored
  const version = await checkVersion(run.systemVersionId, reader, access)
  if (!version.ok) return version
  const setupVersion = await checkVersion(setup.systemVersionId, reader, access)
  if (!setupVersion.ok) return setupVersion

  const assignments = checkAssignments(run, setup)
  if (!assignments.ok) return assignments

  const runs = await reader.readAll("benchmark-run")
  for (const other of runs) {
    if (other.kind !== "benchmark-run" || other.id === run.id) continue
    if (other.executionKey === run.executionKey) {
      return refused("conflict", "executionKey", "an execution key that no other run uses")
    }
  }
  return { ok: true }
}

/**
 * Check the assignments of a run against the tasks of its setup.
 *
 * The contract enumerates exactly one assignment per task and repetition, starting at 1:
 * a run that leaves a repetition out would compare nothing, and a run that names a task
 * the setup does not have would measure something else.
 */
function checkAssignments(
  run: RecordsBenchmarkRunRecord,
  setup: RecordsBenchmarkSetupRecord,
): BenchmarkVerdict {
  const ids = new Set<string>()
  const pairs = new Set<string>()
  for (const assignment of run.assignments) {
    if (ids.has(assignment.assignment)) {
      return refused("invalid_request", "assignments", "every assignment of the run once")
    }
    ids.add(assignment.assignment)
    const task = setup.tasks.find((candidate) => candidate.taskId === assignment.taskId)
    if (!task) {
      return refused("invalid_request", "assignments", "a task of the setup")
    }
    if (assignment.repetition > setup.repetitions) {
      return refused("invalid_request", "assignments", "a repetition of the setup")
    }
    pairs.add(`${assignment.taskId}#${assignment.repetition}`)
  }
  for (const task of setup.tasks) {
    for (let repetition = 1; repetition <= setup.repetitions; repetition += 1) {
      if (!pairs.has(`${task.taskId}#${repetition}`)) {
        return refused("invalid_request", "assignments", "one assignment per task and repetition")
      }
    }
  }
  return { ok: true }
}
