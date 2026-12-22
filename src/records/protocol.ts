/**
 * The versioned interface between the service of Reqcoon and its clients.
 *
 * The service and its clients are released apart, so the interface carries a version: a
 * call that speaks a version the service does not know is refused (`schema_version`)
 * instead of being answered in a way the client would misread.
 *
 * The operations and the failure kinds live in this one file, so that the client and the
 * service cannot drift apart: an operation that exists on one side only is a call that
 * fails at runtime, and that failure looks like an outage.
 */

/** The version of the interface that this package speaks. */
export const RECORDS_PROTOCOL_VERSION = 1

/** The operations of the service. */
export const RECORDS_OPERATIONS = [
  "health",
  "version",
  "putRecord",
  "getRecord",
  "listRecords",
] as const

/** One operation of the service. */
export type RecordsOperation = (typeof RECORDS_OPERATIONS)[number]

/** The kinds of failure the service answers with. */
export const RECORDS_ERROR_KINDS = [
  "invalid_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "conflict",
  "schema_version",
  "unavailable",
  "internal",
] as const

/** One kind of failure. */
export type RecordsErrorKind = (typeof RECORDS_ERROR_KINDS)[number]

/**
 * The capability that names the read side of the benchmark records.
 *
 * The service names it in the answer of `version` — and only when it can read the
 * benchmark records. A client that needs them asks for the capability first: a peer that
 * does not name it is an older peer, and that is an incompatibility, never an outage
 * (SRQ-REQ-084).
 */
export const BENCHMARK_RECORDS_CAPABILITY = "benchmarkRecordsV1"

/**
 * The capability that names immutable `prompt-version` records and filtered prompt queries.
 *
 * Clients requiring prompt versions check for this capability first and fail closed with
 * `schema_version` when talking to an older peer (SRQ-REQ-090).
 */
export const PROMPT_VERSIONS_CAPABILITY = "promptVersionsV1"

/**
 * The HTTP status of every kind of failure.
 *
 * The kind decides how the client reads the answer: a conflict is a refusal the caller
 * can act on, an outage is not. The status alone would not carry that distinction.
 */
export const RECORDS_ERROR_STATUS: Readonly<Record<RecordsErrorKind, number>> = {
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  schema_version: 422,
  unavailable: 503,
  internal: 500,
}

/** The largest record the service accepts, in bytes. */
export const MAX_RECORD_BYTES = 1024 * 1024

/**
 * The largest benchmark record the service accepts, in bytes.
 *
 * A benchmark record carries the tasks of a setup and the settings of a run, so it is
 * bigger than the records of the other kinds. The contract of benchhound allows the limit
 * to be lifted for its records; the large content itself stays outside — an artefact is
 * named by its hash.
 */
export const MAX_BENCHMARK_RECORD_BYTES = 8 * 1024 * 1024

/**
 * The largest request body the service accepts, in bytes.
 *
 * A body carries one record, so the body has to hold the largest record the service
 * accepts.
 */
export const MAX_REQUEST_BYTES = MAX_BENCHMARK_RECORD_BYTES

/** The largest page of a list. */
export const MAX_LIST_LIMIT = 200

/** The page of a list that a client gets when it asks for no size. */
export const DEFAULT_LIST_LIMIT = 50

/** The path of the operation of a call, relative to the base path of the service. */
export function recordsOperationPath(operation: RecordsOperation): string {
  return `/records/${operation}`
}
