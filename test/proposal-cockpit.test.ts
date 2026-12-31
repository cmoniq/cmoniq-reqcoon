import test, { beforeEach } from "node:test"
import assert from "node:assert/strict"
import { rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { click, renderCockpitInDom } from "./dom.js"
import { useTestCache } from "./cache-env.js"
import { makeReviewWorkspace } from "./review-workspace.js"
import { startCockpitWithRecords, findAwayEndpoint } from "./records-service-fixture.js"
import { startCockpitServer } from "../src/index.js"
import { readSrqDir } from "../src/core/parser.js"
import { hashSrqDefinition } from "../src/core/hash.js"
import { evaluateWorkspace } from "../src/index.js"
import { proposalRecord, recordsWithProposals } from "./records-helper.js"
import { SAMPLE_ACCESS } from "./records-samples.js"
import { proposalViewsOfWorkspace } from "../src/ui/proposal-view.js"
import { offlineStore } from "../src/records/offline-cache.js"
import { RECORDS_COLLECTION, collectUniqueAcross } from "../src/store/offline/outbox.js"
import type { OutboxEntry } from "../src/store/offline/outbox.js"

/**
 * The proposals in the Cockpit of Reqcoon.
 *
 * A proposal stands next to the requirement it changes: the page shows the text of today
 * beside the proposed text, and the developer accepts or rejects it. While the service is
 * away the decision waits in the local outbox, and a decision whose facts do not hold any
 * more is parked as a conflict instead of being carried into the service.
 *
 * The workspace and the data are invented: the tests never touch the store of the machine.
 */

/** The text that the proposal wants to see in the requirement. */
const PROPOSED_TEXT = "The demo works twice as well."

// Every test gets a cache of its own: the snapshot of the records is shared by the
// workspaces of a machine, and a test that read the records of another test would decide
// about a proposal that is not its own.
beforeEach(() => {
  useTestCache()
})

/** The requirement of the workspace that the proposals are about. */
const TARGET = "SRQ-DEM-001"

/** The hash of the text of a requirement as it is in the workspace today. */
function currentHashOf(workspaceRoot: string, id: string): string {
  const rows = readSrqDir([join(workspaceRoot, ".specify/system-requirements")], workspaceRoot)
  const row = rows.find((entry) => entry.id === id)
  assert.ok(row, `the workspace must hold ${id}`)
  return hashSrqDefinition(row)
}

/** A proposal about the requirement of the workspace, made on the facts of today. */
function aProposal(workspaceRoot: string, facts?: string) {
  return proposalRecord({
    system: "demo",
    target: TARGET,
    newText: PROPOSED_TEXT,
    facts: facts ?? currentHashOf(workspaceRoot, TARGET),
    proposer: "agent",
    reason: "The wording does not say what the demo does.",
  })
}

/** Log in at the Cockpit and return the cookie of the session. */
async function loginAt(url: string, csrfToken: string): Promise<string> {
  const answer = await fetch(`${url}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify({ user: "developer", password: "the password of the developer" }),
  })
  const cookie = (answer.headers.get("set-cookie") ?? "").split(";")[0] ?? ""
  assert.notEqual(cookie, "", "the login of the developer did not give a session")
  return cookie
}

/** Send a decision about a proposal to the Cockpit. */
async function postDecision(
  url: string,
  csrfToken: string,
  cookie: string,
  body: unknown,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const answer = await fetch(`${url}/api/proposal-decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken, cookie },
    body: JSON.stringify(body),
  })
  return { status: answer.status, payload: (await answer.json()) as Record<string, unknown> }
}

/** The decisions that wait in the local outbox of the workspace. */
function queuedDecisions(workspaceRoot: string): OutboxEntry[] {
  const store = offlineStore({ workspaceRoot })
  return collectUniqueAcross(store.listOutboxes(), RECORDS_COLLECTION)
    .map(({ entry }) => entry)
    .filter((entry) => (entry.latest as { kind?: string } | undefined)?.kind === "proposal-decision")
}

/** Change the text of the requirement of the workspace, so that the facts no longer hold. */
function changeRequirementText(workspaceRoot: string): void {
  writeFileSync(
    join(workspaceRoot, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-DEM-001 | The demo works today. | Test | UC-001 | verified |\n" +
      "| SRQ-DEM-002 | Demo is broken. | Test | UC-001 | verified |\n",
  )
}

test("the Cockpit shows a proposal next to the current text with accept and reject (WF-REQ-03, WF-REQ-12)", () => {
  const workspace = makeReviewWorkspace()
  try {
    const proposal = aProposal(workspace)
    const records = recordsWithProposals([proposal])
    const proposals = proposalViewsOfWorkspace(evaluateWorkspace(workspace), records, workspace)
    const window = renderCockpitInDom(workspace, records, undefined, proposals)
    const document = window.document

    const details = document.querySelector(
      `#chainSvg .node-open[data-kind="SRQ"][data-id="${TARGET}"]`,
    )
    assert.ok(details, "the card of the requirement must carry its details button")
    click(window, details)

    const section = document.querySelector('[data-review-kind="proposal"]')
    assert.ok(section, "the window of the requirement must show its proposals")
    const texts = [...section.querySelectorAll(".proposal-text")].map((cell) => cell.textContent)
    assert.deepEqual(
      texts,
      ["Demo works.", PROPOSED_TEXT],
      "the proposal stands next to the text of today",
    )
    assert.ok(
      section.querySelector('[data-proposal-action="accepted"]'),
      "the developer can accept the proposal",
    )
    assert.ok(
      section.querySelector('[data-proposal-action="rejected"]'),
      "the developer can reject the proposal",
    )
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a stale proposal is shown as stale and cannot be accepted", () => {
  const workspace = makeReviewWorkspace()
  try {
    // The proposal was made on other facts than the text of today.
    const proposal = aProposal(workspace, "f".repeat(64))
    const records = recordsWithProposals([proposal])
    const proposals = proposalViewsOfWorkspace(evaluateWorkspace(workspace), records, workspace)
    const window = renderCockpitInDom(workspace, records, undefined, proposals)
    const document = window.document

    const details = document.querySelector(
      `#chainSvg .node-open[data-kind="SRQ"][data-id="${TARGET}"]`,
    )
    assert.ok(details, "the card of the requirement must carry its details button")
    click(window, details)

    const section = document.querySelector('[data-review-kind="proposal"]')
    assert.ok(section, "the window of the requirement must show its proposals")
    assert.ok(
      (section.textContent ?? "").includes("Stale:"),
      "a proposal whose facts do not hold any more is shown as stale",
    )
    assert.equal(
      section.querySelector('[data-proposal-action="accepted"]'),
      null,
      "a stale proposal cannot be accepted",
    )
    assert.ok(
      section.querySelector('[data-proposal-action="rejected"]'),
      "a stale proposal can still be rejected",
    )
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("the developer accepts a proposal in the Cockpit and the service keeps the decision", async () => {
  const workspace = makeReviewWorkspace()
  const cockpit = await startCockpitWithRecords(workspace)
  try {
    const proposal = aProposal(workspace)
    await cockpit.service.putRecord(SAMPLE_ACCESS.agents, proposal)

    const cookie = await cockpit.login()
    const answer = await postDecision(cockpit.url, cockpit.csrfToken, cookie, {
      systemId: "demo",
      proposalId: proposal.id,
      status: "accepted",
    })
    assert.equal(answer.status, 200)
    assert.equal(answer.payload.ok, true)
    assert.equal(answer.payload.queued, 0, "the service was there")

    const page = await cockpit.service.listRecords(SAMPLE_ACCESS.developer, {
      kind: "proposal-decision",
      limit: 10,
    })
    assert.equal(page.records.length, 1, "the service keeps the decision")
    const decision = page.records[0]
    assert.equal(decision.kind, "proposal-decision")
    if (decision.kind !== "proposal-decision") return
    assert.equal(decision.proposalId, proposal.id)
    assert.equal(decision.status, "accepted")

    // The acceptance left a review of the new text behind (SRQ-REQ-077).
    const reviews = await cockpit.service.listRecords(SAMPLE_ACCESS.developer, {
      kind: "human-requirement-review",
      limit: 10,
    })
    assert.equal(reviews.records.length, 1, "the acceptance left one review behind")
    const review = reviews.records[0]
    assert.equal(review.kind, "human-requirement-review")
    if (review.kind !== "human-requirement-review") return
    assert.equal(review.srqHash, proposal.newHash, "the review carries the hash of the new text")

    // One decision per proposal: a second one is refused (SRQ-REQ-075).
    const second = await postDecision(cockpit.url, cockpit.csrfToken, cookie, {
      systemId: "demo",
      proposalId: proposal.id,
      status: "rejected",
      reason: "The wording is wrong.",
    })
    assert.equal(second.status, 409, "a proposal cannot be decided twice")
  } finally {
    await cockpit.close()
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a stale proposal cannot be accepted in the Cockpit", async () => {
  const workspace = makeReviewWorkspace()
  const cockpit = await startCockpitWithRecords(workspace)
  try {
    const proposal = aProposal(workspace, "f".repeat(64))
    await cockpit.service.putRecord(SAMPLE_ACCESS.agents, proposal)

    const cookie = await cockpit.login()
    const answer = await postDecision(cockpit.url, cockpit.csrfToken, cookie, {
      systemId: "demo",
      proposalId: proposal.id,
      status: "accepted",
    })
    assert.equal(answer.status, 409, "a stale proposal cannot be accepted")
    assert.match(String(answer.payload.error), /stale/i)

    // A rejection changes nothing, so it is not refused: it is the way to close a
    // proposal that no longer fits.
    const rejected = await postDecision(cockpit.url, cockpit.csrfToken, cookie, {
      systemId: "demo",
      proposalId: proposal.id,
      status: "rejected",
      reason: "The wording is wrong.",
    })
    assert.equal(rejected.status, 200, "a stale proposal can still be rejected")

    const page = await cockpit.service.listRecords(SAMPLE_ACCESS.developer, {
      kind: "proposal-decision",
      limit: 10,
    })
    assert.equal(page.records.length, 1, "the service holds the rejection")
    const decision = page.records[0]
    assert.equal(decision.kind, "proposal-decision")
    if (decision.kind !== "proposal-decision") return
    assert.equal(decision.status, "rejected")
  } finally {
    await cockpit.close()
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a service that cannot be reached takes the decision into the outbox and a decision that no longer fits is parked", async () => {
  const workspace = makeReviewWorkspace()
  const cockpit = await startCockpitWithRecords(workspace)
  try {
    const proposal = aProposal(workspace)
    await cockpit.service.putRecord(SAMPLE_ACCESS.agents, proposal)

    // The Cockpit reads the records: the proposal is in the local cache.
    const cookie = await cockpit.login()
    const read = await fetch(`${cockpit.url}/api/state`, { headers: { cookie } })
    assert.equal(read.status, 200)

    // The service is away: the Cockpit knows the address of a service that is not there,
    // it decides against the local snapshot, and the decision waits in the outbox
    // (SRQ-REQ-078).
    const away = await startCockpitServer({
      workspaceRoot: workspace,
      port: 0,
      accessDirectory: cockpit.accessDirectory,
      recordsEndpoint: await findAwayEndpoint(),
    })
    try {
      const awayCookie = await loginAt(away.url, away.token)
      const answer = await postDecision(away.url, away.token, awayCookie, {
        systemId: "demo",
        proposalId: proposal.id,
        status: "accepted",
      })
      assert.equal(answer.status, 200)
      assert.equal(answer.payload.queued, 1, "the decision waits for the service")

      const waiting = queuedDecisions(workspace)
      assert.equal(waiting.length, 1, "the decision waits in the outbox")
      assert.equal(waiting[0]?.state, "pending")
    } finally {
      await away.close()
    }

    // The text of the requirement changes while the decision waits: the change no longer
    // fits when the decision reaches the service (SRQ-REQ-079).
    changeRequirementText(workspace)

    // The service is back: the Cockpit replays the outbox, and the decision does not fit.
    await fetch(`${cockpit.url}/api/state`, { headers: { cookie } })

    const parked = queuedDecisions(workspace)
    assert.equal(parked.length, 1, "the decision is still in the outbox")
    assert.equal(parked[0]?.state, "parked", "the decision was parked as a conflict")
    assert.match(String(parked[0]?.reason ?? ""), /facts/)

    // The developer sees the conflict: the page shows the parked decision.
    const state = (await (await fetch(`${cockpit.url}/api/state`, { headers: { cookie } })).json()) as {
      proposals: Record<string, { decision?: { place?: string } }[]>
    }
    assert.equal(state.proposals.demo?.[0]?.decision?.place, "parked")
  } finally {
    await cockpit.close()
    rmSync(workspace, { recursive: true, force: true })
  }
})

test("a rejection that no longer fits reaches the service anyway", async () => {
  const workspace = makeReviewWorkspace()
  const cockpit = await startCockpitWithRecords(workspace)
  try {
    const proposal = aProposal(workspace)
    await cockpit.service.putRecord(SAMPLE_ACCESS.agents, proposal)

    const cookie = await cockpit.login()
    await fetch(`${cockpit.url}/api/state`, { headers: { cookie } })

    // The service is away: the developer rejects the proposal, and the rejection waits in
    // the outbox (SRQ-REQ-078).
    const away = await startCockpitServer({
      workspaceRoot: workspace,
      port: 0,
      accessDirectory: cockpit.accessDirectory,
      recordsEndpoint: await findAwayEndpoint(),
    })
    try {
      const awayCookie = await loginAt(away.url, away.token)
      const answer = await postDecision(away.url, away.token, awayCookie, {
        systemId: "demo",
        proposalId: proposal.id,
        status: "rejected",
        reason: "The wording is wrong.",
      })
      assert.equal(answer.status, 200)
      assert.equal(answer.payload.queued, 1, "the rejection waits for the service")
    } finally {
      await away.close()
    }

    // The text of the requirement changes while the rejection waits.
    changeRequirementText(workspace)

    // The service is back: the rejection reaches it. A rejection changes nothing, so it
    // is not held back — SRQ-REQ-079 speaks of the acceptance.
    await fetch(`${cockpit.url}/api/state`, { headers: { cookie } })

    assert.equal(queuedDecisions(workspace).length, 0, "the rejection left the outbox")
    const page = await cockpit.service.listRecords(SAMPLE_ACCESS.developer, {
      kind: "proposal-decision",
      limit: 10,
    })
    assert.equal(page.records.length, 1, "the service holds the rejection")
    const decision = page.records[0]
    assert.equal(decision.kind, "proposal-decision")
    if (decision.kind !== "proposal-decision") return
    assert.equal(decision.status, "rejected")
  } finally {
    await cockpit.close()
    rmSync(workspace, { recursive: true, force: true })
  }
})
