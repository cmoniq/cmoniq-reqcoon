import type { RecordsIssue } from "./errors.js"
import { isRecordObject } from "./shape-helpers.js"
import {
  checkDigest,
  checkFields,
  checkLocalKey,
  checkSystemVersionId,
  checkText,
  checkTextOrNothing,
} from "./benchmark-fields.js"
import type {
  RecordsBenchmarkNamedVersion,
  RecordsBenchmarkRole,
  RecordsBenchmarkSettings,
} from "./benchmark-model.js"

/**
 * The settings of a run: the environment, the models and the parameters.
 *
 * The settings are the same in the setup of a benchmark and in the start of an attempt:
 * the setup names the settings the benchmark is made with, the start names the settings
 * the attempt really had.
 */

export function checkSettings(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkSettings | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "the settings of the run" })
    return undefined
  }
  const parts = ["runner", "ide", "imageDigest", "configDigest", "components", "roles", "parameters"]
  let complete = true
  for (const key of Object.keys(value)) {
    if (!parts.includes(key)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the settings" })
      complete = false
    }
  }
  for (const key of parts) {
    if (!(key in value)) {
      issues.push({ field: `${field}.${key}`, expected: "a field of the settings" })
      complete = false
    }
  }
  if (!complete) return undefined

  const runner = checkNamedVersion(value.runner, `${field}.runner`, issues)
  const ide = checkNamedVersion(value.ide, `${field}.ide`, issues)
  const imageDigest = checkDigest(value.imageDigest, `${field}.imageDigest`, issues)
  const configDigest = checkDigest(value.configDigest, `${field}.configDigest`, issues)

  const components: RecordsBenchmarkNamedVersion[] = []
  if (!Array.isArray(value.components)) {
    issues.push({ field: `${field}.components`, expected: "a list of components" })
  } else {
    for (const entry of value.components) {
      const component = checkNamedVersion(entry, `${field}.components`, issues)
      if (!component) continue
      components.push(component)
    }
  }

  const roles: RecordsBenchmarkRole[] = []
  if (!Array.isArray(value.roles)) {
    issues.push({ field: `${field}.roles`, expected: "a list of roles" })
  } else if (value.roles.length === 0) {
    issues.push({ field: `${field}.roles`, expected: "at least one role" })
  } else {
    for (const entry of value.roles) {
      if (!isRecordObject(entry)) {
        issues.push({ field: `${field}.roles`, expected: "a role with a provider and a model" })
        continue
      }
      const role = checkLocalKey(entry.role, `${field}.roles.role`, issues)
      const provider = checkLocalKey(entry.provider, `${field}.roles.provider`, issues)
      const model = checkText(entry.model, `${field}.roles.model`, issues)
      const reasoning = checkTextOrNothing(entry.reasoning, `${field}.roles.reasoning`, issues)
      if (!role || !provider || !model || reasoning === undefined) continue
      roles.push({ role, provider, model, reasoning })
    }
  }

  const parameters: { name: string; value: string }[] = []
  if (!Array.isArray(value.parameters)) {
    issues.push({ field: `${field}.parameters`, expected: "a list of parameters" })
  } else {
    for (const entry of value.parameters) {
      if (!isRecordObject(entry)) {
        issues.push({ field: `${field}.parameters`, expected: "a parameter with a name and a value" })
        continue
      }
      const name = checkText(entry.name, `${field}.parameters.name`, issues)
      const parameterValue = checkText(entry.value, `${field}.parameters.value`, issues)
      if (!name || !parameterValue) continue
      parameters.push({ name, value: parameterValue })
    }
  }

  if (!runner || !ide || !imageDigest || !configDigest) return undefined
  return { runner, ide, imageDigest, configDigest, components, roles, parameters }
}

/** Check a part of the environment that is named with its version. */
function checkNamedVersion(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): RecordsBenchmarkNamedVersion | undefined {
  if (!isRecordObject(value)) {
    issues.push({ field, expected: "a name and a version" })
    return undefined
  }
  for (const key of Object.keys(value)) {
    if (key !== "name" && key !== "version" && key !== "systemVersionId") {
      issues.push({ field: `${field}.${key}`, expected: "a field of the part" })
      return undefined
    }
  }
  const name = checkText(value.name, `${field}.name`, issues)
  const version = checkText(value.version, `${field}.version`, issues)
  const systemVersionId =
    value.systemVersionId === undefined
      ? undefined
      : checkSystemVersionId(value.systemVersionId, `${field}.systemVersionId`, issues)
  if (!name || !version || (value.systemVersionId !== undefined && !systemVersionId)) {
    return undefined
  }
  return {
    name,
    version,
    ...(systemVersionId !== undefined ? { systemVersionId } : {}),
  }
}
