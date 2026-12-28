import { optionalLogger } from "../logging/logger.js"
import {
  isRecord,
  JSONRPC_METHOD_NOT_FOUND,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from "./mcp-protocol.js"

/**
 * Optional JSON-RPC protocol capability/discovery methods that MCP clients commonly probe
 * during connection setup. They still receive `-32601 Method not found`, but log at `INFO`
 * (`reqcoon.call.unsupported`) rather than `ERROR` (`reqcoon.call.refused`).
 */
const OPTIONAL_PROTOCOL_PROBE_METHODS: ReadonlySet<string> = new Set([
  "server/discover",
  "resources/list",
  "resources/templates/list",
  "prompts/list",
  "logging/setLevel",
])

/**
 * The outcome of one call of the bridge, in the archive of the run.
 *
 * The line names the method of the call and the tool it asked for — a call that is not a
 * tool call has no tool. Known optional protocol discovery probes log at `INFO`
 * (`unsupported`); other protocol refusals and failed tools are errors of the run; a call
 * that carries no answer (a notification) was ignored.
 */
export function logMcpCall(
  method: string | null,
  tool: string | null,
  response: JsonRpcResponse | null,
): void {
  const call = optionalLogger()?.outcomeLine("call", ["method", "tool"])
  if (!call) return
  call.set({ method, tool })
  if (response === null) {
    call.end("ignored")
    return
  }
  if (response.error !== undefined) {
    if (
      method !== null &&
      tool === null &&
      response.error.code === JSONRPC_METHOD_NOT_FOUND &&
      OPTIONAL_PROTOCOL_PROBE_METHODS.has(method)
    ) {
      call.end("unsupported", {
        message: `unsupported protocol method "${method}"`,
      })
      return
    }
    call.end("refused", { level: "ERROR", err: new Error(response.error.message) })
    return
  }
  const failure = failureOf(response.result)
  if (failure !== undefined) {
    call.end("failed", { level: "ERROR", err: failure })
    return
  }
  call.end("answered")
}

/** The tool of a call, when the call asks for one. */
export function toolOf(parsed: JsonRpcRequest): string | null {
  if (parsed.method !== "tools/call") return null
  const name = parsed.params?.["name"]
  return typeof name === "string" ? name : null
}

/**
 * The failure that the answer of a tool carries, when it carries one.
 *
 * The answer of a failed tool holds the cause of the failure as its text: the bridge
 * puts the message of the failure in it. A text that is no JSON is the cause itself.
 */
function failureOf(result: unknown): Error | undefined {
  if (!isErrorResult(result)) return undefined
  const text = textOf(result)
  const payload = readJson(text)
  if (isRecord(payload) && typeof payload["message"] === "string") {
    return new Error(payload["message"])
  }
  return new Error(text)
}

/** The text of the answer of a tool. */
function textOf(result: unknown): string {
  if (!isRecord(result)) return ""
  const content = result["content"]
  if (!Array.isArray(content)) return ""
  const first = content[0]
  if (!isRecord(first)) return ""
  const text = first["text"]
  return typeof text === "string" ? text : ""
}

/** The JSON of a text, or undefined when the text is no JSON. */
function readJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text)
    return value
  } catch {
    return undefined
  }
}

/** Tells whether the answer of a tool call carries the verdict of a failure. */
function isErrorResult(result: unknown): boolean {
  return isRecord(result) && result["isError"] === true
}
