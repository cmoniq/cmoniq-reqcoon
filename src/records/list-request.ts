import { RecordsInvalidRequestError } from "./errors.js"
import { RECORDS_RECORD_KINDS } from "./model.js"
import type { RecordsRecordKind } from "./model.js"
import { DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT } from "./protocol.js"

/** What a client asks for when it wants a list. */
export interface RecordsListRequest {
  /** Only the records of this kind. */
  readonly kind?: RecordsRecordKind
  /** Only the records of this system. */
  readonly system?: string
  /** Only the system versions with this canonical release name. */
  readonly name?: string
  /** Only the prompt versions with this prompt identifier. */
  readonly promptId?: string
  /** Only the prompt versions with this SemVer version. */
  readonly version?: string
  /** Only the prompt versions with this profile. */
  readonly profile?: string
  /** Only the prompt versions targeting this IDE. */
  readonly ide?: string
  /** Only the records of this system version — its reports and its release notes. */
  readonly systemVersionId?: string
  /** Only the runs of this setup — the runs carry the setup they belong to. */
  readonly setupId?: string
  /** Only the events of this run — the events carry the run they belong to. */
  readonly runId?: string
  /** How many records the page may hold. */
  readonly limit?: number
  /** Where the page starts. */
  readonly cursor?: string
  /**
   * System versions without their snapshots — for a client that reads single snapshots with
   * `getRecord`. The snapshots are nearly everything that the system versions weigh.
   */
  readonly withoutSnapshots?: boolean
}

/** Check what a client asks for, and answer with the size of the page. */
export function checkedListLimit(request: RecordsListRequest): number {
  const limit = request.limit ?? DEFAULT_LIST_LIMIT
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RecordsInvalidRequestError(`the limit of a page is a whole number from 1`)
  }
  if (limit > MAX_LIST_LIMIT) {
    throw new RecordsInvalidRequestError(`the limit of a page is at most ${MAX_LIST_LIMIT}`)
  }
  if (request.kind !== undefined && !RECORDS_RECORD_KINDS.includes(request.kind)) {
    throw new RecordsInvalidRequestError(
      `the kind is one of ${RECORDS_RECORD_KINDS.join(", ")}`,
    )
  }
  for (const [label, value] of [
    ["cursor", request.cursor],
    ["setupId", request.setupId],
    ["runId", request.runId],
    ["name", request.name],
    ["promptId", request.promptId],
    ["version", request.version],
    ["profile", request.profile],
    ["ide", request.ide],
  ] as const) {
    if (value !== undefined && value.trim().length === 0) {
      throw new RecordsInvalidRequestError(`the ${label} filter of a page is not empty`)
    }
  }
  if (request.withoutSnapshots !== undefined && typeof request.withoutSnapshots !== "boolean") {
    throw new RecordsInvalidRequestError("withoutSnapshots is true or false")
  }
  if (request.withoutSnapshots && request.kind !== "system-version") {
    throw new RecordsInvalidRequestError(
      "withoutSnapshots belongs to a list of the kind system-version, the only kind with a snapshot",
    )
  }
  return limit
}
