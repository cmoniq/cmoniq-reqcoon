import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { handleMcpMessage } from "../src/bridge/mcp-server.js"
import { REQCOON_MCP_SERVER } from "../src/core/agent-permissions.js"
import { emptyWorkspace, runCli } from "./bridge-fixture.js"

/**
 * The refusals of the MCP server — the input of a call that does not fit the tool.
 *
 * The tests are hermetic: no service of the records, no network and no checkout. The
 * bridge never reaches the records when the input of the call is refused.
 */

/** The answer of a call — the error of the protocol, when the bridge refuses the call. */
function answerOf(params: Record<string, unknown>): {
  readonly error?: { readonly code: number; readonly message: string }
  readonly result?: unknown
} {
  const response = handleMcpMessage(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params },
    { workspaceRoot: "/tmp/reqcoon-mcp-server-test" },
  )
  assert.ok(response, "the bridge answers a call that carries an id")
  return response
}

test("the bridge refuses the arguments of a call that do not fit the tool (WF-REQ-05)", () => {
  // An argument that the tool does not know.
  const unknown = answerOf({
    name: "reqcoon_list_gaps",
    arguments: { project: "maple", projects: ["maple"] },
  })
  assert.equal(unknown.error?.code, -32602)
  assert.match(unknown.error?.message ?? "", /unknown argument: "projects"/)
  assert.match(unknown.error?.message ?? "", /the arguments of the tool: project, filter, limit/)

  // A required argument that is missing.
  const missing = answerOf({ name: "reqcoon_list_gaps", arguments: {} })
  assert.equal(missing.error?.code, -32602)
  assert.match(missing.error?.message ?? "", /the required argument "project" is missing/)

  // A value that is not one of the values that the schema names.
  const filter = answerOf({
    name: "reqcoon_list_gaps",
    arguments: { project: "maple", filter: "driftedt" },
  })
  assert.equal(filter.error?.code, -32602)
  assert.match(filter.error?.message ?? "", /the argument "filter" was given as "driftedt"/)
  assert.match(filter.error?.message ?? "", /the argument takes one of: all, drifted/)

  // A value that is not of the type that the schema names.
  const project = answerOf({ name: "reqcoon_list_gaps", arguments: { project: 42 } })
  assert.equal(project.error?.code, -32602)
  assert.match(project.error?.message ?? "", /the argument "project" was given as 42/)
  assert.match(project.error?.message ?? "", /the argument takes a string/)

  // An argument that is outside the range that the schema names.
  const limit = answerOf({
    name: "reqcoon_list_gaps",
    arguments: { project: "maple", limit: 900 },
  })
  assert.equal(limit.error?.code, -32602)
  assert.match(limit.error?.message ?? "", /the argument takes at most 500/)

  // An entry of an array argument that is no string.
  const ids = answerOf({ name: "reqcoon_show", arguments: { ids: ["SRQ-REQ-001", 7] } })
  assert.equal(ids.error?.code, -32602)
  assert.match(ids.error?.message ?? "", /the argument "ids" holds 7/)

  // Arguments that are no object at all.
  const argumentsOfCall = answerOf({ name: "reqcoon_show", arguments: "SRQ-REQ-001" })
  assert.equal(argumentsOfCall.error?.code, -32602)
  assert.match(argumentsOfCall.error?.message ?? "", /the arguments of the tool "reqcoon_show" are no object/)

  // A call that names no tool.
  const noTool = answerOf({ arguments: {} })
  assert.equal(noTool.error?.code, -32602)
  assert.match(noTool.error?.message ?? "", /the call carries no name of a tool/)
})

test("the bridge answers a notification with nothing", () => {
  const options = { workspaceRoot: "/tmp/reqcoon-mcp-server-test" }
  assert.equal(handleMcpMessage({ jsonrpc: "2.0", method: "initialize" }, options), null)
  assert.equal(
    handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "notifications/initialized" }, options),
    null,
  )
  assert.equal(
    handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "notifications/cancelled" }, options),
    null,
  )
})

test("the bridge refuses a line that is no JSON and a message that is no request", async () => {
  const ws = emptyWorkspace()
  try {
    const payload = ["{not json", JSON.stringify({ jsonrpc: "2.0", id: 2 })].join("\n") + "\n"
    const run = await runCli(["mcp", "--readonly", "--root", ws], payload)
    assert.equal(run.code, 0, run.stderr)
    const lines = run.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { id: number | null; error?: { code: number; message: string } })

    // The line that is no JSON is refused with the verdict, the line and the way out.
    assert.equal(lines[0]?.error?.code, -32700)
    assert.match(lines[0]?.error?.message ?? "", /the line is no JSON/)
    assert.match(lines[0]?.error?.message ?? "", /the line that was received: \{not json/)
    assert.match(lines[0]?.error?.message ?? "", /reqcoon mcp --readonly --help/)

    // A message without a method is no request.
    assert.equal(lines[1]?.error?.code, -32600)
    assert.match(lines[1]?.error?.message ?? "", /the method of the message is no string/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("tools/list keeps reqcoon_search and reqcoon_show eager and defers reporting tools via _meta", () => {
  assert.equal(REQCOON_MCP_SERVER.ideOverrides?.["claude-code"]?.alwaysLoad, true)
  const res = handleMcpMessage(
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    { workspaceRoot: "/tmp/reqcoon-mcp-server-test" },
  )
  assert.ok(res)
  const tools = (res.result as { tools: Array<{ name: string; _meta?: Record<string, unknown> }> }).tools
  const eager = tools
    .filter((tool) => tool._meta?.["anthropic/alwaysLoad"] !== false)
    .map((tool) => tool.name)
    .sort()
  const deferred = tools
    .filter((tool) => tool._meta?.["anthropic/alwaysLoad"] === false)
    .map((tool) => tool.name)
    .sort()
  assert.deepEqual(eager, ["reqcoon_search", "reqcoon_show"])
  assert.deepEqual(deferred, ["reqcoon_check_drift", "reqcoon_list_gaps", "reqcoon_project_summary"])
})
