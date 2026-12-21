import type { IncomingMessage, ServerResponse } from "node:http"
import { SwitchWindowOpenError } from "../records/switch-window.js"

/**
 * The JSON transport of the Cockpit.
 *
 * Every write of the Cockpit is JSON, and every answer is JSON. The rules of the
 * transport live here, apart from the server that uses them: a body that is not JSON and
 * a body that is too large have their own answers, so that a client learns what went
 * wrong instead of seeing a wall of text.
 */

/** The largest payload the Cockpit accepts. */
const MAX_JSON_BYTES = 256 * 1024

/** The request body was larger than the cap — the client sent more than the cockpit reads. */
class PayloadTooLargeError extends Error {}

/** The request body was not valid JSON. */
class InvalidJsonError extends Error {}

/** Answer with a JSON payload. */
export function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  headers?: Readonly<Record<string, string>>,
): void {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(headers ?? {}),
  })
  res.end(JSON.stringify(payload))
}

/**
 * Answer a write that failed with the reason.
 *
 * The payload that is too large and the payload that is not JSON have their own
 * answers; everything else names the error that happened.
 */
export function sendWriteError(res: ServerResponse, err: unknown): void {
  if (err instanceof PayloadTooLargeError) {
    sendJson(res, 413, { ok: false, error: "Request body too large." })
    return
  }
  if (err instanceof InvalidJsonError) {
    sendJson(res, 400, { ok: false, error: "Invalid JSON payload." })
    return
  }
  if (err instanceof SwitchWindowOpenError) {
    sendJson(res, 409, { ok: false, error: err.message })
    return
  }
  sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) })
}

/**
 * Read the body of a request as text, refusing bodies above `maxBytes`.
 *
 * The cap is enforced while the body streams, so an oversized request never reaches the
 * parser and never costs more than the cap itself.
 */
export function readBody(req: IncomingMessage, maxBytes: number = MAX_JSON_BYTES): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let refused = false
    req.on("data", (chunk: Buffer) => {
      if (refused) return
      size += chunk.length
      if (size > maxBytes) {
        refused = true
        chunks.length = 0
        reject(new PayloadTooLargeError(`Request body exceeds ${maxBytes} bytes.`))
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => {
      if (refused) return
      resolve(Buffer.concat(chunks).toString("utf8"))
    })
    req.on("error", reject)
  })
}

/**
 * Read the JSON body of a request, refusing bodies above `maxBytes`.
 *
 * The cap is enforced while the body streams, so an oversized request never reaches the
 * parser and never costs more than the cap itself.
 */
export async function readJson(req: IncomingMessage, maxBytes: number = MAX_JSON_BYTES): Promise<unknown> {
  const raw = await readBody(req, maxBytes)
  try {
    return raw.trim() === "" ? {} : JSON.parse(raw)
  } catch {
    throw new InvalidJsonError("Invalid JSON payload.")
  }
}
