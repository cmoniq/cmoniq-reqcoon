import { valueAsReceived } from "./bridge-refusals.js"

/**
 * The JSON-RPC 2.0 protocol of the read-only MCP server of reqcoon.
 *
 * The module holds the shapes of the messages and the reading of a message as a request:
 * a message that is no request is refused with the reason that named it, so that the
 * bridge never guesses what the client meant to send.
 */

/** The version of the JSON-RPC protocol that the bridge speaks. */
export const JSONRPC_VERSION = "2.0"

/** The code of the JSON-RPC error of a method that the bridge does not know. */
export const JSONRPC_METHOD_NOT_FOUND = -32601

/** The code of the JSON-RPC error of the parameters of a call that the bridge refuses. */
export const JSONRPC_INVALID_PARAMS = -32602

/** The code of the JSON-RPC error of a line that is no JSON. */
export const JSONRPC_PARSE_ERROR = -32700

/** The code of the JSON-RPC error of a message that is no JSON-RPC request. */
export const JSONRPC_INVALID_REQUEST = -32600

export interface JsonRpcRequest {
  readonly jsonrpc?: typeof JSONRPC_VERSION
  readonly id?: string | number | null
  readonly method: string
  readonly params?: Record<string, unknown>
}

export interface JsonRpcResponse {
  readonly jsonrpc: typeof JSONRPC_VERSION
  readonly id: string | number | null
  readonly result?: unknown
  readonly error?: {
    readonly code: number
    readonly message: string
  }
}

/**
 * The reading of a message as a JSON-RPC request — the request, or the reason why the
 * message is none.
 */
export function readJsonRpcRequest(
  value: unknown,
): { readonly ok: true; readonly request: JsonRpcRequest } | { readonly ok: false; readonly reason: string } {
  if (!isRecord(value)) {
    return { ok: false, reason: `the message is no object: ${valueAsReceived(value)}` }
  }
  const method = value["method"]
  if (typeof method !== "string") {
    return { ok: false, reason: `the method of the message is no string: ${valueAsReceived(method)}` }
  }
  const id = value["id"]
  if (id !== undefined && id !== null && typeof id !== "string" && typeof id !== "number") {
    return { ok: false, reason: `the id of the message is no string and no number: ${valueAsReceived(id)}` }
  }
  const version = value["jsonrpc"]
  if (version !== undefined && !isProtocolVersion(version)) {
    return {
      ok: false,
      reason: `the message names the version ${valueAsReceived(version)} of the protocol: the bridge speaks ${JSONRPC_VERSION}`,
    }
  }
  const params = value["params"]
  if (params !== undefined && !isRecord(params)) {
    return { ok: false, reason: `the params of the message are no object: ${valueAsReceived(params)}` }
  }
  return {
    ok: true,
    request: {
      ...(version === undefined ? {} : { jsonrpc: version }),
      ...(id === undefined ? {} : { id }),
      method,
      ...(params === undefined ? {} : { params }),
    },
  }
}

/**
 * Tells whether a value is the version of the protocol that the bridge speaks.
 */
function isProtocolVersion(value: unknown): value is typeof JSONRPC_VERSION {
  return value === JSONRPC_VERSION
}

/**
 * Tells whether a value is an object with named fields.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
