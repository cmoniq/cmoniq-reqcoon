import type { RecordsIssue } from "./errors.js"
import { isFilledString, isRecordObject } from "./shape-helpers.js"
import { checkDigest, checkInstant, checkLocalKey } from "./benchmark-fields.js"
import {
  PROMPT_SEMVER_PATTERN,
  PROMPT_VERSION_ID_PATTERN,
  PROMPT_VERSION_SCHEMA_VERSION,
  promptTurnsHash,
} from "./prompt-model.js"
import type { RecordsPromptVersionRecord } from "./prompt-model.js"

/**
 * Shape validation for `prompt-version` records (SRQ-REQ-090).
 */

const REQUIRED_FIELDS = [
  "schemaVersion",
  "kind",
  "system",
  "promptId",
  "promptClass",
  "version",
  "profile",
  "ide",
  "turns",
  "contentHash",
  "previous",
  "createdAt",
] as const

const OPTIONAL_FIELDS = ["id", "expectedPromises", "toolVersions"] as const

const ALLOWED_FIELDS: ReadonlySet<string> = new Set([...REQUIRED_FIELDS, ...OPTIONAL_FIELDS])

/** Validate a `prompt-version` record identifier. */
export function checkPromptVersionId(
  value: unknown,
  field: string,
  issues: RecordsIssue[],
): string | undefined {
  if (typeof value !== "string" || !PROMPT_VERSION_ID_PATTERN.test(value)) {
    issues.push({ field, expected: "the id of a prompt version" })
    return undefined
  }
  return value
}

function checkTurns(value: unknown, issues: RecordsIssue[]): readonly string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push({ field: "turns", expected: "a non-empty list of prompt turns" })
    return undefined
  }
  const turns: string[] = []
  let ok = true
  for (const entry of value) {
    if (!isFilledString(entry)) {
      issues.push({ field: "turns[]", expected: "a non-empty string" })
      ok = false
      continue
    }
    turns.push(entry)
  }
  return ok ? turns : undefined
}

function checkOptionalPromises(
  value: unknown,
  issues: RecordsIssue[],
): readonly string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    issues.push({ field: "expectedPromises", expected: "a list of non-empty strings" })
    return undefined
  }
  const promises: string[] = []
  for (const entry of value) {
    if (!isFilledString(entry)) {
      issues.push({ field: "expectedPromises[]", expected: "a non-empty string" })
      return undefined
    }
    promises.push(entry)
  }
  return promises
}

function checkOptionalToolVersions(
  value: unknown,
  issues: RecordsIssue[],
): Readonly<Record<string, string>> | undefined {
  if (value === undefined) return undefined
  if (!isRecordObject(value)) {
    issues.push({ field: "toolVersions", expected: "an object mapping tool names to versions" })
    return undefined
  }
  const out: Record<string, string> = {}
  let ok = true
  for (const [tool, ver] of Object.entries(value)) {
    if (!isFilledString(tool) || !isFilledString(ver)) {
      issues.push({ field: `toolVersions.${tool}`, expected: "a non-empty version string" })
      ok = false
      continue
    }
    out[tool] = ver
  }
  return ok ? out : undefined
}

/** Check the shape and integrity of an incoming `prompt-version` record. */
export function checkPromptVersionShape(
  input: Record<string, unknown>,
  issues: RecordsIssue[],
): RecordsPromptVersionRecord | undefined {
  let complete = true
  for (const key of Object.keys(input)) {
    if (!ALLOWED_FIELDS.has(key)) {
      issues.push({ field: key, expected: "a field of a prompt-version record" })
      complete = false
    }
  }
  for (const key of REQUIRED_FIELDS) {
    if (!(key in input)) {
      issues.push({ field: key, expected: "a required field of a prompt-version record" })
      complete = false
    }
  }
  if (input.schemaVersion !== PROMPT_VERSION_SCHEMA_VERSION) {
    issues.push({
      field: "schemaVersion",
      expected: `schemaVersion ${PROMPT_VERSION_SCHEMA_VERSION}`,
    })
  }
  const system = checkLocalKey(input.system, "system", issues)
  const promptId = checkLocalKey(input.promptId, "promptId", issues)
  const promptClass = checkLocalKey(input.promptClass, "promptClass", issues)
  const profile = checkLocalKey(input.profile, "profile", issues)
  const ide = checkLocalKey(input.ide, "ide", issues)
  const version =
    typeof input.version === "string" && PROMPT_SEMVER_PATTERN.test(input.version)
      ? input.version
      : undefined
  if (!version) {
    issues.push({ field: "version", expected: "a SemVer version (for example 1.0.0)" })
  }
  const turns = checkTurns(input.turns, issues)
  const contentHash = checkDigest(input.contentHash, "contentHash", issues)
  if (turns && contentHash && contentHash !== promptTurnsHash(turns)) {
    issues.push({ field: "contentHash", expected: "the SHA-256 hash of canonicalJson(turns)" })
  }
  const previous =
    input.previous === null ? null : checkPromptVersionId(input.previous, "previous", issues)
  const createdAt = checkInstant(input.createdAt, "createdAt", issues)
  const expectedPromises = checkOptionalPromises(input.expectedPromises, issues)
  const toolVersions = checkOptionalToolVersions(input.toolVersions, issues)

  if (
    !complete ||
    input.schemaVersion !== PROMPT_VERSION_SCHEMA_VERSION ||
    !system ||
    !promptId ||
    !promptClass ||
    !version ||
    !profile ||
    !ide ||
    !turns ||
    !contentHash ||
    contentHash !== promptTurnsHash(turns) ||
    previous === undefined ||
    !createdAt ||
    (input.expectedPromises !== undefined && expectedPromises === undefined) ||
    (input.toolVersions !== undefined && toolVersions === undefined)
  ) {
    return undefined
  }

  return {
    schemaVersion: PROMPT_VERSION_SCHEMA_VERSION,
    kind: "prompt-version",
    id: String(input.id),
    system,
    promptId,
    promptClass,
    version,
    profile,
    ide,
    turns,
    contentHash,
    ...(expectedPromises !== undefined ? { expectedPromises } : {}),
    ...(toolVersions !== undefined ? { toolVersions } : {}),
    previous,
    createdAt,
  }
}
