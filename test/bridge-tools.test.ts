import test, { beforeEach } from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { handleMcpMessage } from "../src/bridge/mcp-server.js"
import { emptyWorkspace, runCli } from "./bridge-fixture.js"
import { useTestCache } from "./cache-env.js"

beforeEach(() => {
  useTestCache()
})

/**
 * The tools of the bridge — the MCP server and the command line over real pipes.
 *
 * The tests are hermetic: no service of the records, no network and no checkout.
 * Proves TST-REQ-022 — the system requirements whose proof this suite carries.
 */

test("MCP handler exposes only 5 read-only tools and hard-refuses attest/test/write tools (WF-REQ-05)", () => {
  const ws = emptyWorkspace()
  try {
    const init = handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" }, { workspaceRoot: ws })
    assert.equal(init?.id, 1)
    assert.ok(init?.result)

    const list = handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { workspaceRoot: ws })
    const tools = (list?.result as { tools: Array<{ name: string; annotations: { readOnlyHint: boolean } }> }).tools
    assert.deepEqual(
      tools.map((t) => t.name),
      ["reqcoon_project_summary", "reqcoon_list_gaps", "reqcoon_check_drift", "reqcoon_search", "reqcoon_show"],
    )
    assert.ok(tools.every((t) => t.annotations.readOnlyHint === true))

    // A valid read-only tool call answers — unavailable, because no service is there.
    const summaryResp = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "reqcoon_project_summary", arguments: { project: "maple" } },
      },
      { workspaceRoot: ws, allowProjects: ["maple"] },
    )
    const contentText = (summaryResp?.result as { content: Array<{ text: string }> }).content[0]!.text
    const parsedSummary = JSON.parse(contentText) as {
      projects: Array<{ id: string; state: { available: boolean } }>
    }
    assert.deepEqual(
      parsedSummary.projects.map((p) => p.id),
      ["maple"],
    )
    assert.equal(parsedSummary.projects[0]!.state.available, false)

    // A project that is not on the allowlist returns an MCP tool error
    const deniedResp = handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "reqcoon_project_summary", arguments: { project: "external-prim" } },
      },
      { workspaceRoot: ws },
    )
    const deniedResult = deniedResp?.result as { isError: boolean; content: Array<{ text: string }> }
    assert.equal(deniedResult.isError, true)
    assert.match(deniedResult.content[0]!.text, /PROJECT_NOT_ALLOWED/)

    // Mutating / unknown tools are hard-refused at JSON-RPC level
    for (const forbidden of ["attest", "reqcoon_attest", "test", "reqcoon_test", "write_file"]) {
      const refused = handleMcpMessage(
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: forbidden, arguments: {} },
        },
        { workspaceRoot: ws },
      )
      assert.equal(refused?.error?.code, -32601)
      assert.match(refused?.error?.message ?? "", /REFUSED: the read-only bridge of reqcoon did not answer/)
      assert.match(refused?.error?.message ?? "", new RegExp(`unknown tool: "${forbidden}"`))
    }
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("CLI reqcoon bridge and reqcoon mcp --readonly enforce read-only contract over real pipes", async () => {
  const ws = emptyWorkspace()
  try {
    // 1. bridge summary — without a service the answer is unavailable, never empty.
    const sum = await runCli(["bridge", "summary", "--root", ws, "--allow", "maple", "--project", "maple"])
    assert.equal(sum.code, 0, sum.stderr)
    const sumJson = JSON.parse(sum.stdout) as {
      projects: Array<{ id: string; state: { available: boolean; reason?: string } }>
    }
    assert.deepEqual(
      sumJson.projects.map((p) => p.id),
      ["maple"],
    )
    assert.equal(sumJson.projects[0]!.state.available, false)
    assert.ok(sumJson.projects[0]!.state.reason)

    // 2. bridge attest MUST be refused
    const refused = await runCli(["bridge", "attest", "--root", ws])
    assert.equal(refused.code, 2)
    assert.match(refused.stderr, /unknown command: attest/)
    assert.match(refused.stderr, /commands of this level: summary, gaps, drift/)

    // 3. mcp without --readonly MUST be refused
    const mcpNoFlag = await runCli(["mcp", "--root", ws])
    assert.equal(mcpNoFlag.code, 2)
    assert.match(mcpNoFlag.stderr, /--readonly/)

    // 4. mcp --readonly over real stdio pipe
    const stdinPayload =
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) +
      "\n" +
      JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "reqcoon_check_drift", arguments: {} },
      }) +
      "\n"
    const mcpRun = await runCli(["mcp", "--readonly", "--root", ws], stdinPayload)
    assert.equal(mcpRun.code, 0, mcpRun.stderr)
    const lines = mcpRun.stdout
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { id: number; result?: { content?: Array<{ text: string }> } })
    assert.equal(lines.length, 2)
    assert.equal(lines[0]!.id, 1)
    assert.equal(lines[1]!.id, 2)
    const driftPayload = JSON.parse(lines[1]!.result!.content![0]!.text) as {
      readOnly: boolean
      overallState: string
    }
    assert.equal(driftPayload.readOnly, true)
    assert.equal(driftPayload.overallState, "unknown")

    // 5. a limit that does not parse is refused, not rounded into the bounds of the answer
    const badLimit = await runCli([
      "bridge",
      "gaps",
      "--root",
      ws,
      "--allow",
      "maple",
      "--project",
      "maple",
      "--limit",
      "abc",
    ])
    assert.equal(badLimit.code, 2)
    assert.match(badLimit.stderr, /INVALID_ARGUMENT/)
    assert.match(badLimit.stderr, /the limit was given as NaN/)

    // 6. a limit beyond the bounds of the answer is refused as well
    const tooMany = await runCli([
      "bridge",
      "gaps",
      "--root",
      ws,
      "--allow",
      "maple",
      "--project",
      "maple",
      "--limit",
      "501",
    ])
    assert.equal(tooMany.code, 2)
    assert.match(tooMany.stderr, /the limit was given as 501: a limit is a whole number from 1 to 500/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
