import { createServer } from "node:http"
import type { IncomingMessage, Server, ServerResponse } from "node:http"
import {
  MAX_REQUEST_BYTES,
  RECORDS_ERROR_STATUS,
  RECORDS_OPERATIONS,
  RECORDS_PROTOCOL_VERSION,
} from "./protocol.js"
import type { RecordsOperation } from "./protocol.js"
import { RecordsError, RecordsInvalidRequestError, RecordsSchemaVersionError } from "./errors.js"
import type { RecordsAccess } from "./access.js"
import type { RecordsAccessRegistry } from "./access-config.js"
import type { RecordsListRequest } from "./list-request.js"
import type { RecordsService } from "./service.js"
import { inRequestContext, openRequestOutcome, pathOf } from "../logging/http-request.js"

/**
 * The HTTP face of the service of the records.
 *
 * The interface is versioned: every call but the liveness probe carries the version of
 * the interface it speaks. A failure never carries the access of the caller — the answer
 * names the record, the field and the reason.
 */

/** The header that carries the version of the interface. */
export const RECORDS_VERSION_HEADER = "x-records-protocol-version"

/** The settings of the HTTP face. */
export interface RecordsHttpServiceOptions {
  /** The service behind the face. */
  readonly service: RecordsService
  /** The accesses of the clients — the service checks the right of every request. */
  readonly accesses: RecordsAccessRegistry
  /** The address to listen on. */
  readonly host?: string
  /** The port to listen on. */
  readonly port?: number
}

/** The handle of a running service. */
export interface RecordsHttpServiceHandle {
  /** Where the service listens. */
  readonly url: string
  /** The port the service listens on. */
  readonly port: number
  /** Whether the service was closed. */
  readonly closed: boolean
  /** Stop the service. */
  close(): Promise<void>
}

/** Answer with a JSON body and the status that belongs to it. */
function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  })
  response.end(payload)
}

/**
 * The client of a call, when the access of the caller is known.
 *
 * The comparison of the token happens in the registry, without leaking the time it took.
 * An access that is missing or wrong is nothing: the answer does not say which of the
 * two it was.
 */
function authenticate(
  header: string | undefined,
  accesses: RecordsAccessRegistry,
): RecordsAccess | undefined {
  if (typeof header !== "string") return undefined
  const match = /^Bearer\s+(.+)$/.exec(header.trim())
  if (!match) return undefined
  return accesses.authenticate(match[1])
}

/** Read the body of a call, and refuse a body that is larger than the limit. */
async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
    size += buffer.length
    if (size > MAX_REQUEST_BYTES) {
      throw new RecordsInvalidRequestError(
        `the body of the call is larger than ${MAX_REQUEST_BYTES} bytes`,
      )
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString("utf8")
}

/** The answer of a failure: the kind, the reason, and the fields that are wrong. */
function failureBody(error: RecordsError): unknown {
  const issues = (error as { issues?: unknown }).issues
  return {
    ok: false,
    error: {
      kind: error.kind,
      message: error.message,
      ...(issues ? { issues } : {}),
    },
  }
}

/** Run one operation of the service. */
async function runOperation(
  service: RecordsService,
  access: RecordsAccess,
  operation: RecordsOperation,
  body: unknown,
): Promise<unknown> {
  switch (operation) {
    case "health":
      return await service.health()
    case "version":
      return await service.version()
    case "putRecord":
      return await service.putRecord(access, body)
    case "getRecord":
      return await service.getRecord(access, (body as { id?: unknown } | null)?.id as string)
    case "listRecords":
      return await service.listRecords(access, (body ?? {}) as RecordsListRequest)
  }
}

/**
 * Start the HTTP face of the service.
 *
 * The liveness probe needs no access; every other call does. A call that speaks a
 * version the service does not know is refused instead of being answered in a way the
 * client would misread.
 */
export async function startRecordsHttpService(
  options: RecordsHttpServiceOptions,
): Promise<RecordsHttpServiceHandle> {
  const host = options.host ?? "127.0.0.1"
  const requestedPort = options.port ?? 0

  const handleRequest = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const path = pathOf(request)

    if (request.method === "GET" && path === "/health") {
      sendJson(response, 200, {
        ok: true,
        service: "reqcoon-records",
        protocolVersion: RECORDS_PROTOCOL_VERSION,
      })
      return
    }

    const access = authenticate(request.headers.authorization, options.accesses)
    if (!access) {
      // The client is not known at all, so the service cannot say what it may do: the
      // answer names neither the client nor the token.
      sendJson(response, 401, {
        ok: false,
        error: { kind: "unauthorized", message: "the access is missing or wrong" },
      })
      return
    }

    if (request.method === "GET" && path === "/health/store") {
      const health = await options.service.health()
      // The health of the store shows whether it works, not where it is: the endpoint of
      // the database belongs to nobody but the one that runs the service.
      sendJson(response, 200, {
        ok: true,
        value: { ok: health.ok, backend: health.backend, ...(health.detail ? { detail: health.detail } : {}) },
      })
      return
    }

    if (request.method !== "POST" || !path.startsWith("/records/")) {
      sendJson(response, 404, {
        ok: false,
        error: { kind: "not_found", message: "there is no such operation" },
      })
      return
    }

    const operation = path.slice("/records/".length) as RecordsOperation
    if (!RECORDS_OPERATIONS.includes(operation)) {
      sendJson(response, 404, {
        ok: false,
        error: { kind: "not_found", message: "there is no such operation" },
      })
      return
    }

    const version = request.headers[RECORDS_VERSION_HEADER]
    if (typeof version !== "string" || version.length === 0) {
      throw new RecordsInvalidRequestError("the call carries no version of the interface")
    }
    if (version !== String(RECORDS_PROTOCOL_VERSION)) {
      throw new RecordsSchemaVersionError(
        `the service speaks version ${RECORDS_PROTOCOL_VERSION} of the interface`,
      )
    }

    const raw = await readBody(request)
    let body: unknown = undefined
    if (raw.trim().length > 0) {
      try {
        body = JSON.parse(raw)
      } catch {
        throw new RecordsInvalidRequestError("the body of the call is not JSON")
      }
    }

    const value = await runOperation(options.service, access, operation, body)
    sendJson(response, 200, { ok: true, value })
  }

  const handleConnection = (request: IncomingMessage, response: ServerResponse): void => {
    void inRequestContext(request, async () => {
      const outcome = openRequestOutcome(request)
      try {
        await handleRequest(request, response)
      } catch (error) {
        const cause = error instanceof Error ? error : new Error(String(error))
        outcome.causedBy(cause)
        if (response.headersSent) return
        if (cause instanceof RecordsError) {
          sendJson(response, RECORDS_ERROR_STATUS[cause.kind], failureBody(cause))
          return
        }
        sendJson(response, 500, {
          ok: false,
          error: { kind: "internal", message: "the call could not be answered" },
        })
      } finally {
        outcome.end(response.statusCode)
      }
    })
  }

  const server: Server = createServer(handleConnection)

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(requestedPort, host, () => resolve())
  })

  const address = server.address()
  const port = typeof address === "object" && address !== null ? address.port : requestedPort
  const state = { closed: false }

  return {
    url: `http://${host}:${port}`,
    port,
    get closed() {
      return state.closed
    },
    close: async () => {
      state.closed = true
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
    },
  }
}
