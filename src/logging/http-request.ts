import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { withRequestContext } from "@cmoniq/cmoniq-logging"
import { optionalLogger } from "./logger.js"

/**
 * The request of an HTTP service of reqcoon: the context of the caller and the outcome line.
 *
 * Every request of a service ends in one line: the method, the path and the status. The line
 * names its fields once, at the start, and the service gives each value where it becomes
 * known — the method and the path when the request arrives, the status when the answer is
 * written. A request that was refused or that broke carries the cause of it on the line, so
 * that a reader of the archive sees what was asked, what came back and why.
 */

/** The fields of the outcome line of a request. */
const REQUEST_FIELDS = ["method", "path", "status"] as const

/**
 * The outcome line of one request.
 *
 * The line is written once, at the end: an early way out of the service cannot lose a field.
 */
interface RequestOutcome {
  /** Names the cause of the refusal or of the failure of the request. */
  causedBy(cause: Error): void
  /** Ends the line of the request with the status of the answer. */
  end(status: number): void
}

/** The path of a request, without the query it may carry. */
export function pathOf(request: IncomingMessage): string {
  return (request.url ?? "/").split("?")[0]
}

/**
 * Opens the outcome line of a request.
 *
 * A service without a logger of its own gets no line and loses nothing: the line belongs to
 * the archive of a program that has one.
 */
export function openRequestOutcome(request: IncomingMessage): RequestOutcome {
  const call = optionalLogger()?.outcomeLine("request", REQUEST_FIELDS)
  const method = request.method ?? ""
  const path = pathOf(request)
  call?.set({ method, path })
  let cause: Error | undefined
  let ended = false
  return {
    causedBy(error: Error): void {
      cause = error
    },
    end(status: number): void {
      if (ended) return
      ended = true
      call?.set({ status })
      if (status < 400) {
        call?.end("answered", { message: `the request ${method} ${path} was answered` })
        return
      }
      const refused = status < 500
      call?.end(refused ? "refused" : "failed", {
        level: "ERROR",
        message: `the request ${method} ${path} was ${refused ? "refused" : "not answered"}`,
        ...(cause === undefined ? {} : { err: cause }),
      })
    },
  }
}

/**
 * Runs the work of a request inside the context that the headers of the caller carry.
 *
 * Every line written within it carries the trace of the caller, also across an `await`.
 */
export function inRequestContext<T>(request: IncomingMessage, work: () => T): T {
  return withRequestContext(request.headers, work)
}

/**
 * The HTTP server of reqcoon: every request ends in one outcome line.
 *
 * The server is for a service that has no answer of its own for a failure: a request that
 * breaks is answered with the status of a failure, and the cause of it goes into the archive.
 */
export function createRequestServer(
  handle: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
): Server {
  return createServer((request, response) => {
    void inRequestContext(request, async () => {
      const outcome = openRequestOutcome(request)
      try {
        await handle(request, response)
      } catch (error) {
        outcome.causedBy(error instanceof Error ? error : new Error(String(error)))
        if (!response.headersSent) {
          response.writeHead(500, { "content-type": "application/json; charset=utf-8" })
          response.end(JSON.stringify({ ok: false, error: "the request could not be answered" }))
        }
      } finally {
        outcome.end(response.statusCode)
      }
    })
  })
}
