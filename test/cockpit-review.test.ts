import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, rmSync } from "node:fs"
import { join } from "node:path"
import { evaluateWorkspace, writeTestResultFile } from "../src/index.js"
import { localRecordsPath } from "../src/records/local-records.js"
import { startCockpitWithLocalRecords, startCockpitWithRecords } from "./records-service-fixture.js"
import { makeReviewWorkspace } from "./review-workspace.js"

/**
 * The review of a human, as the Cockpit writes it (WF-REQ-02).
 *
 * The review goes into the service of the records (or `.reqcoon/records.db` when no
 * service is configured, SRQ-REQ-080) — never into a spec file of the workspace —
 * and only the developer that is logged in may record one.
 * Proves TST-REQ-020, TST-REQ-043, TST-REQ-080 — the system requirements whose proof this suite carries.
 */

type ReviewResponse = {
  ok: boolean
  error?: string
  count?: number
  unknownSrqIds?: string[]
  report?: ReturnType<typeof evaluateWorkspace>
}

/** Send a review to the Cockpit and read its answer. */
async function postReview(
  url: string, token: string, body: unknown,
  options: { csrf?: boolean; raw?: string; cookie?: string } = {},
): Promise<{ status: number; body: ReviewResponse }> {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (options.csrf !== false) headers["X-CSRF-Token"] = token
  if (options.cookie) headers["Cookie"] = options.cookie
  const res = await fetch(`${url}/api/review`, {
    method: "POST",
    headers,
    body: options.raw ?? JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as ReviewResponse }
}

test("POST /api/review refuses a request without CSRF, with a broken body, or with an invalid payload", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const noCsrf = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled" }, { csrf: false, cookie })
    assert.equal(noCsrf.status, 403)

    const malformed = await postReview(server.url, server.csrfToken, undefined, { raw: "{not json", cookie })
    assert.equal(malformed.status, 400)
    assert.equal(malformed.body.error, "Invalid JSON payload.")

    const invalidStatus = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "approved" }, { cookie })
    assert.equal(invalidStatus.status, 400)
    assert.match(invalidStatus.body.error ?? "", /fulfilled/)

    const missingSystem = await postReview(server.url, server.csrfToken, { status: "fulfilled" }, { cookie })
    assert.equal(missingSystem.status, 400)

    const emptySrqIds = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", srqIds: [] }, { cookie })
    assert.equal(emptySrqIds.status, 400)

    const badSrqIds = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", srqIds: [42] }, { cookie })
    assert.equal(badSrqIds.status, 400)

    const longNote = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", note: "x".repeat(501) }, { cookie })
    assert.equal(longNote.status, 400)

    const unknownSystem = await postReview(server.url, server.csrfToken, { systemId: "nope", status: "fulfilled" }, { cookie })
    assert.equal(unknownSystem.status, 404)

    const unknownSrq = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", srqIds: ["SRQ-DEM-404"] }, { cookie })
    assert.equal(unknownSrq.status, 400)
    assert.deepEqual(unknownSrq.body.unknownSrqIds, ["SRQ-DEM-404"])
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("POST /api/review records a fulfilment even when a linked file is missing", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const res = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", srqIds: ["SRQ-DEM-002"] }, { cookie })
    // The decision of the developer is recorded: the evidence speaks against it, it does
    // not refuse it.
    assert.equal(res.status, 200)
    assert.equal(res.body.ok, true)
    assert.equal(res.body.count, 1)
    const srq = res.body.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-002")!
    assert.equal(srq.alignmentReview.human, "fulfilled")
    // The state of the machine stays what it was: the missing file still drifts it.
    assert.equal(srq.alignmentState, "drifted")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("POST /api/review records a fulfilment even when the functional test fails", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    writeTestResultFile(join(dir, ".alignment/test-results/demo.json"), {
      schemaVersion: 1,
      system: "demo",
      generatedAt: new Date().toISOString(),
      command: "npm test",
      status: "failed",
      exitCode: 1,
      durationMs: 1200,
      output: "not ok 1 - demo works",
      cases: [{ srq: "SRQ-DEM-001", status: "failed", exitCode: 1 }],
    })

    const cookie = await server.login()
    const res = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", srqIds: ["SRQ-DEM-001"] }, { cookie })
    // The decision of the developer is recorded: the red test speaks against it, it does
    // not refuse it.
    assert.equal(res.status, 200)
    assert.equal(res.body.count, 1)
    const srq = res.body.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq.alignmentReview.human, "fulfilled")
    // The state of the machine stays what it was: the red test still drifts it.
    assert.equal(srq.testStatus, "failed")
    assert.equal(srq.alignmentState, "drifted")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a bulk fulfilment leaves out the requirements the evidence speaks against", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const res = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled" }, { cookie })
    assert.equal(res.status, 200)
    assert.equal(res.body.count, 1)
    const srqs = res.body.report!.systems[0]!.srqs
    assert.equal(srqs.find((s) => s.id === "SRQ-DEM-001")!.alignmentReview.human, "fulfilled")
    assert.equal(srqs.find((s) => s.id === "SRQ-DEM-002")!.alignmentReview.human, "unreviewed")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("POST /api/review records the human decision in the service and the report carries it", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const fulfilled = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "fulfilled", srqIds: ["SRQ-DEM-001"] }, { cookie })
    assert.equal(fulfilled.status, 200)
    assert.equal(fulfilled.body.ok, true)
    assert.equal(fulfilled.body.count, 1)
    const srq = fulfilled.body.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq.alignmentReview.human, "fulfilled")
    // The decision of the human does not change the state of the machine.
    assert.equal(srq.alignmentState, "stale")
    assert.equal(fulfilled.body.report!.systems[0]!.rollup.humanAlignmentFulfilled, 1)

    // A second decision replaces the first one.
    const violated = await postReview(server.url, server.csrfToken, { systemId: "demo", status: "violated", srqIds: ["SRQ-DEM-001"] }, { cookie })
    assert.equal(violated.status, 200)
    const srq2 = violated.body.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq2.alignmentReview.human, "violated")
    // A violated decision does not make the requirement drifted either.
    assert.equal(srq2.alignmentState, "stale")
    assert.equal(violated.body.report!.systems[0]!.rollup.humanAlignmentViolated, 1)

    // The decision survives a re-read of the workspace: it lives in the service, not in
    // a file of the workspace.
    const reread = (await (await fetch(`${server.url}/api/report`, { headers: { Cookie: cookie } })).json()) as ReturnType<typeof evaluateWorkspace>
    assert.equal(reread.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!.alignmentReview.human, "violated")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("POST /api/review refuses a payload above the size cap", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const huge = JSON.stringify({ systemId: "demo", status: "fulfilled", note: "x".repeat(300 * 1024) })
    const res = await postReview(server.url, server.csrfToken, undefined, { raw: huge, cookie })
    assert.equal(res.status, 413)
    assert.equal(res.body.error, "Request body too large.")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("Cockpit writes and reads back human reviews in local .reqcoon/records.db when no service is configured (SRQ-REQ-080, WF-REQ-02)", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithLocalRecords(dir)
  try {
    const cookie = await server.login()

    const reqRev = await fetch(`${server.url}/api/requirement-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": server.csrfToken, Cookie: cookie },
      body: JSON.stringify({ systemId: "demo", targetId: "SRQ-DEM-001", status: "accepted" }),
    })
    const reqRevText = await reqRev.text()
    assert.equal(reqRev.status, 200, reqRevText)
    const reqRevBody = JSON.parse(reqRevText) as { ok: boolean; report?: ReturnType<typeof evaluateWorkspace> }
    assert.equal(reqRevBody.ok, true)
    assert.equal(reqRevBody.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!.requirementReview.human, "accepted")

    const alignRev = await postReview(
      server.url,
      server.csrfToken,
      { systemId: "demo", status: "fulfilled", srqIds: ["SRQ-DEM-001"] },
      { cookie },
    )
    assert.equal(alignRev.status, 200)
    assert.equal(alignRev.body.ok, true)
    assert.equal(existsSync(localRecordsPath(dir)), true, "local .reqcoon/records.db must be created")

    const reread = (await (
      await fetch(`${server.url}/api/report`, { headers: { Cookie: cookie } })
    ).json()) as ReturnType<typeof evaluateWorkspace>
    const srq = reread.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq.requirementReview.human, "accepted")
    assert.equal(srq.alignmentReview.human, "fulfilled")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
