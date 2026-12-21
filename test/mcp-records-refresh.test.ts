import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import {
  expectedRecordId,
  RECORDS_SCHEMA_VERSION,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import { writeRecordsRecord } from "../src/records/records-connection.js"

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

test("reqcoon mcp --readonly refreshes local records.db on stat change without restarting", async (t) => {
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
  assert.equal(firstPayload.projects[0]?.state.available, false, stderr)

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
  assert.equal(secondPayload.projects[0]?.state.available, true, stderr)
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

  child.stdin.end()
  const code = await new Promise<number | null>((resolve) => child.on("close", resolve))
  assert.equal(code, 0, stderr)
})
