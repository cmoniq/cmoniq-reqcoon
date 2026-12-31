/**
 * The arguments of the read-only bridge — the filters, the kinds of a file and the limits.
 *
 * The bridge answers with the arguments it was given: an argument that does not fit is
 * refused and named, never rounded into the bounds and never read as "there is nothing
 * more".
 */
import { BridgeAccessError } from "./bridge-access.js"
import { invalidLimitRefusal, unknownFileKindRefusal } from "./bridge-refusals.js"
import type { GapFilter } from "./records-answers.js"

/**
 * The filters that the gap list understands.
 *
 * The list is the one source of the values: the schema of the tool names them and the
 * bridge refuses every other value.
 */
export const GAP_FILTERS = [
  "all",
  "drifted",
  "not-audited",
  "outdated",
  "review-outdated",
] as const satisfies readonly GapFilter[]

/** The kinds of file or attached artefact that a requirement can claim. */
export const FILE_KINDS = ["implementation", "test", "document", "reference", "workflow"] as const

/** The kinds of file that the show answer may name, with the kind that shows every file. */
export const FILE_KINDS_WITH_ALL = ["all", ...FILE_KINDS] as const

/** The kinds of file that a requirement can claim. */
export type FileKind = (typeof FILE_KINDS)[number]

/** The kinds of file that the show answer may name. */
export type ShowFileKind = (typeof FILE_KINDS_WITH_ALL)[number]

/** The smallest number of entries that a limited answer may return. */
export const LIMIT_MINIMUM = 1

/** The largest number of gaps that the gap list may return. */
export const LIMIT_MAXIMUM_GAPS = 500

/** The number of gaps that the gap list returns when the caller names no limit. */
export const LIMIT_DEFAULT_GAPS = 50

/** The largest number of matches that the search may return. */
export const LIMIT_MAXIMUM_SEARCH = 200

/** The number of matches that the search returns when the caller names no limit. */
export const LIMIT_DEFAULT_SEARCH = 40

/**
 * Tells whether a value is one of the values that an argument may take.
 *
 * The check is the one place where the values of an argument are compared, so the bridge
 * and the server of the bridge refuse the same value for the same reason.
 */
export function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && values.some((known) => known === value)
}

/**
 * The limit of a limited answer, as the caller named it.
 *
 * A limit that is no whole number within the bounds of the answer is refused and not
 * rounded into them: a silently shortened answer reads as "there is nothing more".
 */
function limitOf(limit: number | undefined, maximum: number, fallback: number): number {
  if (limit === undefined) return fallback
  if (!Number.isInteger(limit) || limit < LIMIT_MINIMUM || limit > maximum) {
    throw new BridgeAccessError(
      "INVALID_ARGUMENT",
      invalidLimitRefusal(limit, LIMIT_MINIMUM, maximum),
    )
  }
  return limit
}

/** The limit of the gap list, as the caller named it. */
export function gapsLimitOf(limit: number | undefined): number {
  return limitOf(limit, LIMIT_MAXIMUM_GAPS, LIMIT_DEFAULT_GAPS)
}

/** The limit of the search, as the caller named it. */
export function searchLimitOf(limit: number | undefined): number {
  return limitOf(limit, LIMIT_MAXIMUM_SEARCH, LIMIT_DEFAULT_SEARCH)
}

/**
 * The kind of a file that a requirement may claim.
 *
 * A kind that the bridge does not know is refused: a filter that matches nothing would
 * answer with an empty list, and the caller would read it as "this requirement claims no
 * file".
 */
export function fileKindOf(kind: string): FileKind {
  if (!isOneOf(kind, FILE_KINDS)) {
    throw new BridgeAccessError("INVALID_ARGUMENT", unknownFileKindRefusal(kind, FILE_KINDS))
  }
  return kind
}

/**
 * The kind of a file that the show answer returns.
 *
 * The kind "all" asks for every file of the requirement; every other kind asks for the
 * files of that kind alone.
 */
export function showFileKindOf(files: string | undefined): ShowFileKind {
  if (files === undefined) return "all"
  if (!isOneOf(files, FILE_KINDS_WITH_ALL)) {
    throw new BridgeAccessError(
      "INVALID_ARGUMENT",
      unknownFileKindRefusal(files, FILE_KINDS_WITH_ALL),
    )
  }
  return files
}
