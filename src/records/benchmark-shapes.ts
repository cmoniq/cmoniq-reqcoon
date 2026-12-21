import type { RecordsIssue } from "./errors.js"
import { isRecordObject } from "./shape-helpers.js"
import {
  EXECUTION_KEY_PATTERN,
  checkCount,
  checkCountOrZero,
  checkDigest,
  checkFields,
  checkInstant,
  checkLimitOrNothing,
  checkLocalKey,
  checkRunId,
  checkSchemaVersion,
  checkSetupId,
  checkSystemVersionId,
  checkText,
  checkTextOrNothing,
  checkUniqueKeyList,
} from "./benchmark-fields.js"
import { checkExpectation, checkTask } from "./benchmark-parts.js"
import { checkSettings } from "./benchmark-settings.js"
import {
  checkAssessmentShape,
  checkEvidenceShape,
  checkResultShape,
  checkStartShape,
  checkUsageShape,
} from "./benchmark-attempt-shapes.js"
import { checkFinishShape } from "./benchmark-finish-shape.js"
import type {
  RecordsBenchmarkAssignment,
  RecordsBenchmarkEvent,
  RecordsBenchmarkExpectation,
  RecordsBenchmarkRunRecord,
  RecordsBenchmarkSetupRecord,
  RecordsBenchmarkTask,
} from "./benchmark-model.js"

/**
 * The shapes of the three kinds of a benchmark.
 *
 * The shape is the structure of the record: the fields it carries, their kinds and their
 * borders. It says nothing about the parent of a record, about the order of the events or
 * about the seal of a run — those are the rules of the lifecycle and they live in
 * `benchmark-rules.ts`.
 */

export function checkAssignment(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkAssignment | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "an assignment of the run" })
    return undefined
  }
  const fields = ["assignment", "taskId", "repetition"]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the assignment" })
      complete = false
    }
  }
  for (const key of fields) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the assignment" })
      complete = false
    }
  }
  if (!complete) return undefined
  const assignment = checkLocalKey(value.assignment, `${field}.assignment`, issues)
  const taskId = checkLocalKey(value.taskId, `${field}.taskId`, issues)
  const repetition = checkCount(value.repetition, `${field}.repetition`, issues)
  if (!assignment || !taskId || !repetition) return undefined
  return { assignment, taskId, repetition }
}

/** Check the shape of a benchmark setup. */
export function checkBenchmarkSetupShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsBenchmarkSetupRecord | undefined {
  const fields = [
    "schemaVersion",
    "kind",
    "systemVersionId",
    "at",
    "label",
    "previous",
    "tasks",
    "repetitions",
    "settings",
    "interaction",
    "activeLimitMs",
    "waitLimitMs",
    "expectations",
    "selection",
    "systemUnderTest",
    "baseline",
    "variables",
    "previousRun",
  ]
  const complete = checkFields(input, fields, issues)
  const schemaVersion = checkSchemaVersion(input.schemaVersion, "schemaVersion", issues)
  const systemVersionId = checkSystemVersionId(input.systemVersionId, "systemVersionId", issues)
  const at = checkInstant(input.at, "at", issues)
  const label = checkText(input.label, "label", issues)
  const previous = input.previous === null ? null : checkSetupId(input.previous, "previous", issues)
  const repetitions = checkCount(input.repetitions, "repetitions", issues)
  const settings = checkSettings(input.settings, "settings", issues)
  const interaction = checkText(input.interaction, "interaction", issues)
  const activeLimitMs = checkLimitOrNothing(input.activeLimitMs, "activeLimitMs", issues)
  const waitLimitMs = checkLimitOrNothing(input.waitLimitMs, "waitLimitMs", issues)
  const selection = checkText(input.selection, "selection", issues)
  const systemUnderTest = checkLocalKey(input.systemUnderTest, "systemUnderTest", issues)
  const baseline =
    input.baseline === "standard-agent" ||
    input.baseline === "full-cmoniq" ||
    input.baseline === "component-study"
      ? input.baseline
      : undefined
  if (!baseline) {
    issues.push({ field: "baseline", expected: "standard-agent, full-cmoniq or component-study" })
  }
  const previousRun = input.previousRun === null ? null : checkRunId(input.previousRun, "previousRun", issues)

  const tasks: RecordsBenchmarkTask[] = []
  let tasksOk = true
  if (!Array.isArray(input.tasks)) {
    issues.push({ field: "tasks", expected: "a list of tasks" })
    tasksOk = false
  } else if (input.tasks.length === 0) {
    issues.push({ field: "tasks", expected: "at least one task" })
    tasksOk = false
  } else {
    for (const entry of input.tasks) {
      const task = checkTask(entry, "tasks", issues)
      if (!task) {
        tasksOk = false
        continue
      }
      tasks.push(task)
    }
  }

  const expectations: RecordsBenchmarkExpectation[] = []
  let expectationsOk = true
  if (!Array.isArray(input.expectations)) {
    issues.push({ field: "expectations", expected: "a list of expectations" })
    expectationsOk = false
  } else {
    for (const entry of input.expectations) {
      const expectation = checkExpectation(entry, "expectations", issues)
      if (!expectation) {
        expectationsOk = false
        continue
      }
      expectations.push(expectation)
    }
  }

  const variables = checkUniqueKeyList(input.variables, "variables", issues)

  if (
    !complete ||
    schemaVersion === undefined ||
    !systemVersionId ||
    !at ||
    !label ||
    previous === undefined ||
    !repetitions ||
    !settings ||
    !interaction ||
    activeLimitMs === undefined ||
    waitLimitMs === undefined ||
    !selection ||
    !systemUnderTest ||
    !baseline ||
    !variables ||
    previousRun === undefined ||
    !tasksOk ||
    !expectationsOk
  ) {
    return undefined
  }
  return {
    schemaVersion,
    kind: "benchmark-setup",
    id: String(input.id),
    systemVersionId,
    at,
    label,
    previous,
    tasks,
    repetitions,
    settings,
    interaction,
    activeLimitMs,
    waitLimitMs,
    expectations,
    selection,
    systemUnderTest,
    baseline,
    variables,
    previousRun,
  }
}

/** Check the shape of a benchmark run. */
export function checkBenchmarkRunShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsBenchmarkRunRecord | undefined {
  const fields = [
    "schemaVersion",
    "kind",
    "systemVersionId",
    "at",
    "setupId",
    "executionKey",
    "assignments",
    "benchhoundVersion",
  ]
  const complete = checkFields(input, fields, issues)
  const schemaVersion = checkSchemaVersion(input.schemaVersion, "schemaVersion", issues)
  const systemVersionId = checkSystemVersionId(input.systemVersionId, "systemVersionId", issues)
  const at = checkInstant(input.at, "at", issues)
  const setupId = checkSetupId(input.setupId, "setupId", issues)
  const executionKey =
    typeof input.executionKey === "string" && EXECUTION_KEY_PATTERN.test(input.executionKey)
      ? input.executionKey
      : undefined
  if (!executionKey) {
    issues.push({ field: "executionKey", expected: "the key of an execution" })
  }
  const benchhoundVersion = checkText(input.benchhoundVersion, "benchhoundVersion", issues)

  const assignments: RecordsBenchmarkAssignment[] = []
  let assignmentsOk = true
  if (!Array.isArray(input.assignments)) {
    issues.push({ field: "assignments", expected: "a list of assignments" })
    assignmentsOk = false
  } else if (input.assignments.length === 0) {
    issues.push({ field: "assignments", expected: "at least one assignment" })
    assignmentsOk = false
  } else {
    for (const entry of input.assignments) {
      const assignment = checkAssignment(entry, "assignments", issues)
      if (!assignment) {
        assignmentsOk = false
        continue
      }
      assignments.push(assignment)
    }
  }

  if (
    !complete ||
    schemaVersion === undefined ||
    !systemVersionId ||
    !at ||
    !setupId ||
    !executionKey ||
    !benchhoundVersion ||
    !assignmentsOk
  ) {
    return undefined
  }
  return {
    schemaVersion,
    kind: "benchmark-run",
    id: String(input.id),
    systemVersionId,
    at,
    setupId,
    executionKey,
    assignments,
    benchhoundVersion,
  }
}

/** Check the shape of an event of a run. */
export function checkBenchmarkEventShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsBenchmarkEvent | undefined {
  switch (input.type) {
    case "start":
      return checkStartShape(input, issues)
    case "usage":
      return checkUsageShape(input, issues)
    case "result":
      return checkResultShape(input, issues)
    case "evidence":
      return checkEvidenceShape(input, issues)
    case "assessment":
      return checkAssessmentShape(input, issues)
    case "finish":
      return checkFinishShape(input, issues)
    default:
      issues.push({
        field: "type",
        expected: "start, usage, result, evidence, assessment or finish",
      })
      return undefined
  }
}
