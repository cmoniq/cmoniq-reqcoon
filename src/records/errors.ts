import type { RecordsErrorKind } from "./protocol.js"

import { RecordsSnapshotError } from "./snapshot.js"
import { RecordsAccessConfigError } from "./access-config.js"

/**
 * The failures of the service of Reqcoon.
 *
 * Every class carries the kind of its failure, so that the HTTP face answers with the
 * status of that kind and the client reads the kind back. A failure never carries an
 * access: the logs and the errors name the record, the field and the reason — never the
 * token of the caller.
 */

/** One thing that is wrong with a record, named without naming the content. */
export interface RecordsIssue {
  /** The field that is wrong. */
  readonly field: string
  /** What was expected there. */
  readonly expected: string
}

/** The base of every failure of the service. */
export class RecordsError extends Error {
  /** The kind of the failure, which decides the status and how the client reads it. */
  readonly kind: RecordsErrorKind

  constructor(kind: RecordsErrorKind, message: string) {
    super(message)
    this.name = "RecordsError"
    this.kind = kind
  }
}

/** The database cannot be reached: the records are unavailable, never missing. */
export class RecordsUnavailableError extends RecordsError {
  constructor(message: string) {
    super("unavailable", message)
    this.name = "RecordsUnavailableError"
  }
}

/** Other content under the same id, or a write that lost the race. */
export class RecordsConflictError extends RecordsError {
  constructor(message: string) {
    super("conflict", message)
    this.name = "RecordsConflictError"
  }
}

/** The request is not understood, or a check refused the record. */
export class RecordsInvalidRequestError extends RecordsError {
  /** The things that are wrong with the request. */
  readonly issues: readonly RecordsIssue[]

  constructor(message: string, issues: readonly RecordsIssue[] = []) {
    super("invalid_request", message)
    this.name = "RecordsInvalidRequestError"
    this.issues = issues
  }
}

/** The client may not do this: the right of the table is missing. */
export class RecordsForbiddenError extends RecordsError {
  constructor(message: string) {
    super("forbidden", message)
    this.name = "RecordsForbiddenError"
  }
}

/**
 * The access of the caller is missing or wrong.
 *
 * It is not the same as a missing right: the client is not known at all, so the service
 * cannot say what it may do. The answer names neither the client nor the token.
 */
export class RecordsUnauthorizedError extends RecordsError {
  constructor(message: string) {
    super("unauthorized", message)
    this.name = "RecordsUnauthorizedError"
  }
}

/** The record does not exist. */
export class RecordsNotFoundError extends RecordsError {
  constructor(message: string) {
    super("not_found", message)
    this.name = "RecordsNotFoundError"
  }
}

/** The record or the protocol is newer than this package supports. */
export class RecordsSchemaVersionError extends RecordsError {
  constructor(message: string) {
    super("schema_version", message)
    this.name = "RecordsSchemaVersionError"
  }
}

/**
 * The peer does not offer what the caller needs.
 *
 * A peer that answers without the capability of the benchmark records is an older peer:
 * the reader fails closed, because a record that nobody can decode must not be written
 * to a reader that cannot read it. It is not an outage — an outage is a peer that cannot
 * be reached, and that is `RecordsUnavailableError`.
 */
export class RecordsCapabilityError extends RecordsError {
  constructor(message: string) {
    super("schema_version", message)
    this.name = "RecordsCapabilityError"
  }
}

/**
 * Whether an error is a refusal of the records and not a break of the tool.
 *
 * The service, the snapshot and the accesses refuse in their own words: a refusal has a
 * way out, a break does not.
 */
export function isRefusalOfRecords(error: unknown): boolean {
  return (
    error instanceof RecordsError ||
    error instanceof RecordsSnapshotError ||
    error instanceof RecordsAccessConfigError
  )
}
