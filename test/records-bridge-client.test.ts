import test from "node:test"
import assert from "node:assert/strict"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  loadRecordsAccessFile,
  RecordsAccessConfigError,
} from "../src/records/access-config.js"
import { recordsConnection, readRecordsAs } from "../src/records/records-connection.js"

/**
 * The bridge of a client reads as the client that is named.
 *
 * A remote read-only bridge is the released Reqcoon: it reads the records of the
 * service as the client `reader` (or a configured custom scoped client), with its own
 * access file and with nothing else. The client decides what it may read, so the flag
 * that names it has to reach the connection — and a file that holds one access may not
 * carry the access of another client.
 *
 * The tests speak to a service of their own: a small HTTP server that answers with an
 * empty list and remembers the token it saw. The access file is written into a scratch
 * directory and the bridge runs with a home of its own, so that no access of the machine
 * is read and none is written.
 */

/** The token of the scoped reader's access — invented, of course. */
const READER_TOKEN = "a".repeat(64)

/** The access file of the scoped reader, in the directory that is named. */
function writeReaderAccess(directory: string, clientId = "reader"): string {
  const path = join(directory, `${clientId}.json`)
  writeFileSync(
    path,
    `${JSON.stringify({ clientId, token: READER_TOKEN, projects: ["maple"] }, null, 2)}\n`,
    { mode: 0o600 },
  )
  chmodSync(path, 0o600)
  return path
}

/** A service that answers with an empty list and remembers the token it saw. */
async function startFakeService(): Promise<{
  url: string
  tokens: string[]
  close: () => Promise<void>
}> {
  const tokens: string[] = []
  const server = createServer((req, res) => {
    tokens.push(typeof req.headers.authorization === "string" ? req.headers.authorization : "")
    req.on("data", () => undefined)
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({ ok: true, value: { records: [], hasMore: false } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    tokens,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

/** The environment of the bridge: a home of its own and nothing of the machine. */
function bridgeEnvironment(home: string, url: string, accessFile: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? "",
    HOME: home,
    REQCOON_CACHE_DIR: join(home, "cache"),
    REQCOON_RECORDS_URL: url,
    REQCOON_RECORDS_ACCESS_FILE: accessFile,
  }
}

/** Run the bridge of the CLI with the arguments that are named, call one tool, and wait for its end. */
async function runBridge(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): Promise<{ code: number; stderr: string }> {
  const child = spawn(process.execPath, [join(process.cwd(), "dist/src/cli.js"), "mcp", ...args], {
    env,
    stdio: ["pipe", "pipe", "pipe"],
  })
  let stderr = ""
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString()
  })
  // The bridge reads the records for a tool call. The end of the input closes the bridge once
  // the answer is there; a refused start closes the output without one.
  child.stdout.once("data", () => child.stdin.end())
  child.stdin.on("error", () => {})
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "reqcoon_project_summary", arguments: {} } })}\n`,
  )
  const code = await new Promise<number>((resolve) => {
    child.on("close", (value) => resolve(value ?? 0))
  })
  return { code, stderr }
}

test("the access file of a client is read alone", () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const registry = loadRecordsAccessFile(writeReaderAccess(home))
    assert.deepEqual([...registry.clientIds()], ["reader"], "the file holds one client")
    assert.equal(registry.access("developer"), undefined, "no other client is in it")
    assert.equal(registry.access("reader")?.token, READER_TOKEN)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("an access file that others may read is refused", () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const path = writeReaderAccess(home)
    chmodSync(path, 0o644)
    assert.throws(
      () => loadRecordsAccessFile(path),
      (error: unknown) =>
        error instanceof RecordsAccessConfigError && error.message.includes("may be read by others"),
      "an access that others may read was accepted",
    )
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("the connection of the client comes from its own file", () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const accessFile = writeReaderAccess(home)
    const connection = recordsConnection("reader", {
      accessFile,
      endpoint: "http://127.0.0.1:4180",
    })
    assert.equal(connection?.access, READER_TOKEN, "the token of the file is the access")
    assert.equal(
      recordsConnection("developer", { accessFile, endpoint: "http://127.0.0.1:4180" }),
      undefined,
      "the developer has no access in the file of the scoped reader",
    )
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("the records are read with the token of the file", async () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const accessFile = writeReaderAccess(home)
    const seen: string[] = []
    const records = await readRecordsAs("reader", {
      accessFile,
      endpoint: "http://127.0.0.1:4180",
      fetchImpl: async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers)
        seen.push(headers.get("authorization") ?? "")
        return new Response(JSON.stringify({ ok: true, value: { records: [], hasMore: false } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      },
    })
    assert.equal(records.available, true, "the records came from the service")
    assert.deepEqual([...new Set(seen)], [`Bearer ${READER_TOKEN}`], "the service saw the token of the scoped reader and no other")
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("the bridge reads as the client that is named", async () => {
  const service = await startFakeService()
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-home-"))
  try {
    const accessFile = writeReaderAccess(home)
    const run = await runBridge(
      ["--readonly", "--client", "reader", "--allow", "maple"],
      bridgeEnvironment(home, service.url, accessFile),
    )
    assert.equal(run.code, 0, `the bridge ended with ${run.stderr}`)
    assert.ok(service.tokens.length > 0, "the service was asked for the records")
    assert.deepEqual(
      [...new Set(service.tokens)],
      [`Bearer ${READER_TOKEN}`],
      "the service saw the token of the scoped reader and nothing else",
    )
  } finally {
    rmSync(home, { recursive: true, force: true })
    await service.close()
  }
})

test("the bridge reads as a custom project-scoped client declared in its access file", async () => {
  const service = await startFakeService()
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-custom-"))
  try {
    const accessFile = writeReaderAccess(home, "custom-bot")
    const run = await runBridge(
      ["--readonly", "--client", "custom-bot", "--allow", "maple"],
      bridgeEnvironment(home, service.url, accessFile),
    )
    assert.equal(run.code, 0, `the bridge ended with ${run.stderr}`)
    assert.deepEqual([...new Set(service.tokens)], [`Bearer ${READER_TOKEN}`])
  } finally {
    rmSync(home, { recursive: true, force: true })
    await service.close()
  }
})

test("the bridge without a client asks for no access", async () => {
  const service = await startFakeService()
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-home-"))
  try {
    const accessFile = writeReaderAccess(home)
    const run = await runBridge(["--readonly"], bridgeEnvironment(home, service.url, accessFile))
    assert.equal(run.code, 0, `the bridge ended with ${run.stderr}`)
    assert.deepEqual(service.tokens, [], "the service was not asked: the file is not for that client")
  } finally {
    rmSync(home, { recursive: true, force: true })
    await service.close()
  }
})

test("a client that is not known is refused", async () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-home-"))
  try {
    const accessFile = writeReaderAccess(home)
    const run = await runBridge(
      ["--readonly", "--client", "nosuchclient"],
      bridgeEnvironment(home, "http://127.0.0.1:4180", accessFile),
    )
    assert.equal(run.code, 2, "the bridge refused the client")
    assert.ok(run.stderr.includes("nosuchclient"), `the refusal names the client: ${run.stderr}`)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
