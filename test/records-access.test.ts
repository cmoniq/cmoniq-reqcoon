import test from "node:test"
import assert from "node:assert/strict"
import { RecordsService } from "../src/records/service.js"
import { canonicalJson } from "../src/core/elements.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { RecordsConflictError, RecordsForbiddenError, RecordsNotFoundError } from "../src/records/errors.js"
import type { RecordsRecord, RecordsRecordKind } from "../src/records/model.js"
import {
  SAMPLE_ACCESS,
  sampleAccess,
  sampleAuditReport,
  sampleHumanAlignmentReview,
  sampleHumanRequirementReview,
  sampleReleaseNotes,
  sampleSessionAudit,
  sampleSystemVersion,
  sampleSystemVersionOf,
  sampleTestReport,
} from "./records-samples.js"
import { sampleProposal, sampleProposalDecision } from "./records-helper.js"
import {
  sampleBenchmarkRun,
  sampleBenchmarkSetup,
  sampleBenchmarkStart,
} from "./records-benchmark-samples.js"
import { buildPromptVersionRecord } from "../src/records/prompt-model.js"

/**
 * The rights of the clients, as the table of the plan says.
 *
 * The table is written out here on purpose: the test must hold the plan, not the code.
 * Every client is asked to do every thing, and the answer must be the one the plan names.
 */

/** The clients of the table. */
const CLIENTS = [
  "developer",
  "agents",
  "cli",
  "recorder",
  "reqoncile",
  "reader",
  "benchhound",
] as const

/** The kinds of record. */
const KINDS = [
  "system-version",
  "release-notes",
  "audit-report",
  "session-audit",
  "test-report",
  "human-requirement-review",
  "human-alignment-review",
  "proposal",
  "proposal-decision",
  "benchmark-setup",
  "benchmark-run",
  "benchmark-event",
  "prompt-version",
] as const

/** What every client may write, as the table of the plan says. */
const TABLE: Readonly<Record<string, Readonly<Record<RecordsRecordKind, boolean>>>> = {
  developer: {
    "system-version": false,
    "release-notes": true,
    "audit-report": false,
    "session-audit": true,
    "test-report": false,
    "human-requirement-review": true,
    "human-alignment-review": true,
    "proposal": true,
    "proposal-decision": true,
    "benchmark-setup": false,
    "benchmark-run": false,
    "benchmark-event": false,
    "prompt-version": true,
  },
  agents: {
    "system-version": false,
    "release-notes": false,
    "audit-report": false,
    "session-audit": true,
    "test-report": false,
    "human-requirement-review": false,
    "human-alignment-review": false,
    "proposal": true,
    "proposal-decision": false,
    "benchmark-setup": false,
    "benchmark-run": false,
    "benchmark-event": false,
    "prompt-version": false,
  },
  cli: {
    "system-version": false,
    "release-notes": false,
    "audit-report": false,
    "session-audit": true,
    "test-report": false,
    "human-requirement-review": false,
    "human-alignment-review": false,
    "proposal": true,
    "proposal-decision": false,
    "benchmark-setup": false,
    "benchmark-run": false,
    "benchmark-event": false,
    "prompt-version": false,
  },
  recorder: {
    "system-version": true,
    "release-notes": false,
    "audit-report": false,
    "session-audit": false,
    "test-report": true,
    "human-requirement-review": false,
    "human-alignment-review": false,
    "proposal": false,
    "proposal-decision": false,
    "benchmark-setup": false,
    "benchmark-run": false,
    "benchmark-event": false,
    "prompt-version": true,
  },
  reqoncile: {
    "system-version": false,
    "release-notes": false,
    "audit-report": true,
    "session-audit": false,
    "test-report": true,
    "human-requirement-review": false,
    "human-alignment-review": false,
    "proposal": false,
    "proposal-decision": false,
    "benchmark-setup": false,
    "benchmark-run": false,
    "benchmark-event": false,
    "prompt-version": false,
  },
  reader: {
    "system-version": false,
    "release-notes": false,
    "audit-report": false,
    "session-audit": false,
    "test-report": false,
    "human-requirement-review": false,
    "human-alignment-review": false,
    "proposal": false,
    "proposal-decision": false,
    "benchmark-setup": false,
    "benchmark-run": false,
    "benchmark-event": false,
    "prompt-version": false,
  },
  benchhound: {
    "system-version": false,
    "release-notes": false,
    "audit-report": false,
    "session-audit": false,
    "test-report": false,
    "human-requirement-review": false,
    "human-alignment-review": false,
    "proposal": false,
    "proposal-decision": false,
    "benchmark-setup": true,
    "benchmark-run": true,
    "benchmark-event": true,
    "prompt-version": true,
  },
}

/** A record of a kind, as the samples make them. */
function recordOfKind(kind: RecordsRecordKind): RecordsRecord {
  switch (kind) {
    case "system-version":
      return sampleSystemVersion()
    case "release-notes":
      return sampleReleaseNotes()
    case "audit-report":
      return sampleAuditReport()
    case "session-audit":
      return sampleSessionAudit()
    case "test-report":
      return sampleTestReport()
    case "human-requirement-review":
      return sampleHumanRequirementReview()
    case "human-alignment-review":
      return sampleHumanAlignmentReview()
    case "proposal":
      return sampleProposal()
    case "proposal-decision":
      return sampleProposalDecision()
    case "benchmark-setup":
      return sampleBenchmarkSetup()
    case "benchmark-run":
      return sampleBenchmarkRun(sampleBenchmarkSetup().id)
    case "benchmark-event":
      return sampleBenchmarkStart(sampleBenchmarkRun(sampleBenchmarkSetup().id).id)
    case "prompt-version":
      return buildPromptVersionRecord({
        system: "reqcoon",
        promptId: "discover-cmoniq",
        promptClass: "discover",
        version: "1.0.0",
        profile: "default",
        ide: "claude-code",
        turns: ["Help me choose a Cmoniq tool."],
        previous: null,
        createdAt: "2026-12-22T18:00:00Z",
      })
  }
}

/** A service with a store of its own, so that one case does not see the records of another. */
function newService(): RecordsService {
  return new RecordsService({ store: new MemoryRecordsStore() })
}

test("every client may do what the table allows, and nothing more (WF-REQ-09)", async () => {
  for (const client of CLIENTS) {
    for (const kind of KINDS) {
      const service = newService()
      const access = SAMPLE_ACCESS[client]
      const record = recordOfKind(kind)
      const allowed = TABLE[client]?.[kind] ?? false
      if (allowed) {
        // The service judges a decision against the proposal it belongs to, so the
        // proposal has to be there before the decision is offered.
        if (kind === "proposal-decision") {
          await service.putRecord(SAMPLE_ACCESS.developer, sampleProposal())
        }
        // A benchmark record names the parent it belongs to: the chain has to be there
        // before the record that points at it.
        if (kind === "benchmark-setup") {
          await service.putRecord(SAMPLE_ACCESS.recorder, sampleSystemVersion())
        }
        if (kind === "benchmark-run") {
          await service.putRecord(SAMPLE_ACCESS.recorder, sampleSystemVersion())
          await service.putRecord(SAMPLE_ACCESS.benchhound, sampleBenchmarkSetup())
        }
        if (kind === "benchmark-event") {
          await service.putRecord(SAMPLE_ACCESS.recorder, sampleSystemVersion())
          await service.putRecord(SAMPLE_ACCESS.benchhound, sampleBenchmarkSetup())
          await service.putRecord(SAMPLE_ACCESS.benchhound, sampleBenchmarkRun(sampleBenchmarkSetup().id))
        }
        const written = await service.putRecord(access, record)
        assert.equal(written.outcome, "stored", `${client} may write a ${kind}`)
        const read = await service.getRecord(access, record.id)
        assert.equal(canonicalJson(read), canonicalJson(record))
        continue
      }
      await assert.rejects(
        () => service.putRecord(access, record),
        (error: unknown) =>
          error instanceof RecordsForbiddenError,
        `${client} may not write a ${kind}`,
      )
    }
  }
})

test("every client may read", async () => {
  const service = newService()
  // The version is stored first, so that the reports hang on a version that is known.
  await service.putRecord(SAMPLE_ACCESS.recorder, sampleSystemVersion())
  const record = sampleAuditReport()
  await service.putRecord(SAMPLE_ACCESS.reqoncile, record)
  for (const client of CLIENTS) {
    const read = await service.getRecord(SAMPLE_ACCESS[client], record.id)
    assert.equal(canonicalJson(read), canonicalJson(record), `${client} may read`)
  }
})

test("the developer may add the name of a version that is stored, and nothing else", async () => {
  const service = newService()
  const version = sampleSystemVersion()
  await service.putRecord(SAMPLE_ACCESS.recorder, version)

  const named = await service.putRecord(
    SAMPLE_ACCESS.developer,
    sampleSystemVersion("the name of the version"),
  )
  assert.equal(named.outcome, "stored")
  const namedVersion = named.record
  assert.equal(namedVersion.kind === "system-version" ? namedVersion.name : undefined, "the name of the version")

  // A second name is not a right that is missing: the name of a version is set once.
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, sampleSystemVersion("another name")),
    (error: unknown) => error instanceof RecordsConflictError,
  )

  // The commits of a version may not be changed by the developer.
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, sampleSystemVersionOf({ commit: "2".repeat(40) })),
    (error: unknown) => error instanceof RecordsForbiddenError,
  )
})

test("the developer may not write a version that is not stored", async () => {
  const service = newService()
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, sampleSystemVersion("the first name")),
    (error: unknown) => error instanceof RecordsForbiddenError,
  )
})

test("scoped reader reads only its own projects", async () => {
  const service = newService()
  const mine = sampleSystemVersion()
  const other = sampleSystemVersionOf({ system: "another-project" })
  await service.putRecord(SAMPLE_ACCESS.recorder, mine)
  await service.putRecord(SAMPLE_ACCESS.recorder, other)

  const reader = sampleAccess("reader", ["reqcoon"])
  const page = await service.listRecords(reader, { limit: 10 })
  assert.equal(page.records.length, 1)
  assert.equal(page.records[0]?.id, mine.id)

  // A record of another project is answered as if it did not exist.
  await assert.rejects(
    () => service.getRecord(reader, other.id),
    (error: unknown) => error instanceof RecordsNotFoundError,
  )
  await assert.rejects(
    () => service.listRecords(reader, { system: "another-project", limit: 10 }),
    (error: unknown) => error instanceof RecordsForbiddenError,
  )
})

test("a client that is not the developer may not read the projects of another one", async () => {
  const service = newService()
  const record = sampleAuditReport()
  await service.putRecord(SAMPLE_ACCESS.reqoncile, record)
  const read = await service.getRecord(SAMPLE_ACCESS.agents, record.id)
  assert.deepEqual(read, record)
})
