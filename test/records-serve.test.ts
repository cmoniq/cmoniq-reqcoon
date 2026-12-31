import assert from "node:assert/strict"
import { createServer } from "node:http"
import type { Server } from "node:http"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { writeRecordsAccessFile } from "../src/records/access-config.js"
import { serveRecords, RecordsServeError } from "../src/records/serve.js"

/**
 * The service of the records as a process.
 *
 * The database of the test is a small server that answers like a CouchDB does: the
 * service creates its database, reads its health and nothing else. The accesses come
 * from a directory of its own, and the login of the database is invented.
 */

/** A database that answers like a CouchDB does, without holding a document. */
async function startFakeCouchdb(): Promise<{ readonly endpoint: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    const path = request.url ?? "/"
    const known = path.startsWith("/reqcoon_records")
    const created = request.method === "PUT"
    response.writeHead(known ? (created ? 201 : 200) : 404, {
      "content-type": "application/json",
    })
    response.end(JSON.stringify({ ok: true }))
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
  const address = server.address()
  const port = typeof address === "object" && address !== null ? address.port : 0
  return {
    endpoint: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

/** An access directory with one client in it. */
function createAccessDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "reqcoon-records-access-"))
  writeRecordsAccessFile(directory, {
    clientId: "developer",
    token: "a-token-of-the-test-only",
    projects: [],
  })
  return directory
}

test("the service refuses to start without the login of the database (WF-REQ-09)", async () => {
  const directory = createAccessDirectory()
  try {
    await assert.rejects(
      () => serveRecords({ env: {}, accessDirectory: directory, port: 0 }),
      RecordsServeError,
    )
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test("the service refuses to start without an access directory", async () => {
  await assert.rejects(
    () =>
      serveRecords({
        env: {
          REQCOON_RECORDS_COUCHDB_USER: "records",
          REQCOON_RECORDS_COUCHDB_PASSWORD: "a-password-of-the-test-only",
        },
        accessDirectory: join(tmpdir(), "reqcoon-records-access-that-is-not-there"),
        port: 0,
      }),
    /access/i,
  )
})

test("the service starts, answers its health and closes again", async () => {
  const database = await startFakeCouchdb()
  const directory = createAccessDirectory()
  try {
    const handle = await serveRecords({
      endpoint: database.endpoint,
      username: "records",
      couchdbPassword: "a-password-of-the-test-only",
      accessDirectory: directory,
      port: 0,
    })
    const answer = await fetch(`${handle.url}/health`)
    assert.equal(answer.status, 200)
    const body = (await answer.json()) as { ok?: boolean; service?: string }
    assert.equal(body.ok, true)
    assert.equal(body.service, "reqcoon-records")
    await handle.close()
  } finally {
    rmSync(directory, { recursive: true, force: true })
    await database.close()
  }
})
