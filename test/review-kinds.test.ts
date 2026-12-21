import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { evaluateWorkspace, formatShowText, showRequirements } from "../src/index.js"
import { requirementReviewView } from "../src/core/review-states.js"
import {
  auditReportFor,
  emptyRecords,
  recordsWithAudits,
  recordsWithRequirementReviews,
  unavailableRecords,
} from "./records-helper.js"
import { reviewsOf } from "./review-kinds-fixture.js"
import { startCockpitWithRecords } from "./records-service-fixture.js"
import { makeReviewWorkspace } from "./review-workspace.js"

/**
 * The two kinds of review, apart.
 *
 * The requirement review says whether the requirement itself is good; the alignment
 * review says whether the product fulfils it. Each of them is made twice — once by the
 * human and once by the agent — and the Cockpit shows the four apart: one review never
 * stands in for another, and one never changes another (SRQ-REQ-070).
 *
 * This suite carries the proof of the checks of the task: the developer records both
 * human reviews, "unreviewed" says exactly what SRQ-REQ-071 says, and the rollup and
 * `reqcoon show` name the kinds separately. The panel and the filters are proved in
 * `review-kinds-panel.test.ts`.
 */

/** The answer of the Cockpit to a write. */
interface WriteAnswer {
  ok: boolean
  error?: string
  count?: number
  queued?: number
  report?: ReturnType<typeof evaluateWorkspace>
}

/** Send a write to the Cockpit and read its answer. */
async function post(
  url: string,
  path: string,
  token: string,
  cookie: string,
  body: unknown,
): Promise<{ status: number; body: WriteAnswer }> {
  const res = await fetch(`${url}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": token,
      Cookie: cookie,
    },
    body: JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as WriteAnswer }
}

test("the developer records a human requirement review and a human alignment review", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()

    // The requirement review: the human says whether the requirement itself is good.
    const accepted = await post(server.url, "/api/requirement-review", server.csrfToken, cookie, {
      systemId: "demo",
      status: "accepted",
      targetId: "SRQ-DEM-001",
    })
    assert.equal(accepted.status, 200)
    assert.equal(accepted.body.ok, true)
    assert.equal(accepted.body.count, 1)

    // The alignment review: the human says whether the product fulfils it.
    const fulfilled = await post(server.url, "/api/review", server.csrfToken, cookie, {
      systemId: "demo",
      status: "fulfilled",
      srqIds: ["SRQ-DEM-001"],
    })
    assert.equal(fulfilled.status, 200)

    // The report shows the two kinds apart: neither one stands in for the other.
    const srq = fulfilled.body.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq.requirementReview.human, "accepted")
    assert.equal(srq.alignmentReview.human, "fulfilled")
    assert.equal(srq.requirementReview.state, "accepted")
    assert.equal(srq.alignmentReview.state, "fulfilled")

    // The rollup counts the two kinds apart as well.
    const rollup = fulfilled.body.report!.systems[0]!.rollup
    assert.equal(rollup.humanRequirementAccepted, 1)
    assert.equal(rollup.humanAlignmentFulfilled, 1)

    // The decision lives in the service of the records: a re-read of the workspace
    // brings it back.
    const reread = (await (await fetch(`${server.url}/api/report`, { headers: { Cookie: cookie } })).json()) as ReturnType<typeof evaluateWorkspace>
    const rereadSrq = reread.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(rereadSrq.requirementReview.human, "accepted")
    assert.equal(rereadSrq.alignmentReview.human, "fulfilled")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the requirement review reaches a product requirement, an epic, a use case and a requirement", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    for (const targetId of ["PRQ-DEM-001", "EPI-DEM-001", "UC-DEM-001", "SRQ-DEM-001"]) {
      const res = await post(server.url, "/api/requirement-review", server.csrfToken, cookie, {
        systemId: "demo",
        status: "accepted",
        targetId,
      })
      assert.equal(res.status, 200, `the requirement review of ${targetId} must be recorded`)
    }
    const unknown = await post(server.url, "/api/requirement-review", server.csrfToken, cookie, {
      systemId: "demo",
      status: "accepted",
      targetId: "UC-DEM-999",
    })
    assert.equal(unknown.status, 404)
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a disputed requirement carries its reason", async () => {
  const dir = makeReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const withoutReason = await post(server.url, "/api/requirement-review", server.csrfToken, cookie, {
      systemId: "demo",
      status: "disputed",
      targetId: "SRQ-DEM-001",
    })
    assert.equal(withoutReason.status, 400)
    assert.match(withoutReason.body.error ?? "", /reason/)

    const withReason = await post(server.url, "/api/requirement-review", server.csrfToken, cookie, {
      systemId: "demo",
      status: "disputed",
      targetId: "SRQ-DEM-001",
      reason: "The requirement says nothing about the failure.",
    })
    assert.equal(withReason.status, 200)
    const srq = withReason.body.report!.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq.requirementReview.human, "disputed")
    assert.equal(srq.requirementReview.review?.reason, "The requirement says nothing about the failure.")
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("unreviewed is what SRQ-REQ-071 says: neither a human nor an agentic requirement review", () => {
  // Nobody looked at the requirement: it is unreviewed.
  const neither = requirementReviewView(emptyRecords(), "SRQ-DEM-001", "hash")
  assert.equal(neither.human, "unreviewed")
  assert.equal(neither.agentic, "unaudited")
  assert.equal(neither.state, "unreviewed")

  // Only the agent looked at it: the human column shows the absence, the review keeps
  // the verdict of the agent.
  const audited = requirementReviewView(
    recordsWithAudits([
      auditReportFor(
        { id: "SRQ-DEM-001", srqHash: "hash", impl: [], tests: [], docs: [] },
        {
          system: "demo",
          requirementReview: {
            verdict: "sound",
            findings: [],
            confidence: 90,
            evidence: "The wording of the requirement is clear.",
          },
        },
      ),
    ]),
    "SRQ-DEM-001",
    "hash",
  )
  assert.equal(audited.human, "unreviewed")
  assert.equal(audited.agentic, "sound")
  assert.equal(audited.state, "sound")

  // Only the human looked at it: the verdict of the human wins.
  const reviewed = requirementReviewView(
    recordsWithRequirementReviews([
      {
        system: "demo",
        srq: "SRQ-DEM-001",
        status: "accepted",
        reviewedAt: "2026-12-01T10:00:00.000Z",
        srqHash: "hash",
      },
    ]),
    "SRQ-DEM-001",
    "hash",
  )
  assert.equal(reviewed.human, "accepted")
  assert.equal(reviewed.agentic, "unaudited")
  assert.equal(reviewed.state, "accepted")

  // A service that cannot be read is unavailable: nobody reviewed nothing.
  const unreadable = requirementReviewView(unavailableRecords(), "SRQ-DEM-001", "hash")
  assert.equal(unreadable.human, "unavailable")
  assert.equal(unreadable.state, "unavailable")
})

test("the report shows a requirement that nobody reviewed as unreviewed", () => {
  const dir = makeReviewWorkspace()
  try {
    const report = evaluateWorkspace(dir, undefined, undefined, emptyRecords())
    const srq = report.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!
    assert.equal(srq.requirementReview.human, "unreviewed")
    assert.equal(srq.requirementReview.agentic, "unaudited")
    assert.equal(srq.requirementReview.state, "unreviewed")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the rollup and reqcoon show name the kinds of review separately", () => {
  const dir = makeReviewWorkspace()
  try {
    const records = reviewsOf(dir, {
      requirement: { srq: "SRQ-DEM-001", status: "accepted" },
      alignment: { srq: "SRQ-DEM-001", status: "fulfilled" },
    })
    const report = evaluateWorkspace(dir, undefined, undefined, records)

    // The rollup counts the kinds apart: a number of one kind never counts for another.
    assert.equal(report.rollup.humanRequirementAccepted, 1)
    assert.equal(report.rollup.humanRequirementDisputed, 0)
    assert.equal(report.rollup.humanRequirementUnreviewed, 1)
    assert.equal(report.rollup.humanAlignmentFulfilled, 1)
    assert.equal(report.rollup.humanAlignmentViolated, 0)
    assert.equal(report.rollup.humanAlignmentUnreviewed, 1)
    assert.equal(report.rollup.agenticRequirementUnaudited, 2)
    assert.equal(report.rollup.agenticAlignmentUnaudited, 2)

    // The show names the kinds apart too: one line for the requirement review, one for
    // the alignment review.
    const text = formatShowText(showRequirements(dir, { ids: ["SRQ-DEM-001"], records }))
    assert.match(text, /Requirement review: human=accepted, agent=unaudited, state=accepted/)
    assert.match(text, /Alignment review: human=fulfilled, agent=unaudited, state=fulfilled/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
