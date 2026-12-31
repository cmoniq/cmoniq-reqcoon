import test from "node:test"
import assert from "node:assert/strict"
import { RecordsService } from "../src/records/service.js"
import {
  RecordsConflictError,
  RecordsForbiddenError,
  RecordsInvalidRequestError,
} from "../src/records/errors.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS } from "./records-samples.js"
import { proposalDecisionRecord, proposalRecord } from "./records-helper.js"
import type {
  RecordsProposalDecisionRecord,
  RecordsProposalRecord,
} from "../src/records/proposal-model.js"

/**
 * The proposals and the decisions in the service of the records.
 *
 * A proposal names the new text of a requirement and the facts it was made on — the hash
 * of the text that was there then. A decision says what the developer decided about it.
 * Neither of the two ever changes, and only the developer decides.
 *
 * The data is invented: the ids are the ones the service computes and the texts are about
 * no company material.
 */

/** A service with a store of its own, so that one case does not see the records of another. */
function newService(): RecordsService {
  return new RecordsService({ store: new MemoryRecordsStore() })
}

/** A proposal of a change of a requirement, as the tests make it. */
function aProposal(overrides: { facts?: string; newHash?: string } = {}): RecordsProposalRecord {
  return proposalRecord({
    system: "reqcoon",
    target: "SRQ-REQ-001",
    newText: "The records of Reqcoon live in one database.",
    facts: overrides.facts ?? "b".repeat(64),
    ...(overrides.newHash === undefined ? {} : { newHash: overrides.newHash }),
  })
}

/** A decision about a proposal, as the tests make it. */
function aDecision(
  proposal: RecordsProposalRecord,
  overrides: {
    status?: "accepted" | "rejected"
    reason?: string
    facts?: string
  } = {},
): RecordsProposalDecisionRecord {
  return proposalDecisionRecord({
    system: proposal.system,
    proposalId: proposal.id,
    target: proposal.target,
    status: overrides.status ?? "accepted",
    ...(overrides.reason === undefined ? {} : { reason: overrides.reason }),
    facts: overrides.facts ?? proposal.facts,
  })
}

/**
 * The record as it is stored, without the fields that carry no value.
 *
 * The shape of a record keeps a field that is empty as a field without a value, so that
 * the type of the record does not change with the content. The comparison of the tests
 * looks at the content.
 */
function contentOf(record: unknown): unknown {
  return JSON.parse(JSON.stringify(record))
}

test("a proposal and a decision are stored and never change (WF-REQ-03, WF-REQ-07)", async () => {
  const service = newService()
  const proposal = aProposal()

  const written = await service.putRecord(SAMPLE_ACCESS.agents, proposal)
  assert.equal(written.outcome, "stored", "the agent may write a proposal")

  const again = await service.putRecord(SAMPLE_ACCESS.agents, proposal)
  assert.equal(again.outcome, "unchanged", "the same proposal delivered twice changes nothing")
  assert.deepEqual(contentOf(await service.getRecord(SAMPLE_ACCESS.developer, proposal.id)), contentOf(proposal))

  const decision = aDecision(proposal)
  const decided = await service.putRecord(SAMPLE_ACCESS.developer, decision)
  assert.equal(decided.outcome, "stored", "the developer may write a decision")

  const delivered = await service.putRecord(SAMPLE_ACCESS.developer, decision)
  assert.equal(delivered.outcome, "unchanged", "the same decision delivered twice changes nothing")
  assert.deepEqual(contentOf(await service.getRecord(SAMPLE_ACCESS.developer, decision.id)), contentOf(decision))
})

test("the agents and the command line may propose, only the developer decides", async () => {
  const service = newService()
  for (const client of ["agents", "cli"] as const) {
    const proposal = aProposal({ facts: `${client}`.repeat(16) })
    const written = await service.putRecord(SAMPLE_ACCESS[client], proposal)
    assert.equal(written.outcome, "stored", `${client} may write a proposal`)
  }

  const proposal = aProposal()
  await service.putRecord(SAMPLE_ACCESS.agents, proposal)
  const decision = aDecision(proposal)

  for (const client of ["agents", "cli", "recorder", "reqoncile", "reader"] as const) {
    await assert.rejects(
      () => service.putRecord(SAMPLE_ACCESS[client], decision),
      (error: unknown) => error instanceof RecordsForbiddenError,
      `${client} may not decide a proposal`,
    )
  }
})

test("a stale proposal cannot be accepted", async () => {
  const service = newService()
  const proposal = aProposal()
  await service.putRecord(SAMPLE_ACCESS.agents, proposal)

  // The decision was made against other facts than the proposal rests on: the text of the
  // requirement has changed since the proposal was made.
  const stale = aDecision(proposal, { facts: "c".repeat(64) })
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, stale),
    (error: unknown) =>
      error instanceof RecordsConflictError && error.message.includes("facts"),
    "a decision about other facts was accepted",
  )
})

test("a decision about a proposal that does not exist is refused", async () => {
  const service = newService()
  const proposal = aProposal()
  const decision = aDecision(proposal)

  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, decision),
    (error: unknown) =>
      error instanceof RecordsConflictError && error.message.includes("does not exist"),
    "a decision about an unknown proposal was accepted",
  )
})

test("a proposal cannot be decided twice", async () => {
  const service = newService()
  const proposal = aProposal()
  await service.putRecord(SAMPLE_ACCESS.agents, proposal)

  const first = aDecision(proposal, { status: "accepted" })
  const written = await service.putRecord(SAMPLE_ACCESS.developer, first)
  assert.equal(written.outcome, "stored")

  const second = aDecision(proposal, { status: "rejected", reason: "The wording is wrong." })
  assert.equal(second.id, first.id, "the id of a decision is the proposal")
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, second),
    (error: unknown) =>
      error instanceof RecordsConflictError && error.message.includes("already decided"),
    "a second decision about one proposal was accepted",
  )

  const page = await service.listRecords(SAMPLE_ACCESS.developer, {
    kind: "proposal-decision",
    limit: 10,
  })
  assert.equal(page.records.length, 1, "one proposal, one decision")
})

test("accepting a proposal records a human requirement review of the new text", async () => {
  const service = newService()
  const proposal = aProposal({ newHash: "d".repeat(64) })
  await service.putRecord(SAMPLE_ACCESS.agents, proposal)

  await service.putRecord(SAMPLE_ACCESS.developer, aDecision(proposal, { status: "accepted" }))

  const page = await service.listRecords(SAMPLE_ACCESS.developer, {
    kind: "human-requirement-review",
    limit: 10,
  })
  assert.equal(page.records.length, 1, "the acceptance left one review behind")
  const review = page.records[0]
  assert.equal(review.kind, "human-requirement-review")
  if (review.kind !== "human-requirement-review") return
  assert.equal(review.srq, proposal.target, "the review is about the target of the proposal")
  assert.equal(review.status, "accepted")
  assert.equal(
    review.srqHash,
    proposal.newHash,
    "the review carries the hash of the new text, so it is current when the change lands",
  )
})

test("a rejection leaves no review behind", async () => {
  const service = newService()
  const proposal = aProposal()
  await service.putRecord(SAMPLE_ACCESS.agents, proposal)

  await service.putRecord(
    SAMPLE_ACCESS.developer,
    aDecision(proposal, { status: "rejected", reason: "The wording is wrong." }),
  )

  const page = await service.listRecords(SAMPLE_ACCESS.developer, {
    kind: "human-requirement-review",
    limit: 10,
  })
  assert.equal(page.records.length, 0, "a rejection is the decision itself")
})

test("a rejection without a reason is refused", async () => {
  const service = newService()
  const proposal = aProposal()
  await service.putRecord(SAMPLE_ACCESS.agents, proposal)

  const rejection = aDecision(proposal, { status: "rejected" })
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, rejection),
    (error: unknown) =>
      error instanceof RecordsInvalidRequestError &&
      error.issues.some((issue) => issue.field === "reason"),
    "a rejection without a reason was accepted",
  )
})

test("the same proposal made twice is one proposal", async () => {
  const service = newService()
  const proposal = aProposal()

  const first = await service.putRecord(SAMPLE_ACCESS.agents, proposal)
  assert.equal(first.outcome, "stored")
  const second = await service.putRecord(SAMPLE_ACCESS.cli, proposal)
  assert.equal(second.outcome, "unchanged", "the proposal of another client is the same proposal")

  const page = await service.listRecords(SAMPLE_ACCESS.developer, { kind: "proposal", limit: 10 })
  assert.equal(page.records.length, 1)
})
