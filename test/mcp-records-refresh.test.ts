import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createServer } from "node:http"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { type TestContext } from "node:test"
import {
  expectedRecordId,
  RECORDS_SCHEMA_VERSION,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import {
  makeRecordsToken,
  RECORDS_ACCESS_DIRECTORY_ENV,
  recordsAccessRegistry,
  writeRecordsAccessFile,
} from "../src/records/access-config.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { writeRecordsRecord } from "../src/records/records-connection.js"
import { RecordsService } from "../src/records/service.js"
import { MemoryRecordsStore } from "./records-memory-store.js"

/**
 * Proves Option 2C: a long-lived `reqcoon mcp --readonly` process automatically reloads
 * local `.reqcoon/records.db` when the file is created or updated between tool calls.
 */

function makeVersion(system: string, commitHex: string, committedAt: string): RecordsSystemVersionRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system,
    commits: [{ repository: "the project", commit: commitHex }],
    snapshot: { nodes: [{ id: "SRQ-WOT-001", kind: "requirement", hash: "h1", text: "Wotter updates." }] },
    committedAt,
  }
  return { ...base, id: expectedRecordId(base) }
}

/** A running `reqcoon mcp --readonly` with a client that sends one message and reads its answer. */
function startMcpServer(t: TestContext, ws: string, env: NodeJS.ProcessEnv) {
  const child = spawn(
    process.execPath,
    [join(process.cwd(), "dist/src/cli.js"), "mcp", "--readonly", "--root", ws],
    { env, stdio: ["pipe", "pipe", "pipe"] },
  )
  t.after(() => child.kill())

  let stderr = ""
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString()
  })

  const lines: string[] = []
  let buffer = ""
  let waiter: ((line: string) => void) | undefined
  child.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString()
    let nl = buffer.indexOf("\n")
    while (nl >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line) {
        if (waiter) {
          const resolve = waiter
          waiter = undefined
          resolve(line)
        } else {
          lines.push(line)
        }
      }
      nl = buffer.indexOf("\n")
    }
  })

  const sendAndRead = async (msg: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const next =
      lines.length > 0
        ? Promise.resolve(lines.shift()!)
        : new Promise<string>((resolve) => {
            waiter = resolve
          })
    child.stdin.write(`${JSON.stringify(msg)}\n`)
    return JSON.parse(await next) as Record<string, unknown>
  }

  /** End the input and wait for the exit code. */
  const stop = (): Promise<number | null> => {
    child.stdin.end()
    return new Promise((resolve) => child.on("close", resolve))
  }
  return { sendAndRead, stop, stderr: () => stderr }
}

test("reqcoon mcp --readonly refreshes local records.db on stat change without restarting (WF-REQ-05)", async (t) => {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-mcp-refresh-"))
  t.after(() => rmSync(ws, { recursive: true, force: true }))
  mkdirSync(join(ws, ".reqcoon"), { recursive: true })
  writeFileSync(
    join(ws, ".reqcoon", "workspace.json"),
    JSON.stringify({ workspace: { projects: ["wotter"] } }),
  )

  const env = { ...process.env }
  delete env.REQCOON_RECORDS_URL
  env.REQCOON_CACHE_DIR = join(ws, "cache")

  const { sendAndRead, stop, stderr } = startMcpServer(t, ws, env)

  await sendAndRead({ jsonrpc: "2.0", id: 1, method: "initialize" })

  // Call 1: before records.db exists -> available: false.
  const first = await sendAndRead({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } },
  })
  const firstPayload = JSON.parse(
    ((first.result as { content: [{ text: string }] }).content[0].text),
  ) as { projects: Array<{ state: { available: boolean }; requirements: number }> }
  assert.equal(firstPayload.projects[0]?.state.available, false, stderr())

  // Write snapshot #1 while the MCP server stays running.
  const v1 = makeVersion("wotter", "1".repeat(40), "2026-12-21T10:00:00.000Z")
  await writeRecordsRecord("recorder", v1, { workspaceRoot: ws, env })

  // Call 2: MCP detects newly created records.db and serves v1 immediately.
  const second = await sendAndRead({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } },
  })
  const secondPayload = JSON.parse(
    ((second.result as { content: [{ text: string }] }).content[0].text),
  ) as { projects: Array<{ state: { available: boolean; systemVersion?: { id: string } }; requirements: number }> }
  assert.equal(secondPayload.projects[0]?.state.available, true, stderr())
  assert.equal(secondPayload.projects[0]?.state.systemVersion?.id, v1.id)
  assert.equal(secondPayload.projects[0]?.requirements, 1)

  // Write snapshot #2 while the same MCP process is still running.
  const v2 = makeVersion("wotter", "2".repeat(40), "2026-12-21T12:00:00.000Z")
  await writeRecordsRecord("recorder", v2, { workspaceRoot: ws, env })

  // Call 3: MCP detects updated records.db and serves v2 immediately.
  const third = await sendAndRead({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } },
  })
  const thirdPayload = JSON.parse(
    ((third.result as { content: [{ text: string }] }).content[0].text),
  ) as { projects: Array<{ state: { systemVersion?: { id: string; time?: string } } }> }
  assert.equal(thirdPayload.projects[0]?.state.systemVersion?.id, v2.id)
  assert.equal(thirdPayload.projects[0]?.state.systemVersion?.time, "2026-12-21T12:00:00.000Z")

  assert.equal(await stop(), 0, stderr())
})

test("reqcoon mcp --readonly refreshes remote REQCOON_RECORDS_URL after TTL without restarting", async (t) => {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-mcp-remote-refresh-"))
  t.after(() => rmSync(ws, { recursive: true, force: true }))
  mkdirSync(join(ws, ".reqcoon"), { recursive: true })
  writeFileSync(
    join(ws, ".reqcoon", "workspace.json"),
    JSON.stringify({ workspace: { projects: ["wotter"] } }),
  )

  const agentsAccess = { clientId: "agents" as const, token: makeRecordsToken() }
  const recorderAccess = { clientId: "recorder" as const, token: makeRecordsToken() }
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const server = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry([agentsAccess, recorderAccess]),
  })
  t.after(() => server.close())

  const accessDir = mkdtempSync(join(tmpdir(), "reqcoon-mcp-remote-access-"))
  t.after(() => rmSync(accessDir, { recursive: true, force: true }))
  writeRecordsAccessFile(accessDir, agentsAccess)
  writeRecordsAccessFile(accessDir, recorderAccess)

  const v1 = makeVersion("wotter", "3".repeat(40), "2026-12-23T01:00:00.000Z")
  await service.putRecord(recorderAccess, v1)

  const env = {
    ...process.env,
    REQCOON_RECORDS_URL: server.url,
    [RECORDS_ACCESS_DIRECTORY_ENV]: accessDir,
    REQCOON_CACHE_DIR: join(ws, "cache"),
    REQCOON_MCP_REFRESH_MS: "0",
  }

  const { sendAndRead, stop, stderr } = startMcpServer(t, ws, env)

  await sendAndRead({ jsonrpc: "2.0", id: 1, method: "initialize" })

  const first = await sendAndRead({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } },
  })
  const firstPayload = JSON.parse(
    ((first.result as { content: [{ text: string }] }).content[0].text),
  ) as { projects: Array<{ state: { systemVersion?: { id: string } } }> }
  assert.equal(firstPayload.projects[0]?.state.systemVersion?.id, v1.id, stderr())

  // Publish v2 directly to the remote records service while MCP stays running.
  const v2 = makeVersion("wotter", "4".repeat(40), "2026-12-23T07:30:00.000Z")
  await service.putRecord(recorderAccess, v2)

  const second = await sendAndRead({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } },
  })
  const secondPayload = JSON.parse(
    ((second.result as { content: [{ text: string }] }).content[0].text),
  ) as { projects: Array<{ state: { systemVersion?: { id: string; time?: string } } }> }
  assert.equal(secondPayload.projects[0]?.state.systemVersion?.id, v2.id, stderr())
  assert.equal(secondPayload.projects[0]?.state.systemVersion?.time, "2026-12-23T07:30:00.000Z")

  assert.equal(await stop(), 0, stderr())
})

test("reqcoon mcp --readonly reads the records only when a tool asks for them, not at the start", async (t) => {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-mcp-start-"))
  t.after(() => rmSync(ws, { recursive: true, force: true }))
  mkdirSync(join(ws, ".reqcoon"), { recursive: true })
  writeFileSync(join(ws, ".reqcoon", "workspace.json"), JSON.stringify({ workspace: { projects: ["wotter"] } }))
  const accessDir = join(ws, "access")
  writeRecordsAccessFile(accessDir, { clientId: "agents", token: makeRecordsToken() })

  // A service of the records that counts the calls and can answer none of them.
  let calls = 0
  const service = createServer((_request, response) => {
    calls += 1
    response.writeHead(503).end()
  })
  await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve))
  t.after(() => service.close())

  const { sendAndRead, stop, stderr } = startMcpServer(t, ws, {
    ...process.env,
    REQCOON_RECORDS_URL: `http://127.0.0.1:${(service.address() as AddressInfo).port}`,
    [RECORDS_ACCESS_DIRECTORY_ENV]: accessDir,
    REQCOON_CACHE_DIR: join(ws, "cache"),
  })
  const start = await sendAndRead({ jsonrpc: "2.0", id: 1, method: "initialize" })
  assert.ok(start.result, stderr())
  const list = await sendAndRead({ jsonrpc: "2.0", id: 2, method: "tools/list" })
  assert.ok((list.result as { tools: unknown[] }).tools.length > 0)
  assert.equal(calls, 0, "the start and the list of the tools need no record")

  const answer = await sendAndRead({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "reqcoon_project_summary", arguments: { project: "wotter" } },
  })
  assert.ok(calls > 0, "a tool call asks the service of the records")
  const { projects } = JSON.parse((answer.result as { content: [{ text: string }] }).content[0].text) as {
    projects: Array<{ state: { available: boolean; reason?: string } }>
  }
  assert.equal(projects[0]?.state.available, false)
  assert.ok(projects[0]?.state.reason, "the answer names why the records are unavailable")
  assert.equal(await stop(), 0, stderr())
})
