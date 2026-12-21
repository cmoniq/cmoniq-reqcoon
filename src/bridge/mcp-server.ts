import {
  BridgeAccessError,
  reqcoonCheckDrift,
  reqcoonListGaps,
  reqcoonProjectSummary,
  reqcoonSearch,
  reqcoonShow,
  type BridgeOptions,
} from "./readonly-bridge.js"
import { optionalLogger } from "../logging/logger.js"
import {
  bridgeFailure,
  invalidRequestRefusal,
  invalidToolCallRefusal,
  parseErrorRefusal,
  unknownMethodRefusal,
  unknownToolRefusal,
  valueAsReceived,
} from "./bridge-refusals.js"
import {
  checkDriftArguments,
  listGapsArguments,
  projectSummaryArguments,
  searchArguments,
  showArguments,
  ToolArgumentsRefusal,
  type ToolArguments,
} from "./mcp-arguments.js"
import {
  isRecord,
  JSONRPC_INVALID_PARAMS,
  JSONRPC_INVALID_REQUEST,
  JSONRPC_METHOD_NOT_FOUND,
  JSONRPC_PARSE_ERROR,
  JSONRPC_VERSION,
  readJsonRpcRequest,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from "./mcp-protocol.js"
import {
  READONLY_MCP_TOOLS,
  TOOL_CHECK_DRIFT,
  TOOL_LIST_GAPS,
  TOOL_PROJECT_SUMMARY,
  TOOL_SEARCH,
  TOOL_SHOW,
  TOOLS_BY_NAME,
} from "./mcp-tools.js"
import {
  createMcpSelfReloadController,
  hashMcpTools,
  runStdioJsonRpcLoop,
  type McpSelfReloadController,
} from "./mcp-self-reload.js"

export type { JsonRpcRequest, JsonRpcResponse } from "./mcp-protocol.js"

/**
 * The JSON-RPC 2.0 server of the strictly read-only Reqcoon bridge.
 *
 * The server speaks the protocol and nothing else: the shapes of the messages and the
 * reading of a message live in `mcp-protocol.ts`, the tools live in `mcp-tools.ts` and
 * the reading of their arguments in `mcp-arguments.ts`. A call that the protocol cannot
 * carry — a line that is no JSON, a message that is no request, arguments that do not
 * fit the tool — is refused with the error of the protocol; a call that the bridge
 * understood but cannot serve is answered by the tool with the verdict of the bridge.
 */

import { readPackageVersion } from "../read-package-version.js"

/** The version of the MCP protocol that the bridge speaks. */
const PROTOCOL_VERSION = "2024-11-05"

/** The name of the server, as the client reads it in the handshake. */
const SERVER_INFO = {
  name: "reqcoon-readonly-bridge",
  version: readPackageVersion(),
}

/**
 * The methods that the client sends as a notification.
 *
 * The protocol forbids an answer to a notification, so these two methods are answered
 * with nothing at all — even when the client sends them with an id.
 */
const NOTIFICATION_METHODS = ["notifications/initialized", "notifications/cancelled"] as const

/**
 * Pure JSON-RPC 2.0 handler for the strictly read-only Reqcoon MCP server.
 *
 * A notification is answered with nothing: the protocol forbids an answer to a message
 * without an id, and the two methods that the client sends as a notification are
 * answered with nothing even when they carry an id. Every other message is answered.
 */
export function handleMcpMessage(msg: JsonRpcRequest, options: BridgeOptions): JsonRpcResponse | null {
  if (msg.id === undefined) return null
  if (isNotificationMethod(msg.method)) return null

  const id = msg.id ?? null

  if (msg.method === "initialize") {
    return {
      jsonrpc: JSONRPC_VERSION,
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: true } },
        serverInfo: SERVER_INFO,
      },
    }
  }

  if (msg.method === "ping") {
    return { jsonrpc: JSONRPC_VERSION, id, result: {} }
  }

  if (msg.method === "tools/list") {
    return {
      jsonrpc: JSONRPC_VERSION,
      id,
      result: { tools: READONLY_MCP_TOOLS },
    }
  }

  if (msg.method === "tools/call") {
    const params = msg.params ?? {}
    const toolName = params["name"]
    if (typeof toolName !== "string") {
      return invalidParamsResponse(
        id,
        invalidToolCallRefusal(`the call carries no name of a tool: ${valueAsReceived(toolName)}`),
      )
    }
    const tool = TOOLS_BY_NAME.get(toolName)
    if (!tool) {
      return {
        jsonrpc: JSONRPC_VERSION,
        id,
        error: {
          code: JSONRPC_METHOD_NOT_FOUND,
          message: unknownToolRefusal(toolName, [...TOOLS_BY_NAME.keys()]),
        },
      }
    }

    let args: ToolArguments = {}
    const rawArguments = params["arguments"]
    if (rawArguments !== undefined) {
      if (!isRecord(rawArguments)) {
        return invalidParamsResponse(
          id,
          invalidToolCallRefusal(
            `the arguments of the tool "${toolName}" are no object: ${valueAsReceived(rawArguments)}`,
          ),
        )
      }
      args = rawArguments
    }

    try {
      const payload = callTool(toolName, args, options)
      return {
        jsonrpc: JSONRPC_VERSION,
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        },
      }
    } catch (err) {
      if (err instanceof ToolArgumentsRefusal) {
        return invalidParamsResponse(id, err.refusal)
      }
      const code = err instanceof BridgeAccessError ? err.code : "INTERNAL_ERROR"
      const cause = err instanceof Error ? err.message : String(err)
      const message = err instanceof BridgeAccessError ? cause : bridgeFailure(cause)
      return {
        jsonrpc: JSONRPC_VERSION,
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: JSON.stringify({ error: code, message }, null, 2) }],
        },
      }
    }
  }

  return {
    jsonrpc: JSONRPC_VERSION,
    id,
    error: {
      code: JSONRPC_METHOD_NOT_FOUND,
      message: unknownMethodRefusal(msg.method),
    },
  }
}

/**
 * The answer of the tool, read from the bridge with the arguments of the call.
 *
 * The arguments are read before the tool runs: a call whose arguments do not fit the
 * tool never reaches the bridge.
 */
function callTool(toolName: string, args: ToolArguments, options: BridgeOptions): unknown {
  if (toolName === TOOL_PROJECT_SUMMARY) {
    return reqcoonProjectSummary(options, projectSummaryArguments(args).project)
  }
  if (toolName === TOOL_LIST_GAPS) {
    return reqcoonListGaps(options, listGapsArguments(args))
  }
  if (toolName === TOOL_CHECK_DRIFT) {
    return reqcoonCheckDrift(options, checkDriftArguments(args))
  }
  if (toolName === TOOL_SEARCH) {
    return reqcoonSearch(options, searchArguments(args))
  }
  if (toolName === TOOL_SHOW) {
    return reqcoonShow(options, showArguments(args))
  }
  throw new Error(`the tool "${toolName}" is no tool of the read-only bridge`)
}

/** The answer of a call whose parameters the bridge refuses. */
function invalidParamsResponse(id: string | number | null, refusal: string): JsonRpcResponse {
  return { jsonrpc: JSONRPC_VERSION, id, error: { code: JSONRPC_INVALID_PARAMS, message: refusal } }
}

/** Tells whether a method is one of the notifications that the client sends. */
function isNotificationMethod(method: string): boolean {
  return NOTIFICATION_METHODS.some((known) => known === method)
}

/**
 * Run the strictly read-only MCP server over newline-delimited JSON-RPC 2.0 stdio.
 *
 * When running over process.stdin, the server replaces itself in place via `process.execve`
 * once its dist changes and no call or buffered input remains in flight.
 */
export async function startReadOnlyMcpServer(
  options: BridgeOptions,
  io: { readonly input: NodeJS.ReadableStream; readonly output: NodeJS.WritableStream } = {
    input: process.stdin,
    output: process.stdout,
  },
  reloadOverride?: McpSelfReloadController | null,
): Promise<void> {
  const toolsHash = hashMcpTools(READONLY_MCP_TOOLS)
  const reload =
    reloadOverride === null
      ? undefined
      : reloadOverride ??
        (io.input === process.stdin
          ? createMcpSelfReloadController({
              warn: (message) => process.stderr.write(`${message}\n`),
            })
          : undefined)

  if (reload) {
    reload.setToolsHash(toolsHash)
    if (reload.alreadyInitialized && reload.previousToolsHash && reload.previousToolsHash !== toolsHash) {
      io.output.write(`${JSON.stringify({ jsonrpc: JSONRPC_VERSION, method: "notifications/tools/list_changed" })}\n`)
    }
  }

  await runStdioJsonRpcLoop({
    input: io.input,
    output: io.output,
    reload,
    onLine: async (rawLine) => {
      const line = rawLine.trim()
      if (!line) return
      let parsed: unknown
      try {
        const value: unknown = JSON.parse(line)
        parsed = value
      } catch (err) {
        const cause = err instanceof Error ? err.message : String(err)
        const response: JsonRpcResponse = {
          jsonrpc: JSONRPC_VERSION,
          id: null,
          error: { code: JSONRPC_PARSE_ERROR, message: parseErrorRefusal(line, cause) },
        }
        io.output.write(`${JSON.stringify(response)}\n`)
        logMcpCall(null, null, response)
        return
      }
      const reading = readJsonRpcRequest(parsed)
      if (!reading.ok) {
        const response: JsonRpcResponse = {
          jsonrpc: JSONRPC_VERSION,
          id: null,
          error: { code: JSONRPC_INVALID_REQUEST, message: invalidRequestRefusal(reading.reason) },
        }
        io.output.write(`${JSON.stringify(response)}\n`)
        logMcpCall(null, null, response)
        return
      }
      if (reading.request.method === "initialize") {
        reload?.markInitialized()
      }
      const activeOptions =
        reading.request.method === "tools/call" && options.refreshRecords
          ? { ...options, records: (await options.refreshRecords()) ?? options.records }
          : options
      const response = handleMcpMessage(reading.request, activeOptions)
      if (response) {
        io.output.write(`${JSON.stringify(response)}\n`)
      }
      logMcpCall(reading.request.method, toolOf(reading.request), response)
    },
  })
}

/**
 * The outcome of one call of the bridge, in the archive of the run.
 *
 * The line names the method of the call and the tool it asked for — a call that is not a
 * tool call has no tool. A call that the protocol refused and a tool that failed are
 * errors of the run; a call that carries no answer (a notification) was ignored.
 */
function logMcpCall(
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

/**
 * The text of the answer of a tool.
 */
function textOf(result: unknown): string {
  if (!isRecord(result)) return ""
  const content = result["content"]
  if (!Array.isArray(content)) return ""
  const first = content[0]
  if (!isRecord(first)) return ""
  const text = first["text"]
  return typeof text === "string" ? text : ""
}

/**
 * The JSON of a text, or undefined when the text is no JSON.
 */
function readJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text)
    return value
  } catch {
    return undefined
  }
}

/** The tool of a call, when the call asks for one. */
function toolOf(parsed: JsonRpcRequest): string | null {
  if (parsed.method !== "tools/call") return null
  const name = parsed.params?.["name"]
  return typeof name === "string" ? name : null
}

/** Tells whether the answer of a tool call carries the verdict of a failure. */
function isErrorResult(result: unknown): boolean {
  return isRecord(result) && result["isError"] === true
}
