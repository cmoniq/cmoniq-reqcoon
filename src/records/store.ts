import type { RecordsRecord, RecordsRecordKind } from "./model.js"

/**
 * The store of the records.
 *
 * The interface mirrors the store of `rattorney` — the same patterns on purpose — but it
 * talks to a database of its own. The two stores share no code at runtime.
 */

/** The health of the store of the records. */
export interface RecordsHealth {
  /** Whether the store can be used. */
  readonly ok: boolean
  /** What the store is. */
  readonly backend: string
  /** Where the store lives. */
  readonly endpoint?: string
  /** What is wrong, when something is. */
  readonly detail?: string
}

/** A stored record, with the revision the database gave it. */
export interface RecordsStoredRecord {
  /** The record as it is stored. */
  readonly value: RecordsRecord
  /** The revision of the document — the guard against a lost race. */
  readonly rev?: string
}

/** What a list asks for. */
export interface RecordsListFilter {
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
  /** Only the records of these systems — for a client that may read its own projects. */
  readonly systems?: readonly string[]
  /** Only the records of these system versions — for a client that may read its own projects. */
  readonly systemVersionIds?: readonly string[]
  /** Only the records of this system version — the reports and the release notes of a version. */
  readonly systemVersionId?: string
  /** Only the runs of this setup — the runs carry the setup they belong to. */
  readonly setupId?: string
  /** Only the events of this run — the events carry the run they belong to. */
  readonly runId?: string
  /** How many records the page may hold. */
  readonly limit: number
  /** Where the page starts. */
  readonly cursor?: string
}

/** One page of a list. */
export interface RecordsPage {
  /** The records of this page. */
  readonly records: readonly RecordsRecord[]
  /** Whether more records may follow — never false while records remain. */
  readonly hasMore: boolean
  /** Where the next page starts. */
  readonly nextCursor?: string
}

/**
 * The store of the records of Reqcoon.
 *
 * The service is the only one that uses it: no client gets the login of the database.
 */
export interface RecordsStore {
  /** Make the store ready to be used. */
  init(): Promise<void>
  /** The health of the store. */
  health(): Promise<RecordsHealth>
  /** Read one record by its id. */
  get(id: string): Promise<RecordsStoredRecord | undefined>
  /**
   * Write one record.
   *
   * With a revision the write is guarded: a document that changed in the meantime makes
   * the write fail with a conflict. Without one the record must not exist yet.
   */
  put(value: RecordsRecord, expectedRev?: string): Promise<RecordsStoredRecord>
  /** Read one page of a list. */
  list(filter: RecordsListFilter): Promise<RecordsPage>
}
