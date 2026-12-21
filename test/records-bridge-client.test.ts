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
 * Marvin's bridge on the board is the released Reqcoon: it reads the records of the
 * service as the client marvin, with his own access file and with nothing else. The
 * client decides what he may read, so the flag that names him has to reach the
 * connection — and a file that holds one access may not carry the access of another
 * client.
 *
 * The tests speak to a service of their own: a small HTTP server that answers with an
 * empty list and remembers the token it saw. The access file is written into a scratch
 * directory and the bridge runs with a home of its own, so that no access of the machine
 * is read and none is written.
 */

/** The token of Marvin's access — invented, of course. */
const MARVIN_TOKEN = "a".repeat(64)

/** The access file of Marvin, in the directory that is named. */
function writeMarvinAccess(directory: string): string {
  const path = join(directory, "marvin.json")
  writeFileSync(
    path,
    `${JSON.stringify({ clientId: "marvin", token: MARVIN_TOKEN, projects: ["marvin"] }, null, 2)}\n`,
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

/** Run the bridge of the CLI with the arguments that are named and wait for its end. */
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
  child.stdout.resume()
  // The end of the input closes the bridge; it has read the records by then.
  child.stdin.end()
  const code = await new Promise<number>((resolve) => {
    child.on("close", (value) => resolve(value ?? 0))
  })
  return { code, stderr }
}

test("the access file of a client is read alone", () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const registry = loadRecordsAccessFile(writeMarvinAccess(home))
    assert.deepEqual([...registry.clientIds()], ["marvin"], "the file holds one client")
    assert.equal(registry.access("developer"), undefined, "no other client is in it")
    assert.equal(registry.access("marvin")?.token, MARVIN_TOKEN)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("an access file that others may read is refused", () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const path = writeMarvinAccess(home)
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

test("the connection of the client comes from his own file", () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const accessFile = writeMarvinAccess(home)
    const connection = recordsConnection("marvin", {
      accessFile,
      endpoint: "http://127.0.0.1:4180",
    })
    assert.equal(connection?.access, MARVIN_TOKEN, "the token of the file is the access")
    assert.equal(
      recordsConnection("developer", { accessFile, endpoint: "http://127.0.0.1:4180" }),
      undefined,
      "the developer has no access in the file of Marvin",
    )
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("the records are read with the token of the file", async () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-access-"))
  try {
    const accessFile = writeMarvinAccess(home)
    const seen: string[] = []
    const records = await readRecordsAs("marvin", {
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
    assert.deepEqual(seen, [`Bearer ${MARVIN_TOKEN}`], "the service saw the token of Marvin")
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test("the bridge reads as the client that is named", async () => {
  const service = await startFakeService()
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-home-"))
  try {
    const accessFile = writeMarvinAccess(home)
    const run = await runBridge(
      ["--readonly", "--client", "marvin", "--allow", "marvin"],
      bridgeEnvironment(home, service.url, accessFile),
    )
    assert.equal(run.code, 0, `the bridge ended with ${run.stderr}`)
    assert.ok(service.tokens.length > 0, "the service was asked for the records")
    assert.deepEqual(
      [...new Set(service.tokens)],
      [`Bearer ${MARVIN_TOKEN}`],
      "the service saw the token of Marvin and nothing else",
    )
  } finally {
    rmSync(home, { recursive: true, force: true })
    await service.close()
  }
})

test("the bridge without a client asks for no access", async () => {
  const service = await startFakeService()
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-home-"))
  try {
    const accessFile = writeMarvinAccess(home)
    await runBridge(["--readonly"], bridgeEnvironment(home, service.url, accessFile))
    assert.deepEqual(service.tokens, [], "the service was not asked: the file is not for that client")
  } finally {
    rmSync(home, { recursive: true, force: true })
    await service.close()
  }
})

test("a client that is not known is refused", async () => {
  const home = mkdtempSync(join(tmpdir(), "reqcoon-bridge-home-"))
  try {
    const accessFile = writeMarvinAccess(home)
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
