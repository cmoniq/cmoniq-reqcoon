import {
  RECORDS_ERROR_KINDS,
  RECORDS_PROTOCOL_VERSION,
  BENCHMARK_RECORDS_CAPABILITY,
  PROMPT_VERSIONS_CAPABILITY,
  recordsOperationPath,
} from "./protocol.js"
import type { RecordsErrorKind, RecordsOperation } from "./protocol.js"
import {
  RecordsCapabilityError,
  RecordsConflictError,
  RecordsError,
  RecordsForbiddenError,
  RecordsInvalidRequestError,
  RecordsNotFoundError,
  RecordsSchemaVersionError,
  RecordsUnauthorizedError,
  RecordsUnavailableError,
} from "./errors.js"
import type { RecordsIssue } from "./errors.js"
import { RECORDS_VERSION_HEADER } from "./http-service.js"
import type { RecordsHealth, RecordsPage } from "./store.js"
import type { RecordsListRequest } from "./list-request.js"
import type { RecordsPutResult, RecordsServiceVersion } from "./service.js"
import {
  benchmarkListRequest,
  matchesBenchmarkRequest,
  projectBenchmarkRecords,
  supportsBenchmarkRecords,
} from "./benchmark-reads.js"
import type { BenchmarkReadRequest, BenchmarkRecordsPage } from "./benchmark-reads.js"
import { expectedRecordId, type RecordsRecord, type RecordsRecordContent } from "./model.js"
import { supportsPromptVersions } from "./prompt-model.js"
import { offlineStore, queueRecord, readPendingRecords } from "./offline-cache.js"
import { optionalLogger } from "../logging/logger.js"
import { traceHeaders } from "../logging/trace.js"
import type { CachedReqcoonStore } from "../store/sync.js"

/**
 * The client of the service of the records.
 *
 * The clients — the Cockpit, the command line, the agents — reach the records only
 * through the service; none of them gets the login of the database. The client turns the
 * answer of the service back into the interface, so that a caller of the client never
 * has to know the transport.
 */

/** How long a call to the service may take before it is given up on. */
const DEFAULT_TIMEOUT_MS = 30_000

/** The settings of the client. */
export interface RecordsClientOptions {
  /** Where the service listens. */
  readonly endpoint: string
  /** The access of this client. */
  readonly access: string
  /** The fetch to use — the test uses its own. */
  readonly fetchImpl?: typeof fetch
  /** How long a call may take. */
  readonly timeoutMs?: number
  /** The local cache that takes a record while the service cannot be reached. */
  readonly cache?: CachedReqcoonStore
  /** The workspace of the local cache — the working directory without a cache. */
  readonly workspaceRoot?: string
}

/** What a delivery of a record answered. */
export type RecordsPutOutcome = "stored" | "unchanged" | "queued"

/** The answer of a delivery of a record to the service. */
export interface RecordsDelivery {
  /** What happened with the record. */
  readonly outcome: RecordsPutOutcome
  /** The record as it is stored — or as it waits in the outbox. */
  readonly record: RecordsRecord
}

/** Whether an error is an abort or timeout raised while reading an HTTP response body. */
function isAbortOrTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  const name = (error as { name?: unknown }).name
  if (name === "TimeoutError" || name === "AbortError") return true
  const code = (error as { code?: unknown }).code
  return code === "ABORT_ERR" || code === "UND_ERR_ABORTED" || code === "UND_ERR_BODY_TIMEOUT"
}

/** Whether a fetch error is a closed/reset pooled keep-alive socket safe to retry once. */
function isStaleSocketError(error: unknown): boolean {
  const codeOf = (value: unknown): string | undefined => {
    if (typeof value !== "object" || value === null) return undefined
    const code = (value as { code?: unknown }).code
    return typeof code === "string" ? code : undefined
  }
  const code =
    codeOf(error) ??
    codeOf((error as { cause?: unknown } | null)?.cause)
  return code === "UND_ERR_SOCKET" || code === "ECONNRESET" || code === "EPIPE"
}

/** Turn the kind of a failure back into the failure it belongs to. */
function toError(kind: RecordsErrorKind, message: string, issues: readonly RecordsIssue[]): RecordsError {
  switch (kind) {
    case "invalid_request":
      return new RecordsInvalidRequestError(message, issues)
    case "unauthorized":
      return new RecordsUnauthorizedError(message)
    case "forbidden":
      return new RecordsForbiddenError(message)
    case "not_found":
      return new RecordsNotFoundError(message)
    case "conflict":
      return new RecordsConflictError(message)
    case "schema_version":
      return new RecordsSchemaVersionError(message)
    case "unavailable":
      return new RecordsUnavailableError(message)
    case "internal":
      return new RecordsError("internal", message)
  }
}

/** The client of the service of the records. */
export class RecordsClient {
  private readonly endpoint: string
  private readonly access: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly workspaceRoot?: string
  private cache?: CachedReqcoonStore
  private benchmarkRecords?: boolean
  private promptVersions?: boolean

  constructor(options: RecordsClientOptions) {
    this.endpoint = options.endpoint.replace(/\/+$/, "")
    this.access = options.access
    this.fetchImpl =
      // connection: outside — the service of reqcoon itself
      options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.cache = options.cache
    this.workspaceRoot = options.workspaceRoot
  }

  /**
   * Call one operation of the service and hand back its value.
   *
   * The call is a boundary: it is written into the archive of the run as one line that names
   * the operation and the service, and the trace of the caller travels with it, so that the
   * line of the service carries the trace of the call.
   */
  private async call<T>(operation: RecordsOperation, body: unknown): Promise<T> {
    const boundary = optionalLogger()?.outcomeLine("records", ["operation", "endpoint"])
    boundary?.set({ operation, endpoint: this.endpoint })
    try {
      const value = await this.ask<T>(operation, body)
      boundary?.end("answered", {
        message: `the call ${operation} to the service of the records was answered`,
      })
      return value
    } catch (error) {
      const cause = error instanceof Error ? error : new Error(String(error))
      const refused = !(cause instanceof RecordsUnavailableError)
      boundary?.end(refused ? "refused" : "failed", {
        level: "ERROR",
        message: `the call ${operation} to the service of the records was ${refused ? "refused" : "not answered"}`,
        err: cause,
      })
      throw cause
    }
  }

  /** The call of the operation, without the line of the boundary. */
  private async ask<T>(operation: RecordsOperation, body: unknown): Promise<T> {
    let signal = AbortSignal.timeout(this.timeoutMs)
    const send = (): Promise<Response> => {
      signal = AbortSignal.timeout(this.timeoutMs)
      // connection: outside — the service of reqcoon itself
      return this.fetchImpl(`${this.endpoint}${recordsOperationPath(operation)}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.access}`,
          "content-type": "application/json",
          accept: "application/json",
          [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION),
          ...traceHeaders(),
        },
        body: JSON.stringify(body ?? {}),
        signal,
      })
    }
    let response: Response
    try {
      response = await send()
    } catch (error) {
      // Retry once on a stale closed keep-alive socket (every operation is idempotent).
      if (!isStaleSocketError(error)) {
        throw new RecordsUnavailableError("the service of the records could not be reached")
      }
      try {
        response = await send()
      } catch {
        throw new RecordsUnavailableError("the service of the records could not be reached")
      }
    }

    let answer:
      | { ok?: boolean; value?: unknown; error?: { kind?: string; message?: string; issues?: unknown } }
      | undefined
    try {
      answer = (await response.json()) as
        | { ok?: boolean; value?: unknown; error?: { kind?: string; message?: string; issues?: unknown } }
        | undefined
    } catch (error) {
      if (signal.aborted || isAbortOrTimeoutError(error)) {
        throw new RecordsUnavailableError("the service of the records timed out while answering")
      }
      answer = undefined
    }

    if (!answer || answer.ok !== true) {
      const kind = answer?.error?.kind
      const message = answer?.error?.message ?? "the service could not answer the call"
      const issues = Array.isArray(answer?.error?.issues)
        ? (answer?.error?.issues as RecordsIssue[])
        : []
      if (kind && (RECORDS_ERROR_KINDS as readonly string[]).includes(kind)) {
        throw toError(kind as RecordsErrorKind, message, issues)
      }
      throw new RecordsError("internal", message)
    }

    return answer.value as T
  }

  /** The health of the store behind the service. */
  async health(): Promise<RecordsHealth> {
    return await this.call<RecordsHealth>("health", {})
  }

  /** The version of the interface the service speaks. */
  async version(): Promise<RecordsServiceVersion> {
    return await this.call<RecordsServiceVersion>("version", {})
  }

  /**
   * Read one page of the benchmark records.
   *
   * The capability comes first: a peer that does not name `benchmarkRecordsV1` is an
   * older peer, and the reader fails closed instead of reading records that nobody can
   * decode. A peer that cannot be reached is an outage, and that is another failure
   * again — the two are never the same answer.
   *
   * Every record of the page carries the way it reached the store: a record the service
   * holds is confirmed, and a record that waits in the durable outbox of this checkout is
   * provisional (SRQ-REQ-084).
   */
  async listBenchmarkRecords(request: BenchmarkReadRequest = {}): Promise<BenchmarkRecordsPage> {
    await this.requireBenchmarkRecords()
    const pending = this.pendingBenchmarkRecords(request)
    try {
      const page = await this.call<RecordsPage>("listRecords", benchmarkListRequest(request))
      return projectBenchmarkRecords(page, request, pending)
    } catch (error) {
      // The parent of the filter may still be on its way: the service does not know it
      // yet, and it refuses to answer a page of nothing. The records that wait are the
      // answer, and every one of them is provisional.
      if (!(error instanceof RecordsNotFoundError)) throw error
      if (!this.pendingParent(request)) throw error
      return projectBenchmarkRecords({ records: [], hasMore: false }, request, pending)
    }
  }

  /** Whether the parent that the request names is still on its way. */
  private pendingParent(request: BenchmarkReadRequest): boolean {
    if (!this.cache) return false
    const waiting = readPendingRecords(this.cache)
    if (request.setupId !== undefined) {
      return waiting.some(
        (record) => record.kind === "benchmark-setup" && record.id === request.setupId,
      )
    }
    if (request.runId !== undefined) {
      return waiting.some(
        (record) => record.kind === "benchmark-run" && record.id === request.runId,
      )
    }
    return false
  }

  /** The peer must name the capability of the benchmark records. */
  private async requireBenchmarkRecords(): Promise<void> {
    if (this.benchmarkRecords === undefined) {
      this.benchmarkRecords = supportsBenchmarkRecords(await this.version())
    }
    if (!this.benchmarkRecords) {
      throw new RecordsCapabilityError(
        `the peer does not offer ${BENCHMARK_RECORDS_CAPABILITY}, so it cannot serve the benchmark records`,
      )
    }
  }

  /** The peer must name `promptVersionsV1` before serving `prompt-version` queries. */
  private async requirePromptVersions(): Promise<void> {
    if (this.promptVersions === undefined) {
      this.promptVersions = supportsPromptVersions(await this.version())
    }
    if (!this.promptVersions) {
      throw new RecordsCapabilityError(
        `the peer does not offer ${PROMPT_VERSIONS_CAPABILITY}, so it cannot serve prompt versions`,
      )
    }
  }

  /** Read one page of `prompt-version` records, failing closed on older peers. */
  async listPromptVersions(request: Omit<RecordsListRequest, "kind"> = {}): Promise<RecordsPage> {
    await this.requirePromptVersions()
    return await this.call<RecordsPage>("listRecords", { ...request, kind: "prompt-version" })
  }

  /** The records that wait for the service — every one of them is provisional. */
  private pendingBenchmarkRecords(request: BenchmarkReadRequest): readonly RecordsRecord[] {
    if (!this.cache) return []
    return readPendingRecords(this.cache).filter((record) =>
      matchesBenchmarkRequest(record, request),
    )
  }

  /**
   * Store one record.
   *
   * While the service cannot be reached the record waits in the durable outbox of this
   * checkout: the work continues while the service is away, and the record is replayed
   * when the service returns (D61, `docs/offline-mode.md`).
   */
  async putRecord(record: unknown): Promise<RecordsDelivery> {
    try {
      const result = await this.call<RecordsPutResult>("putRecord", record)
      return { outcome: result.outcome, record: result.record }
    } catch (error) {
      if (!(error instanceof RecordsUnavailableError)) throw error
      return { outcome: "queued", record: this.queueLocally(record) }
    }
  }

  /**
   * Put a record into the local outbox of this checkout.
   *
   * The id of a record is the hash of its content, so a record that arrives without an id
   * is given the id the service would give it — the queue must hold the same record the
   * service would have stored.
   */
  private queueLocally(record: unknown): RecordsRecord {
    const queued = this.localRecord(record)
    if (!this.cache) {
      this.cache = offlineStore(
        this.workspaceRoot ? { workspaceRoot: this.workspaceRoot } : {},
      )
    }
    queueRecord(this.cache, queued)
    return queued
  }

  /** The record as the queue holds it: with the id the service would give it. */
  private localRecord(record: unknown): RecordsRecord {
    if (typeof record !== "object" || record === null) {
      throw new RecordsInvalidRequestError("the record is not an object")
    }
    const candidate = record as { id?: unknown; kind?: unknown }
    if (typeof candidate.id === "string" && candidate.id.length > 0) {
      return record as RecordsRecord
    }
    if (typeof candidate.kind !== "string") {
      throw new RecordsInvalidRequestError("the record has no kind, so it cannot be queued")
    }
    const id = expectedRecordId(record as RecordsRecordContent)
    return { ...(record as Record<string, unknown>), id } as unknown as RecordsRecord
  }

  /** Read one record by its id. */
  async getRecord(id: string): Promise<RecordsRecord> {
    return await this.call<RecordsRecord>("getRecord", { id })
  }

  /** Read one page of a list. */
  async listRecords(request: RecordsListRequest = {}): Promise<RecordsPage> {
    return await this.call<RecordsPage>("listRecords", request)
  }
}
