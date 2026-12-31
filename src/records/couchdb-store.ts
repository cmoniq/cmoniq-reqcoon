import type { RecordsRecord } from "./model.js"
import { RecordsConflictError, RecordsError, RecordsUnavailableError } from "./errors.js"
import { matchesFilter } from "./list-filter.js"
import type { RecordsHealth, RecordsListFilter, RecordsPage, RecordsStore, RecordsStoredRecord } from "./store.js"

/**
 * The store of the records, on a CouchDB of its own.
 *
 * The database of `rattorney` is not reachable from here: this store has its own
 * endpoint, its own database and its own login, and it shares no code with the store of
 * the attorney at runtime.
 */

/** How many documents the store reads at once when it looks for a page. */
const BATCH_SIZE = 100

/** How long a call to the database may take before it is given up on. */
const DEFAULT_TIMEOUT_MS = 30_000

/**
 * The database of the records of Reqcoon.
 *
 * It is its own database: the one of `rattorney` holds the request records and is not
 * reachable from here.
 */
export const RECORDS_DATABASE_NAME = "reqcoon_records"

/** The settings of the store. */
export interface CouchdbRecordsStoreOptions {
  /** Where the database lives, for example `http://127.0.0.1:5984`. */
  readonly endpoint: string
  /** The database of Reqcoon. */
  readonly database?: string
  /** The user of the database. */
  readonly username: string
  /** The password of the database. */
  readonly couchdbPassword: string
  /** The fetch to use — the test uses its own to break a connection. */
  readonly fetchImpl?: typeof fetch
  /** How long a call may take. */
  readonly timeoutMs?: number
}

/** Remove the fields the database adds to a document. */
function stripMetaFields(document: Record<string, unknown>): Record<string, unknown> {
  const { _id, _rev, ...rest } = document
  void _id
  void _rev
  return rest
}

/** The store of the records, on a CouchDB. */
export class CouchdbRecordsStore implements RecordsStore {
  private readonly endpoint: string
  private readonly database: string
  private readonly authorization: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number

  constructor(options: CouchdbRecordsStoreOptions) {
    this.endpoint = options.endpoint.replace(/\/+$/, "")
    this.database = options.database ?? RECORDS_DATABASE_NAME
    this.authorization = `Basic ${Buffer.from(`${options.username}:${options.couchdbPassword}`, "utf8").toString("base64")}`
    this.fetchImpl =
      // connection: outside — CouchDB
      options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  }

  /** Call the database, and turn a broken connection into an unavailable store. */
  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {
      authorization: this.authorization,
      accept: "application/json",
    }
    const init: RequestInit = { method, headers, signal: AbortSignal.timeout(this.timeoutMs) }
    if (body !== undefined) {
      headers["content-type"] = "application/json"
      init.body = JSON.stringify(body)
    }
    try {
      // connection: outside — CouchDB
      return await this.fetchImpl(`${this.endpoint}${path}`, init)
    } catch {
      throw new RecordsUnavailableError(`the database at ${this.endpoint} could not be reached`)
    }
  }

  /** Turn an answer of the database into the failure that belongs to it. */
  private failure(response: Response, message: string): RecordsError {
    if (response.status === 401 || response.status === 403) {
      return new RecordsUnavailableError(`${message}: the database refused the login`)
    }
    if (response.status === 404) {
      return new RecordsUnavailableError(`${message}: the database does not exist`)
    }
    if (response.status === 409) {
      return new RecordsConflictError(message)
    }
    if (response.status >= 500) {
      return new RecordsUnavailableError(`${message}: the database answered with ${response.status}`)
    }
    return new RecordsError("internal", `${message}: the database answered with ${response.status}`)
  }

  /** Create the database of Reqcoon, when it is not there yet. */
  async init(): Promise<void> {
    const response = await this.send("PUT", `/${encodeURIComponent(this.database)}`)
    if (response.status === 201 || response.status === 202 || response.status === 412) return
    throw this.failure(response, "the database of the records could not be created")
  }

  /** The health of the store: a store that cannot be reached is not healthy, but it is not an error either. */
  async health(): Promise<RecordsHealth> {
    try {
      const response = await this.send("GET", `/${encodeURIComponent(this.database)}`)
      if (response.ok) return { ok: true, backend: "couchdb", endpoint: this.endpoint }
      return {
        ok: false,
        backend: "couchdb",
        endpoint: this.endpoint,
        detail: `the database answered with ${response.status}`,
      }
    } catch {
      return {
        ok: false,
        backend: "couchdb",
        endpoint: this.endpoint,
        detail: "the database could not be reached",
      }
    }
  }

  /** Read the JSON body of a database response, turning aborts/timeouts into unavailability. */
  private async readJson<T>(response: Response): Promise<T> {
    try {
      return (await response.json()) as T
    } catch (error) {
      const nameOf = (v: unknown): unknown =>
        typeof v === "object" && v !== null ? (v as { name?: unknown }).name : undefined
      const name = nameOf(error) ?? nameOf((error as { cause?: unknown } | null)?.cause)
      if (name === "TimeoutError" || name === "AbortError") {
        throw new RecordsUnavailableError(`the database at ${this.endpoint} timed out while answering`)
      }
      throw error
    }
  }

  /** Read one record by its id. */
  async get(id: string): Promise<RecordsStoredRecord | undefined> {
    const response = await this.send(
      "GET",
      `/${encodeURIComponent(this.database)}/${encodeURIComponent(id)}`,
    )
    if (response.status === 404) return undefined
    if (!response.ok) throw this.failure(response, `the record ${id} could not be read`)
    const document = await this.readJson<Record<string, unknown>>(response)
    return {
      value: stripMetaFields(document) as unknown as RecordsRecord,
      rev: typeof document._rev === "string" ? document._rev : undefined,
    }
  }

  /** Write one record, guarded by the revision when there is one. */
  async put(value: RecordsRecord, expectedRev?: string): Promise<RecordsStoredRecord> {
    const body: Record<string, unknown> = { ...value }
    if (expectedRev !== undefined) body._rev = expectedRev
    const response = await this.send(
      "PUT",
      `/${encodeURIComponent(this.database)}/${encodeURIComponent(value.id)}`,
      body,
    )
    if (response.status === 409) {
      throw new RecordsConflictError(`the record ${value.id} was changed by another writer`)
    }
    if (!response.ok) throw this.failure(response, `the record ${value.id} could not be written`)
    const answer = await this.readJson<{ rev?: unknown }>(response)
    return {
      value,
      rev: typeof answer.rev === "string" ? answer.rev : undefined,
    }
  }

  /** Read the documents after the cursor, bounded to one kind prefix when asked. */
  private async fetchBatch(
    cursor: string | undefined,
    kind?: RecordsRecord["kind"],
  ): Promise<RecordsStoredRecord[]> {
    const query = new URLSearchParams({
      include_docs: "true",
      limit: String(BATCH_SIZE),
    })
    if (kind !== undefined) {
      const prefix = `${kind}:`
      const upper = `${prefix}\ufff0`
      if (cursor !== undefined && cursor > upper) return []
      query.set("endkey", JSON.stringify(upper))
      if (cursor !== undefined && cursor >= prefix) {
        query.set("startkey", JSON.stringify(cursor))
        query.set("skip", "1")
      } else {
        query.set("startkey", JSON.stringify(prefix))
      }
    } else if (cursor !== undefined) {
      query.set("startkey", JSON.stringify(cursor))
      query.set("skip", "1")
    }
    const response = await this.send(
      "GET",
      `/${encodeURIComponent(this.database)}/_all_docs?${query.toString()}`,
    )
    if (!response.ok) throw this.failure(response, "the records could not be listed")
    const answer = await this.readJson<{ rows?: { id?: unknown; doc?: unknown }[] }>(response)
    const rows = answer.rows ?? []
    const documents: RecordsStoredRecord[] = []
    for (const row of rows) {
      if (typeof row.doc !== "object" || row.doc === null) continue
      const document = row.doc as Record<string, unknown>
      documents.push({
        value: stripMetaFields(document) as unknown as RecordsRecord,
        rev: typeof document._rev === "string" ? document._rev : undefined,
      })
    }
    return documents
  }

  /**
   * Read one page of a list.
   *
   * The documents come in the order of their ids, and the page is filled from as many
   * batches as it takes: a page that is full is never the last page while more records
   * match, so a client that walks the pages misses nothing.
   */
  async list(filter: RecordsListFilter): Promise<RecordsPage> {
    const records: RecordsRecord[] = []
    let scanCursor = filter.cursor
    let hasMore = false
    for (;;) {
      const batch = await this.fetchBatch(scanCursor, filter.kind)
      if (batch.length === 0) break
      let filled = false
      for (const document of batch) {
        if (!matchesFilter(document.value, filter)) continue
        if (records.length >= filter.limit) {
          hasMore = true
          filled = true
          break
        }
        records.push(document.value)
      }
      if (filled) break
      if (batch.length < BATCH_SIZE) break
      scanCursor = batch[batch.length - 1].value.id
    }
    const last = records.length > 0 ? records[records.length - 1].id : undefined
    return { records, hasMore, nextCursor: last }
  }
}
