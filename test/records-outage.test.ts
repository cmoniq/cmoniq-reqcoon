import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:net"
import { CouchdbRecordsStore, RECORDS_DATABASE_NAME } from "../src/records/couchdb-store.js"
import { RecordsService } from "../src/records/service.js"
import { RecordsUnavailableError } from "../src/records/errors.js"
import { sampleAuditReport, sampleSystemVersion, SAMPLE_ACCESS } from "./records-samples.js"

/**
 * What the service answers when the database cannot be reached.
 *
 * The database is the only place of the records: when it is gone, the records are
 * unavailable — never missing, never an empty list, and never a file.
 */

/** Find a port on the loopback that nothing listens on. */
async function findClosedPort(): Promise<number> {
  const server = createServer()
  const port = await new Promise<number>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (address === null || typeof address === "string") {
        server.close()
        reject(new Error("the loopback did not hand out a port"))
        return
      }
      resolve(address.port)
    })
  })
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return port
}

test("an unreachable database is an error and never an empty result", async () => {
  const port = await findClosedPort()
  const store = new CouchdbRecordsStore({
    endpoint: `http://127.0.0.1:${port}`,
    database: "reqcoon_records",
    username: "nobody",
    couchdbPassword: "nothing",
    timeoutMs: 2000,
  })
  const service = new RecordsService({ store })

  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.reqoncile, sampleAuditReport()),
    (error: unknown) => error instanceof RecordsUnavailableError,
    "the write did not fail",
  )
  await assert.rejects(
    () => service.listRecords(SAMPLE_ACCESS.reqoncile, { limit: 10 }),
    (error: unknown) => error instanceof RecordsUnavailableError,
    "the list answered instead of failing",
  )
  await assert.rejects(
    () => service.getRecord(SAMPLE_ACCESS.reqoncile, "audit-report:0000"),
    (error: unknown) => error instanceof RecordsUnavailableError,
    "the read did not fail",
  )

  const health = await service.health()
  assert.equal(health.ok, false)
  assert.equal(health.backend, "couchdb")
})

test("the database of the service is its own", () => {
  // The database of `rattorney` holds the request records; the records of Reqcoon live
  // in a database of their own, and no client of it ever sees the login.
  assert.equal(RECORDS_DATABASE_NAME, "reqcoon_records")
  assert.notEqual(RECORDS_DATABASE_NAME, "rattorney_requests")
})
