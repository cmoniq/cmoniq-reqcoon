import assert from "node:assert/strict"
import test from "node:test"
import { RecordsClient } from "../src/records/client.js"
import { CouchdbRecordsStore } from "../src/records/couchdb-store.js"
import { RecordsUnavailableError } from "../src/records/errors.js"
import { RECORDS_TIMEOUT_MS } from "../src/records/records-connection.js"
import { sampleAuditReport } from "./records-samples.js"

/** Ref'd fallback ceiling so Node 22 node:test does not drain the loop while awaiting unref'd AbortSignal.timeout(). */
const MOCK_TIMEOUT_KEEPALIVE_MS = 5_000

test("RecordsClient classifies a timeout during response body reading as RecordsUnavailableError instead of internal refusal", async () => {
  const fetchImpl: typeof fetch = async (_url, init) => {
    const signal = init?.signal
    return {
      ok: true,
      status: 200,
      json: () =>
        new Promise((_resolve, reject) => {
          const keepAlive = setTimeout(() => {}, MOCK_TIMEOUT_KEEPALIVE_MS)
          const onAbort = () => {
            clearTimeout(keepAlive)
            const err = new DOMException("The operation was aborted due to timeout", "TimeoutError")
            reject(err)
          }
          if (signal?.aborted) onAbort()
          else signal?.addEventListener("abort", onAbort, { once: true })
        }),
    } as unknown as Response
  }

  const client = new RecordsClient({
    endpoint: "http://127.0.0.1:4180",
    access: "test-token",
    timeoutMs: 40,
    fetchImpl,
  })

  await assert.rejects(
    () => client.listRecords({ limit: 200 }),
    (error: unknown) => error instanceof RecordsUnavailableError,
    "body-read timeout must surface as RecordsUnavailableError, not generic RecordsError(internal)",
  )
})

test("CouchdbRecordsStore.list bounds _all_docs by <kind>: prefix when filter.kind is set", async () => {
  const seenUrls: string[] = []
  const sample = sampleAuditReport()
  const fetchImpl: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input.toString()
    seenUrls.push(url)
    return new Response(
      JSON.stringify({
        rows: [{ id: sample.id, doc: { _id: sample.id, _rev: "1-abc", ...sample } }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )
  }

  const store = new CouchdbRecordsStore({
    endpoint: "http://127.0.0.1:5984",
    database: "reqcoon_records",
    username: "u",
    couchdbPassword: "p",
    fetchImpl,
  })

  const page = await store.list({ kind: "audit-report", limit: 50 })
  assert.equal(page.records.length, 1)
  assert.equal(seenUrls.length, 1)
  const parsed = new URL(seenUrls[0]!)
  assert.equal(parsed.searchParams.get("startkey"), JSON.stringify("audit-report:"))
  assert.equal(parsed.searchParams.get("endkey"), JSON.stringify("audit-report:\ufff0"))
  assert.equal(parsed.searchParams.get("skip"), null)

  // Page 2 within the same kind advances startkey to the cursor with skip=1 while keeping endkey.
  seenUrls.length = 0
  await store.list({ kind: "audit-report", cursor: "audit-report:0000", limit: 50 })
  assert.equal(seenUrls.length, 1)
  const paged = new URL(seenUrls[0]!)
  assert.equal(paged.searchParams.get("startkey"), JSON.stringify("audit-report:0000"))
  assert.equal(paged.searchParams.get("endkey"), JSON.stringify("audit-report:\ufff0"))
  assert.equal(paged.searchParams.get("skip"), "1")

  // A cursor past the kind's upper bound short-circuits without sending an invalid CouchDB range.
  seenUrls.length = 0
  const past = await store.list({ kind: "audit-report", cursor: "system-version:0000", limit: 50 })
  assert.equal(past.records.length, 0)
  assert.equal(past.hasMore, false)
  assert.equal(seenUrls.length, 0)

  // Unfiltered list keeps scanning the whole DB without endkey.
  seenUrls.length = 0
  await store.list({ limit: 50 })
  assert.equal(seenUrls.length, 1)
  const unfiltered = new URL(seenUrls[0]!)
  assert.equal(unfiltered.searchParams.get("startkey"), null)
  assert.equal(unfiltered.searchParams.get("endkey"), null)
  assert.equal(unfiltered.searchParams.get("skip"), null)
})

test("RECORDS_TIMEOUT_MS allows large multi-megabyte system-version pages over remote links (>= 15000ms)", () => {
  assert.ok(
    RECORDS_TIMEOUT_MS >= 15_000,
    `expected RECORDS_TIMEOUT_MS >= 15000ms, got ${RECORDS_TIMEOUT_MS}ms`,
  )
})
