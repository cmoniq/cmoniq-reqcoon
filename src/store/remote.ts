import type { RecordCollection } from "./offline/outbox.js"
import { optionalLogger } from "../logging/logger.js"
import { traceHeaders } from "../logging/trace.js"

/** A record returned by or written to the remote Reqcoon HTTP service (D61). */
export interface RemoteRecord<T = unknown> {
  readonly id: string
  readonly rev?: string
  readonly value: T
}

/** Raised when the remote Reqcoon service cannot be reached or returns 5xx. */
export class StoreUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "StoreUnavailableError"
  }
}

/** Raised when a guarded mutable write (`If-Match`) conflicts with the remote server's current revision. */
export class ConflictError extends Error {
  constructor(
    message: string,
    readonly details: { readonly boardRev?: string; readonly boardValue?: unknown } = {},
  ) {
    super(message)
    this.name = "ConflictError"
  }
}

export interface RemoteReqcoonStoreOptions {
  readonly baseUrl: string
  readonly token?: string
  readonly timeoutMs?: number
}

/**
 * HTTP client for the remote D61 Reqcoon record service.
 *
 * Protocol:
 * - `GET /healthz`
 * - `GET /api/records/:collection` → `{ records: RemoteRecord[] }`
 * - `PUT /api/records/:collection/:id` (optional `If-Match`) → `RemoteRecord` (or `409 Conflict`)
 */
export class RemoteReqcoonStore {
  private readonly baseUrl: string
  private readonly bearerToken?: string
  private readonly timeoutMs: number

  constructor(options: RemoteReqcoonStoreOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "")
    this.bearerToken = options.token
    this.timeoutMs = options.timeoutMs ?? 2_000
  }

  get url(): string {
    return this.baseUrl
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      Accept: "application/json",
      ...(this.bearerToken ? { Authorization: `Bearer ${this.bearerToken}` } : {}),
      ...extra,
    }
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const boundary = optionalLogger()?.outcomeLine("board", ["method", "path"])
    boundary?.set({ method: init.method ?? "GET", path })
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      // connection: outside — the service of reqcoon itself
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: this.headers({
          ...traceHeaders(),
          ...((init.headers as Record<string, string> | undefined) ?? {}),
        }),
      })
      if (response.status >= 500) {
        const failure = new StoreUnavailableError(`Reqcoon service returned ${response.status} on ${path}`)
        boundary?.end("failed", {
          level: "ERROR",
          message: `the remote service answered the call ${path} with ${response.status}`,
          err: failure,
        })
        throw failure
      }
      boundary?.end("answered", { message: `the remote service answered the call ${path}` })
      return response
    } catch (err) {
      if (err instanceof StoreUnavailableError || err instanceof ConflictError) throw err
      const failure = new StoreUnavailableError(
        `Reqcoon service unreachable at ${this.baseUrl}: ${err instanceof Error ? err.message : String(err)}`,
      )
      boundary?.end("failed", {
        level: "ERROR",
        message: `the remote service could not be reached for the call ${path}`,
        err: failure,
      })
      throw failure
    } finally {
      clearTimeout(timer)
    }
  }

  async isReachable(): Promise<boolean> {
    try {
      const res = await this.request("/healthz")
      return res.ok
    } catch {
      return false
    }
  }

  async listRecords<T = unknown>(collection: RecordCollection): Promise<RemoteRecord<T>[]> {
    const res = await this.request(`/api/records/${encodeURIComponent(collection)}`)
    if (!res.ok) {
      throw new StoreUnavailableError(`Reqcoon service rejected list(${collection}) with ${res.status}`)
    }
    const body = (await res.json()) as { records?: RemoteRecord<T>[] }
    return Array.isArray(body.records) ? body.records : []
  }

  async putRecord<T = unknown>(
    collection: RecordCollection,
    id: string,
    value: T,
    options: { ifMatch?: string } = {},
  ): Promise<RemoteRecord<T>> {
    const res = await this.request(
      `/api/records/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(options.ifMatch ? { "If-Match": options.ifMatch } : {}),
        },
        body: JSON.stringify({ id, value }),
      },
    )
    if (res.status === 409) {
      let body: { boardRev?: string; boardValue?: unknown; reason?: string } = {}
      try {
        body = (await res.json()) as typeof body
      } catch {
        // Ignore malformed conflict body.
      }
      throw new ConflictError(body.reason ?? `Conflict writing ${collection}/${id}`, {
        ...(body.boardRev ? { boardRev: body.boardRev } : {}),
        ...(body.boardValue !== undefined ? { boardValue: body.boardValue } : {}),
      })
    }
    if (!res.ok) {
      throw new StoreUnavailableError(`Reqcoon service rejected put(${collection}/${id}) with ${res.status}`)
    }
    const body = (await res.json()) as Partial<RemoteRecord<T>>
    return {
      id: body.id ?? id,
      ...(body.rev ? { rev: body.rev } : {}),
      value: (body.value ?? value) as T,
    }
  }
}
