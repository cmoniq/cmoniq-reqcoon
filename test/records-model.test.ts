import test from "node:test"
import assert from "node:assert/strict"
import { canonicalJson } from "../src/core/elements.js"
import { expectedRecordId, mergeRecords, recordsContentId } from "../src/records/model.js"
import type { RecordsSystemVersionRecord } from "../src/records/model.js"
import { validateRecordsRecord } from "../src/records/validation.js"
import {
  sampleAuditReport,
  sampleHumanAlignmentReview,
  sampleReleaseNotes,
  sampleSystemVersion,
  sampleTestReport,
} from "./records-samples.js"

/**
 * The rules of the records, without a database.
 *
 * The identity of a record, the rules of its kind and the checks that refuse a record
 * are pinned here: they decide what the service stores, and they must not change with
 * the store that holds them.
 */

/** The fields a refusal names. */
function refusedFields(input: unknown): string[] {
  const validation = validateRecordsRecord(input)
  assert.equal(validation.ok, false)
  return validation.ok ? [] : validation.issues.map((issue) => issue.field)
}

test("the id of a record is the hash of its content", () => {
  const release = sampleReleaseNotes()
  assert.equal(release.id, expectedRecordId(release))
  assert.ok(release.id.startsWith("release-notes:"))
  assert.equal(
    release.id,
    recordsContentId("release-notes", {
      systemVersionId: release.systemVersionId,
      text: release.text,
      author: release.author,
      writtenAt: release.writtenAt,
    }),
  )
})

test("the id of a record does not depend on the order of its keys", () => {
  const release = sampleReleaseNotes()
  const inAnotherOrder = {
    id: release.id,
    writtenAt: release.writtenAt,
    author: release.author,
    text: release.text,
    systemVersionId: release.systemVersionId,
    kind: release.kind,
    schemaVersion: release.schemaVersion,
  }
  assert.equal(canonicalJson(inAnotherOrder), canonicalJson(release))
  assert.equal(expectedRecordId(inAnotherOrder), release.id)
})

test("the id of a system version is the hash of its commits, not of its name", () => {
  const withoutName = sampleSystemVersion()
  const withName = sampleSystemVersion("the first version")
  assert.equal(withName.id, withoutName.id)

  const otherSnapshot: RecordsSystemVersionRecord = {
    ...withoutName,
    snapshot: { nodes: [{ id: "SRQ-REQ-002", kind: "requirement", hash: "f".repeat(64) }] },
  }
  assert.equal(expectedRecordId(otherSnapshot), withoutName.id)
})

test("a repeated delivery changes nothing", () => {
  const release = sampleReleaseNotes()
  const merge = mergeRecords(release, release)
  assert.equal(merge.outcome, "unchanged")
})

test("other content under the same id is refused", () => {
  const stored = sampleReleaseNotes()
  const forced = { ...stored, text: "another text under the same id" }
  const merge = mergeRecords(stored, forced)
  assert.equal(merge.outcome, "conflict")
})

test("the name of a system version may be added once", () => {
  const withoutName = sampleSystemVersion()
  const withName = sampleSystemVersion("the first version")

  const added = mergeRecords(withoutName, withName)
  assert.equal(added.outcome, "store")
  if (added.outcome === "store" && added.record.kind === "system-version") {
    assert.equal(added.record.name, "the first version")
  }

  const kept = mergeRecords(withName, withoutName)
  assert.equal(kept.outcome, "unchanged")

  const other = mergeRecords(withName, sampleSystemVersion("another name"))
  assert.equal(other.outcome, "conflict")
})

test("a snapshot that does not match the stored one is refused", () => {
  const stored = sampleSystemVersion()
  const other: RecordsSystemVersionRecord = {
    ...stored,
    snapshot: { nodes: [{ id: "SRQ-REQ-009", kind: "requirement", hash: "9".repeat(64) }] },
  }
  const merge = mergeRecords(stored, other)
  assert.equal(merge.outcome, "conflict")
})

test("the commits of a system version never change", () => {
  const stored = sampleSystemVersion()
  const otherCommits: RecordsSystemVersionRecord = {
    ...stored,
    commits: [{ repository: "alignment-cockpit", commit: "2".repeat(40) }],
  }
  const merge = mergeRecords(stored, otherCommits)
  assert.equal(merge.outcome, "conflict")
})

test("every kind of record passes its own checks", () => {
  const records = [
    sampleSystemVersion(),
    sampleReleaseNotes(),
    sampleAuditReport(),
    sampleTestReport(),
    sampleHumanAlignmentReview(),
  ]
  for (const record of records) {
    const validation = validateRecordsRecord(record)
    assert.equal(validation.ok, true, `the ${record.kind} was refused`)
  }
})

test("the checks name the field that is wrong", () => {
  const release = sampleReleaseNotes()
  assert.deepEqual(refusedFields({ ...release, id: "release-notes:0000" }), ["id"])
  assert.deepEqual(refusedFields({ ...release, kind: "attestation" }), ["kind"])
  assert.deepEqual(refusedFields({ ...release, schemaVersion: 2 }), ["schemaVersion"])
  assert.deepEqual(refusedFields({ ...release, writtenAt: "yesterday" }), ["writtenAt"])
  assert.deepEqual(refusedFields({ ...release, author: "" }), ["author"])
})

test("the checks refuse the answers the plan does not allow", () => {
  const audit = sampleAuditReport()
  assert.deepEqual(refusedFields({ ...audit, result: "uncertain" }), ["result"])
  assert.deepEqual(refusedFields({ ...audit, confidence: 120 }), ["confidence"])
  const review = sampleHumanAlignmentReview()
  assert.deepEqual(refusedFields({ ...review, status: "unreviewed" }), ["status"])
  const report = sampleTestReport()
  assert.deepEqual(refusedFields({ ...report, kindOfTest: "integration" }), ["kindOfTest"])
})

test("a record with a repository twice is refused", () => {
  const version = sampleSystemVersion()
  const doubled = {
    ...version,
    commits: [
      { repository: "alignment-cockpit", commit: "1".repeat(40) },
      { repository: "alignment-cockpit", commit: "2".repeat(40) },
    ],
  }
  assert.deepEqual(refusedFields(doubled), ["commits[].repository"])
})

test("a record that is too large is refused", () => {
  const release = sampleReleaseNotes("x".repeat(1024 * 1024 + 16))
  assert.deepEqual(refusedFields(release), ["record"])
})

test("the service derives the id of a record that leaves it out", () => {
  const audit = sampleAuditReport()
  const { id: _id, ...withoutId } = audit
  const validation = validateRecordsRecord(withoutId)
  assert.equal(validation.ok, true)
  if (!validation.ok) return
  // The id of the record is the hash of its content — the sender does not have to know it.
  assert.equal(validation.record.id, expectedRecordId(validation.record))
  assert.equal(validation.record.id, audit.id)
})

test("a report of a difference that names no difference is refused", () => {
  const audit = sampleAuditReport("drifted")
  assert.deepEqual(refusedFields({ ...audit, differences: [] }), ["differences"])
})

test("the differences of a report are part of its identity", () => {
  const audit = sampleAuditReport("drifted")
  const other = {
    ...audit,
    differences: [{ evidence: "Another difference.", nodes: ["SRQ-REQ-001"] }],
  }
  // The same report with another difference is another record: it says something else.
  assert.notEqual(expectedRecordId(other), audit.id)
  assert.deepEqual(refusedFields({ ...other, id: audit.id }), ["id"])
})

test("the differences of a report name their evidence and their nodes", () => {
  const audit = sampleAuditReport("drifted")
  assert.deepEqual(refusedFields({ ...audit, differences: [{ nodes: [] }] }), [
    "differences[]",
  ])
})

test("snapshot nodes accept optional termsHash, validate it, and stay compatible on re-send", () => {
  const withoutTermsHash = sampleSystemVersion()
  const withTermsHash: RecordsSystemVersionRecord = {
    ...withoutTermsHash,
    snapshot: {
      nodes: (withoutTermsHash.snapshot?.nodes ?? []).map((node) =>
        node.kind === "requirement" ? { ...node, termsHash: "0123456789abcdef" } : node,
      ),
    },
  }

  const valid = validateRecordsRecord(withTermsHash)
  assert.equal(valid.ok, true)
  if (valid.ok && valid.record.kind === "system-version") {
    assert.equal(valid.record.snapshot?.nodes[0]?.termsHash, "0123456789abcdef")
  }

  // Empty or non-string termsHash is refused.
  const emptyTermsHash = {
    ...withoutTermsHash,
    snapshot: {
      nodes: [{ id: "SRQ-REQ-001", kind: "requirement", hash: "a".repeat(64), termsHash: "" }],
    },
  }
  assert.deepEqual(refusedFields(emptyTermsHash), ["snapshot.nodes[].termsHash"])

  // Re-sending an already stored system version (stored without termsHash) with termsHash does not conflict.
  const resendAdded = mergeRecords(withoutTermsHash, withTermsHash)
  assert.equal(resendAdded.outcome, "unchanged")
  if (resendAdded.outcome === "unchanged" && resendAdded.record.kind === "system-version") {
    assert.equal(resendAdded.record.snapshot?.nodes[0]?.termsHash, undefined)
  }

  // Adding a name alongside termsHash to a pre-termsHash stored version keeps stored snapshot immutable.
  const namedWithTerms = mergeRecords(withoutTermsHash, { ...withTermsHash, name: "1.0.0" })
  assert.equal(namedWithTerms.outcome, "store")
  if (namedWithTerms.outcome === "store" && namedWithTerms.record.kind === "system-version") {
    assert.equal(namedWithTerms.record.name, "1.0.0")
    assert.equal(namedWithTerms.record.snapshot?.nodes[0]?.termsHash, undefined)
  }

  // Re-sending without termsHash against a version stored with termsHash stays unchanged and keeps stored termsHash.
  const resendLegacy = mergeRecords(withTermsHash, withoutTermsHash)
  assert.equal(resendLegacy.outcome, "unchanged")
  if (resendLegacy.outcome === "unchanged" && resendLegacy.record.kind === "system-version") {
    assert.equal(resendLegacy.record.snapshot?.nodes[0]?.termsHash, "0123456789abcdef")
  }

  // Conflicting non-empty termsHash values on the same commit are still refused.
  const conflictingTerms: RecordsSystemVersionRecord = {
    ...withoutTermsHash,
    snapshot: {
      nodes: (withoutTermsHash.snapshot?.nodes ?? []).map((node) =>
        node.kind === "requirement" ? { ...node, termsHash: "fedcba9876543210" } : node,
      ),
    },
  }
  const conflict = mergeRecords(withTermsHash, conflictingTerms)
  assert.equal(conflict.outcome, "conflict")
})
