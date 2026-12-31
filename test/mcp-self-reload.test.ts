import test from "node:test"
import assert from "node:assert/strict"
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import {
  MCP_BUILD_IDENTITY_ENV,
  MCP_INITIALIZED_ENV,
  MCP_TOOLS_HASH_ENV,
} from "../src/bridge/mcp-self-reload.js"

const DIST_SERVER_URL = pathToFileURL(resolve(import.meta.dirname, "../src/bridge/mcp-server.js")).href
const DIST_RELOAD_URL = pathToFileURL(resolve(import.meta.dirname, "../src/bridge/mcp-self-reload.js")).href

interface FrameReader {
  next(timeoutMs?: number): Promise<Record<string, unknown>>
}

function createFrameReader(child: ChildProcessWithoutNullStreams): FrameReader {
  const frames: Record<string, unknown>[] = []
  const waiters: Array<(frame: Record<string, unknown>) => void> = []
  let buf = ""
  child.stdout.setEncoding("utf8")
  child.stdout.on("data", (chunk: string) => {
    buf += chunk
    const parts = buf.split("\n")
    buf = parts.pop() ?? ""
    for (const part of parts) {
      const trimmed = part.trim()
      if (!trimmed) continue
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      const waiter = waiters.shift()
      if (waiter) waiter(parsed)
      else frames.push(parsed)
    }
  })
  return {
    next(timeoutMs = 10_000): Promise<Record<string, unknown>> {
      const existing = frames.shift()
      if (existing) return Promise.resolve(existing)
      return new Promise((resolveFrame, rejectFrame) => {
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(onFrame)
          if (idx >= 0) waiters.splice(idx, 1)
          rejectFrame(new Error(`timed out waiting for JSON-RPC frame after ${timeoutMs}ms`))
        }, timeoutMs)
        const onFrame = (frame: Record<string, unknown>) => {
          clearTimeout(timer)
          resolveFrame(frame)
        }
        waiters.push(onFrame)
      })
    },
  }
}

function makeWorkspace(root: string, projectName: string): string {
  const ws = join(root, `ws-${projectName}`)
  mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(ws, projectName, ".specify", "system-requirements"), { recursive: true })
  writeFileSync(
    join(ws, ".reqcoon", "projects", `${projectName}.json`),
    JSON.stringify({ id: projectName, name: projectName, root: projectName, base: ".specify" }),
  )
  writeFileSync(
    join(ws, projectName, ".specify", "system-requirements", `${projectName}.md`),
    `| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-TST-001 | Marker ${projectName} | Test | UC-TST-001 | verified |\n`,
  )
  return ws
}

function writeServerScript(
  dir: string,
  opts: { workspaceRoot: string; allowProject: string; identity: string; watchDisk?: boolean },
): string {
  const scriptPath = join(dir, "reqcoon-mcp-harness.mjs")
  const watchDisk = opts.watchDisk ?? true
  writeFileSync(
    scriptPath,
    `import { startReadOnlyMcpServer } from ${JSON.stringify(DIST_SERVER_URL)}
import { createMcpSelfReloadController } from ${JSON.stringify(DIST_RELOAD_URL)}

const reload = createMcpSelfReloadController({ watchDisk: ${String(watchDisk)} })
await startReadOnlyMcpServer(
  {
    workspaceRoot: ${JSON.stringify(opts.workspaceRoot)},
    allowProjects: [${JSON.stringify(opts.allowProject)}],
  },
  { input: process.stdin, output: process.stdout },
  reload ?? null,
)
`,
    "utf8",
  )
  const stampPath = join(dir, "build-identity.json")
  const stampTmp = `${stampPath}.tmp.${process.pid}`
  writeFileSync(
    stampTmp,
    `${JSON.stringify({ identity: opts.identity, builtAt: new Date().toISOString() }, null, 2)}\n`,
    "utf8",
  )
  renameSync(stampTmp, stampPath)
  return scriptPath
}

function toolPayloadText(frame: Record<string, unknown>): string {
  const result = frame.result as { content?: Array<{ text?: string }> } | undefined
  return result?.content?.[0]?.text ?? ""
}

function readProcEnv(pid: number): string {
  try {
    return readFileSync(`/proc/${pid}/environ`, "utf8")
  } catch {
    return ""
  }
}

test("reqcoon MCP server replaces itself in place across a rebuild and answers two chunked tools/call lines from the same pid (WF-REQ-05)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-mcp-reload-"))
  let child: ChildProcessWithoutNullStreams | undefined
  try {
    const ws1 = makeWorkspace(dir, "alpha")
    const ws2 = makeWorkspace(dir, "beta")
    const script = writeServerScript(dir, {
      workspaceRoot: ws1,
      allowProject: "alpha",
      identity: "1111111111111111",
      watchDisk: true,
    })
    child = spawn(process.execPath, [script], { stdio: ["pipe", "pipe", "pipe"] })
    const initialPid = child.pid!
    const reader = createFrameReader(child)

    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" })}\n`)
    const init = await reader.next()
    assert.deepEqual((init.result as { capabilities?: unknown }).capabilities, { tools: { listChanged: true } })

    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: {} } })}\n`,
    )
    const before = await reader.next()
    assert.match(toolPayloadText(before), /"alpha"/)

    // Rebuild on disk to v2 (serving "beta").
    writeServerScript(dir, {
      workspaceRoot: ws2,
      allowProject: "beta",
      identity: "2222222222222222",
      watchDisk: true,
    })
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      if (readProcEnv(initialPid).includes(`${MCP_BUILD_IDENTITY_ENV}=2222222222222222`)) break
      await new Promise((r) => setTimeout(r, 25))
    }
    assert.ok(readProcEnv(initialPid).includes(`${MCP_BUILD_IDENTITY_ENV}=2222222222222222`))
    assert.ok(readProcEnv(initialPid).includes(`${MCP_INITIALIZED_ENV}=1`))

    const chunk =
      `${JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: {} } })}\n` +
      `${JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: { project: "beta" } } })}\n`
    child.stdin.write(chunk)

    const ans3 = await reader.next()
    const ans4 = await reader.next()
    assert.equal(ans3.id, 3)
    assert.equal(ans4.id, 4)
    assert.match(toolPayloadText(ans3), /"id":\s*"beta"/)
    assert.match(toolPayloadText(ans4), /"id":\s*"beta"/)

    child.stdin.end()
    await new Promise<void>((resolveExit) => child!.once("exit", () => resolveExit()))
  } finally {
    child?.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("reqcoon MCP server drains two buffered calls before post-call execve and notifies when tool list hash differs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-mcp-drain-"))
  let child: ChildProcessWithoutNullStreams | undefined
  try {
    const ws1 = makeWorkspace(dir, "gamma")
    const ws2 = makeWorkspace(dir, "delta")
    const script = writeServerScript(dir, {
      workspaceRoot: ws1,
      allowProject: "gamma",
      identity: "aaaaaaaaaaaaaaaa",
      watchDisk: false,
    })
    child = spawn(process.execPath, [script], {
      stdio: ["pipe", "pipe", "pipe"],
      // Simulate coming back from an earlier build with a different tools hash.
      env: { ...process.env, [MCP_INITIALIZED_ENV]: "1", [MCP_TOOLS_HASH_ENV]: "0000000000000000" },
    })
    const initialPid = child.pid!
    const reader = createFrameReader(child)

    // Startup notification because tool hash differed from previous build.
    const notif = await reader.next()
    assert.equal(notif.method, "notifications/tools/list_changed")

    // Rebuild on disk, then send TWO calls in one chunk; both must answer before execve runs.
    writeServerScript(dir, {
      workspaceRoot: ws2,
      allowProject: "delta",
      identity: "bbbbbbbbbbbbbbbb",
      watchDisk: false,
    })
    const chunk =
      `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: {} } })}\n` +
      `${JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: {} } })}\n`
    child.stdin.write(chunk)

    const ans2 = await reader.next()
    const ans3 = await reader.next()
    assert.equal(ans2.id, 2)
    assert.equal(ans3.id, 3)
    assert.match(toolPayloadText(ans2), /"gamma"/)
    assert.match(toolPayloadText(ans3), /"gamma"/)

    // Next call runs on the new build with the same PID.
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: {} } })}\n`,
    )
    const ans4 = await reader.next()
    assert.equal(ans4.id, 4)
    assert.match(toolPayloadText(ans4), /"delta"/)
    assert.ok(readProcEnv(initialPid).includes(`${MCP_BUILD_IDENTITY_ENV}=bbbbbbbbbbbbbbbb`))

    child.stdin.end()
    await new Promise<void>((resolveExit) => child!.once("exit", () => resolveExit()))
  } finally {
    child?.kill()
    rmSync(dir, { recursive: true, force: true })
  }
})
