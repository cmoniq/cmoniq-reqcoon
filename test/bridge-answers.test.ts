import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import {
  BridgeAccessError,
  reqcoonCheckDrift,
  reqcoonListGaps,
  reqcoonProjectSummary,
  reqcoonSearch,
  reqcoonShow,
  type FileKind,
  type ShowFileKind,
} from "../src/bridge/readonly-bridge.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import { auditOf, cedarVersion, emptyWorkspace, MAPLE_COMMIT, mapleVersion, recordsOf } from "./bridge-fixture.js"

/**
 * The answers of the read-only bridge — what every answer must say.
 *
 * The bridge calculates nothing of its own any more: it answers from the records of the
 * service of reqcoon. The tests are hermetic — invented records, no service, no network
 * and no checkout: a workspace that holds nothing at all is enough, because the bridge
 * never reads it.
 * Proves TST-REQ-008, TST-REQ-022, TST-REQ-043 — the system requirements whose proof this suite carries.
 */

test("every answer names the version of the project, its time, what is outdated and what is missing (WF-REQ-05)", () => {
  const ws = emptyWorkspace()
  try {
    const summary = reqcoonProjectSummary({ workspaceRoot: ws, records: recordsOf(), allowProjects: ["maple"] }, "maple")
    assert.equal(summary.readOnly, true)
    assert.equal(summary.projects.length, 1)
    const project = summary.projects[0]!
    assert.equal(project.id, "maple")
    assert.equal(project.name, "Maple 1")
    assert.equal(project.state.available, true)
    assert.equal(project.state.versionUnknown, false)
    assert.ok(project.state.systemVersion)
    assert.equal(project.state.systemVersion!.id, mapleVersion().id)
    assert.equal(project.state.systemVersion!.commits[0]!.commit, MAPLE_COMMIT.commit)
    // The time of the version is the time of its newest record.
    assert.equal(project.state.systemVersion!.time, "2026-11-30T16:00:00.000Z")
    // What is outdated: the audit that does not speak about the snapshot.
    assert.deepEqual(project.state.outdated, ["SRQ-PA-004"])
    // What is missing: the requirement without an audit report.
    assert.deepEqual(project.state.missing, ["no audit report for SRQ-PA-002"])
    // The counts come from the records, not from a calculation of the checkout.
    assert.equal(project.requirements, 5)
    // SRQ-PA-005 stays aligned: its audit is current. The review of the human is counted
    // apart, because the review does not speak about the state of the requirement.
    assert.equal(project.aligned, 2)
    assert.equal(project.drifted, 1)
    assert.equal(project.notAudited, 1)
    assert.equal(project.outdated, 1)
    assert.equal(project.reviewOutdated, 1)
    assert.equal(project.testReports, 1)
    assert.equal(project.releaseNotes, 1)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a project without a version is named as unknown — never as empty and never as good", () => {
  const ws = emptyWorkspace()
  try {
    const records: WorkspaceRecords = {
      available: true,
      systemVersions: [],
      auditReports: [],
      testReports: [],
      releaseNotes: [],
      alignmentReviews: [],
      requirementReviews: [],
      proposals: [],
      proposalDecisions: [],
    }
    const summary = reqcoonProjectSummary({ workspaceRoot: ws, records, allowProjects: ["maple"] }, "maple")
    const project = summary.projects[0]!
    assert.equal(project.state.available, true)
    assert.equal(project.state.versionUnknown, true)
    assert.equal(project.state.systemVersion, undefined)
    assert.equal(project.requirements, 0)
    assert.equal(project.aligned, 0)
    assert.equal(project.drifted, 0)
    assert.equal(project.notAudited, 0)
    assert.equal(project.outdated, 0)
    assert.equal(project.reviewOutdated, 0)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("records that cannot be read leave the answer unavailable — never empty", () => {
  const ws = emptyWorkspace()
  try {
    // Without a service at all.
    const withoutService = reqcoonProjectSummary({ workspaceRoot: ws, allowProjects: ["maple"] }, "maple")
    assert.equal(withoutService.projects[0]!.state.available, false)
    assert.match(withoutService.projects[0]!.state.reason ?? "", /not available/)
    assert.equal(withoutService.projects[0]!.requirements, 0)

    // A service that cannot be read.
    const unavailable = reqcoonProjectSummary(
      {
        workspaceRoot: ws,
        allowProjects: ["maple"],
        records: {
          available: false,
          reason: "the service could not be reached",
          systemVersions: [],
          auditReports: [],
          testReports: [],
          releaseNotes: [],
          alignmentReviews: [],
          requirementReviews: [],
          proposals: [],
          proposalDecisions: [],
        },
      },
      "maple",
    )
    assert.equal(unavailable.projects[0]!.state.available, false)
    assert.equal(unavailable.projects[0]!.state.reason, "the service could not be reached")
    assert.equal(unavailable.projects[0]!.state.versionUnknown, true)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the gaps name the state of every requirement: drifted, not audited, outdated, and the review to refresh", () => {
  const ws = emptyWorkspace()
  try {
    const options = { workspaceRoot: ws, records: recordsOf(), allowProjects: ["maple"] }
    const all = reqcoonListGaps(options, { project: "maple", filter: "all" })
    assert.equal(all.totalGaps, 4)
    assert.deepEqual(
      all.gaps.map((gap) => gap.id).sort(),
      ["SRQ-PA-002", "SRQ-PA-003", "SRQ-PA-004", "SRQ-PA-005"],
    )
    // SRQ-PA-005 is in the list because its review does not fit the snapshot any more —
    // the state of the machine says that it is aligned.
    assert.deepEqual(
      all.gaps.map((gap) => gap.state).sort(),
      ["aligned", "drifted", "not-audited", "outdated"],
    )
    assert.equal(all.state.available, true)
    assert.ok(all.state.systemVersion)

    const drifted = reqcoonListGaps(options, { project: "maple", filter: "drifted" })
    assert.equal(drifted.totalGaps, 1)
    assert.equal(drifted.gaps[0]!.id, "SRQ-PA-003")
    assert.equal(drifted.gaps[0]!.evidence, "The requirement does not hold.")
    assert.equal(drifted.gaps[0]!.auditedAt, "2026-11-30T11:00:00.000Z")

    const notAudited = reqcoonListGaps(options, { project: "maple", filter: "not-audited" })
    assert.deepEqual(
      notAudited.gaps.map((gap) => gap.id),
      ["SRQ-PA-002"],
    )

    const outdated = reqcoonListGaps(options, { project: "maple", filter: "outdated" })
    assert.deepEqual(
      outdated.gaps.map((gap) => gap.id),
      ["SRQ-PA-004"],
    )
    assert.equal(outdated.gaps[0]!.outdated, true)

    const reviewOutdated = reqcoonListGaps(options, { project: "maple", filter: "review-outdated" })
    assert.deepEqual(
      reviewOutdated.gaps.map((gap) => gap.id),
      ["SRQ-PA-005"],
    )
    assert.equal(reviewOutdated.gaps[0]!.humanReviewStatus, "fulfilled")
    assert.equal(reviewOutdated.gaps[0]!.humanReviewOutdated, true)
    // The review does not touch the state of the requirement.
    assert.equal(reviewOutdated.gaps[0]!.state, "aligned")

    // The limit cuts the list, never the count.
    const limited = reqcoonListGaps(options, { project: "maple", filter: "all", limit: 2 })
    assert.equal(limited.totalGaps, 4)
    assert.equal(limited.returned, 2)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the review of a human never changes the state of a requirement", () => {
  const ws = emptyWorkspace()
  try {
    const options = { workspaceRoot: ws, records: recordsOf(), allowProjects: ["maple"] }
    // SRQ-PA-005 has an audit of today and a review of an older state. The machine calls it
    // aligned; the review is named beside the state, never inside it.
    const shown = reqcoonShow(options, { ids: ["SRQ-PA-005"] })
    const requirement = shown.requirements[0]!
    assert.equal(requirement.state, "aligned")
    assert.equal(requirement.humanReviewStatus, "fulfilled")
    assert.equal(requirement.humanReviewOutdated, true)

    // The digest of the drift does not read the review either.
    const drift = reqcoonCheckDrift(options, ["maple"])
    const maple = drift.projects[0]!
    assert.equal(maple.aligned, 2)
    assert.equal(maple.reviewOutdated, 1)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("the differences carry their evidence, their nodes and their time", () => {
  const ws = emptyWorkspace()
  try {
    const drift = reqcoonCheckDrift({ workspaceRoot: ws, records: recordsOf(), allowProjects: ["maple"] }, ["maple"])
    assert.equal(drift.readOnly, true)
    assert.equal(drift.overallState, "drifted")
    assert.equal(drift.totalIncidents, 1)
    assert.equal(drift.differences.length, 1)
    const difference = drift.differences[0]!
    assert.equal(difference.project, "maple")
    assert.equal(difference.requirement, "SRQ-PA-003")
    assert.equal(difference.evidence, "The bridge names no evidence.")
    assert.deepEqual(difference.nodes, ["SRQ-PA-003"])
    assert.equal(difference.auditedAt, "2026-11-30T11:00:00.000Z")
    assert.equal(difference.outdated, false)
    assert.doesNotMatch(drift.summaryText, /external-prim/i)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("check drift never reports aligned when requirements are unaudited or versions are unknown", () => {
  const ws = emptyWorkspace()
  try {
    const cedar = cedarVersion()
    const baseRecords: WorkspaceRecords = {
      available: true,
      systemVersions: [cedar],
      auditReports: [],
      testReports: [],
      releaseNotes: [],
      alignmentReviews: [],
      requirementReviews: [],
      proposals: [],
      proposalDecisions: [],
    }

    // Unaudited requirement with zero differences must report not-audited, never aligned.
    const allowProjects = ["cedar", "maple"]
    const unaudited = reqcoonCheckDrift({ workspaceRoot: ws, records: baseRecords, allowProjects }, ["cedar"])
    assert.equal(unaudited.overallState, "not-audited")
    assert.equal(unaudited.totalIncidents, 0)
    assert.equal(unaudited.projects[0]!.notAudited, 1)
    assert.match(unaudited.summaryText, /overall=not-audited/)
    assert.match(unaudited.summaryText, /not audited=1/)
    assert.match(unaudited.summaryText, /- cedar:/)

    // Outdated audit takes precedence over not-audited (audit references an earlier unstored version).
    const outdated = reqcoonCheckDrift(
      {
        workspaceRoot: ws,
        allowProjects,
        records: {
          ...baseRecords,
          systemVersions: [cedar, mapleVersion()],
          auditReports: [
            auditOf(
              { ...cedar, id: "system-version:cedar-older" },
              "SRQ-CDR-001",
              "stale-hash",
              "aligned",
              "2026-11-30T10:00:00.000Z",
            ),
          ],
        },
      },
      ["cedar", "maple"],
    )
    assert.equal(outdated.overallState, "outdated")

    // Project with no version recorded must report unknown, never aligned.
    const noVersion = reqcoonCheckDrift(
      { workspaceRoot: ws, allowProjects, records: { ...baseRecords, systemVersions: [] } },
      ["cedar"],
    )
    assert.equal(noVersion.overallState, "unknown")

    // Fully audited aligned project reports aligned.
    const aligned = reqcoonCheckDrift(
      {
        workspaceRoot: ws,
        allowProjects,
        records: {
          ...baseRecords,
          auditReports: [auditOf(cedar, "SRQ-CDR-001", "hash-cdr", "aligned", "2026-11-30T10:00:00.000Z")],
        },
      },
      ["cedar"],
    )
    assert.equal(aligned.overallState, "aligned")
    assert.match(aligned.summaryText, /No differences in the audits of the checked projects\./)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("a limit that does not fit and a kind of file the bridge does not know are refused", () => {
  const ws = emptyWorkspace()
  try {
    const options = { workspaceRoot: ws, records: recordsOf(), allowProjects: ["maple"] }
    const refused = (code: string) => (err: unknown) =>
      err instanceof BridgeAccessError && err.code === code

    // A limit that is no whole number within the bounds of the answer is refused and not
    // rounded into them: a silently shortened answer reads as "there is nothing more".
    for (const limit of [0, -1, 501, 1.5, Number.NaN]) {
      assert.throws(() => reqcoonListGaps(options, { project: "maple", limit }), refused("INVALID_ARGUMENT"))
      assert.throws(() => reqcoonSearch(options, { limit }), refused("INVALID_ARGUMENT"))
    }

    // The search serves fewer matches than the gap list: the bound of the search is its own.
    assert.throws(() => reqcoonSearch(options, { limit: 201 }), refused("INVALID_ARGUMENT"))

    // A kind of file that the bridge does not know is refused: a filter that matches
    // nothing would answer with an empty list, and the caller would read it as "this
    // requirement claims no file".
    assert.throws(
      () => reqcoonSearch(options, { kind: "implementaton" as unknown as FileKind }),
      refused("INVALID_ARGUMENT"),
    )
    assert.throws(
      () => reqcoonShow(options, { ids: ["SRQ-PA-005"], files: "implementaton" as unknown as ShowFileKind }),
      refused("INVALID_ARGUMENT"),
    )
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("every other project is refused — also through the summary, the gaps, the search and the errors", () => {
  const ws = emptyWorkspace()
  try {
    const options = { workspaceRoot: ws, records: recordsOf() }
    const refused = (code: string) => (err: unknown) =>
      err instanceof BridgeAccessError && err.code === code

    // A project that the allowlist does not name is refused — through every way in.
    assert.throws(() => reqcoonProjectSummary(options, "external-prim"), refused("PROJECT_NOT_ALLOWED"))
    assert.throws(() => reqcoonListGaps(options, { project: "external-prim" }), refused("PROJECT_NOT_ALLOWED"))
    assert.throws(() => reqcoonCheckDrift(options, ["external-prim"]), refused("PROJECT_NOT_ALLOWED"))
    assert.throws(() => reqcoonSearch(options, { project: "external-prim" }), refused("PROJECT_NOT_ALLOWED"))
    assert.throws(
      () => reqcoonShow(options, { ids: ["SRQ-EXT-001"], project: "external-prim" }),
      refused("PROJECT_NOT_ALLOWED"),
    )

    // A project that is not in the allowlist is refused too.
    assert.throws(() => reqcoonProjectSummary(options, "other-project"), refused("PROJECT_NOT_ALLOWED"))

    // A search over every allowed project never shows a node of the foreign project,
    // even when the records hold it.
    const search = reqcoonSearch(options, { query: "external-prim" })
    assert.equal(search.total, 0)
    assert.deepEqual(search.results, [])

    // A show of a foreign requirement shows nothing — never the text of the other.
    const shown = reqcoonShow(options, { ids: ["SRQ-EXT-001"] })
    assert.deepEqual(shown.requirements, [])
    assert.doesNotMatch(JSON.stringify(shown), /external-prim/)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
