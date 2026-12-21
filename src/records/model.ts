import { canonicalJson, sha256Hex } from "../core/elements.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsHumanAlignmentReviewRecord,
  RecordsHumanRequirementReviewRecord,
} from "./review-model.js"
import {
  decisionIdentityContent,
  mergeProposalDecision,
  proposalIdentityContent,
} from "./proposal-model.js"
import type { RecordsProposalDecisionRecord, RecordsProposalRecord } from "./proposal-model.js"
import { benchmarkIdentityContent } from "./benchmark-model.js"
import type {
  RecordsRecord,
  RecordsRecordBase,
  RecordsRecordContent,
  RecordsRecordKind,
} from "./record-kinds.js"

export { RECORDS_RECORD_KINDS } from "./record-kinds.js"
export type {
  RecordsRecord,
  RecordsRecordBase,
  RecordsRecordContent,
  RecordsRecordKind,
} from "./record-kinds.js"

/**
 * The records of Reqcoon and the rules of their identity.
 *
 * The identity of a record is the hash of its content, so that a repeated delivery is
 * safe by itself and a change of a record is a new record instead of a change of an old
 * one. The one kind whose id does not cover the whole record is the system version: its
 * identity is its commits, because its name may be added later.
 *
 * The reviews live in two kinds of record: the requirement review and the alignment
 * review of the human. The two reviews of the agent are the two results of an audit
 * report — they live in `review-model.ts`.
 */

/** The version of the shape of a record that this package understands. */
export const RECORDS_SCHEMA_VERSION = 1

/** One repository at one exact commit. */
export interface RecordsSystemCommit {
  /** The repository, by name. */
  readonly repository: string
  /** The exact commit of that repository. */
  readonly commit: string
}

/** One node of a snapshot: its text, its links and its hash — never code, never file content. */
export interface RecordsSnapshotNode {
  /** The id of the node. */
  readonly id: string
  /** The kind of the node (a requirement, a use case, a document …). */
  readonly kind: string
  /** The hash of the content the node had. */
  readonly hash: string
  /** The text of the node, when it has one. */
  readonly text?: string
  /** The links of the node. */
  readonly links?: readonly string[]
}

/**
 * The kinds of node a snapshot holds.
 *
 * They live here, so that the snapshot and every reader of it name the same kinds: a
 * requirement row, a vision statement, a product requirement, and the files the
 * requirements are linked to.
 */
export const RECORDS_SNAPSHOT_NODE_KINDS = {
  requirement: "requirement",
  vision: "vision",
  prq: "prq",
  impl: "implementation",
  test: "test",
  doc: "document",
  reference: "reference",
} as const

/** The snapshot of the commits of a system version. */
export interface RecordsSnapshot {
  /** The nodes of the snapshot. */
  readonly nodes: readonly RecordsSnapshotNode[]
}

/** A named configuration of versions that belong together. */
export interface RecordsSystemVersionRecord extends RecordsRecordBase {
  readonly kind: "system-version"
  /** The system the version belongs to. */
  readonly system: string
  /** The exact commit of each repository. */
  readonly commits: readonly RecordsSystemCommit[]
  /** The snapshot of these commits. */
  readonly snapshot?: RecordsSnapshot
  /** The name of the version — it may be added once. */
  readonly name?: string
  /** ISO-8601 UTC committer timestamp of the primary commit (non-identity metadata). */
  readonly committedAt?: string
}

/** The text for one system version. A correction is a new entry. */
export interface RecordsReleaseNotesRecord extends RecordsRecordBase {
  readonly kind: "release-notes"
  /** The system version the text belongs to. */
  readonly systemVersionId: string
  /** The text itself. */
  readonly text: string
  /** Who wrote it. */
  readonly author: string
  /** When it was written. */
  readonly writtenAt: string
  /** The entry it corrects. */
  readonly supersedes?: string
}

/** One connected node of an audit, with its hash. */
export interface RecordsAuditNode {
  /** The id of the node. */
  readonly id: string
  /** The kind of the node. */
  readonly kind: string
  /** The hash the node had when the audit ran. */
  readonly hash: string
}

/** One difference that the auditor found, with the nodes that may have to change. */
export interface RecordsAuditDifference {
  /** The evidence of this difference — what shows that it is there. */
  readonly evidence: string
  /** The nodes that may have to change because of it. */
  readonly nodes: readonly string[]
}

/** The result of one audit. It never changes. */
export interface RecordsAuditReportRecord extends RecordsRecordBase {
  readonly kind: "audit-report"
  /** The system version the audit ran against. */
  readonly systemVersionId: string
  /** The node the audit started from. */
  readonly startNode: string
  /** The connected nodes, with their hashes. */
  readonly nodes: readonly RecordsAuditNode[]
  /** The result of the audit — there is no third answer. */
  readonly result: "aligned" | "drifted"
  /** How sure the auditor is, in percent. */
  readonly confidence: number
  /** The evidence for the result. */
  readonly evidence: string
  /** The differences the auditor found — with the nodes that may have to change. */
  readonly differences: readonly RecordsAuditDifference[]
  /** What the agent found about the wording and the content of the requirements — absent when it did not review them. */
  readonly requirementReview?: RecordsAgenticRequirementReview
  /** Who audited. */
  readonly auditor: string
  /** When. */
  readonly auditedAt: string
  /** Version of reqoncile that produced the report (SRQ-RCL-010). */
  readonly reqoncileVersion?: string
  /** SHA-256 hash of the prompt sent to the model (SRQ-RCL-010). */
  readonly promptHash?: string
  /** Model identifier that answered the audit (SRQ-RCL-010). */
  readonly model?: string
}

/** The result of one test case of one run. */
export interface RecordsTestResult {
  /** The name of the test case. */
  readonly name: string
  /** What the case did. */
  readonly status: "passed" | "failed" | "error"
  /** What the case said, when it said something. */
  readonly detail?: string
}

/** The results of one run of the tests. It never changes. */
export interface RecordsTestReportRecord extends RecordsRecordBase {
  readonly kind: "test-report"
  /** The system version the run was made against. */
  readonly systemVersionId: string
  /** Which kind of tests ran. */
  readonly kindOfTest: "unit" | "deployment"
  /** All the results of that one run. */
  readonly results: readonly RecordsTestResult[]
  /** When the run happened. */
  readonly ranAt: string
  /** The command the run made. */
  readonly command?: string
}

/**
 * The commits of a system version in a fixed order.
 *
 * The identity of a system version is the set of its commits, so two deliveries that list
 * the repositories in another order are the same version — and not two versions that
 * differ.
 */
export function sortCommits(
  commits: readonly RecordsSystemCommit[],
): readonly RecordsSystemCommit[] {
  return [...commits].sort((left, right) => {
    if (left.repository !== right.repository) return left.repository.localeCompare(right.repository)
    return left.commit.localeCompare(right.commit)
  })
}

/**
 * The content the id of a record is taken over.
 *
 * For every kind but the system version that is the whole record without its id, so that
 * any change of the content is a new record. For the system version it is the system and
 * its commits, because the name and the snapshot may be added later.
 */
export function recordsIdentityContent(record: RecordsRecordContent): unknown {
  switch (record.kind) {
    case "system-version":
      return { system: record.system, commits: sortCommits(record.commits) }
    case "release-notes":
      return {
        systemVersionId: record.systemVersionId,
        text: record.text,
        author: record.author,
        writtenAt: record.writtenAt,
        supersedes: record.supersedes,
      }
    case "audit-report":
      return {
        systemVersionId: record.systemVersionId,
        startNode: record.startNode,
        nodes: record.nodes,
        result: record.result,
        confidence: record.confidence,
        evidence: record.evidence,
        differences: record.differences,
        requirementReview: record.requirementReview,
        auditor: record.auditor,
        auditedAt: record.auditedAt,
      }
    case "test-report":
      return {
        systemVersionId: record.systemVersionId,
        kindOfTest: record.kindOfTest,
        results: record.results,
        ranAt: record.ranAt,
        command: record.command,
      }
    case "human-requirement-review":
      return {
        system: record.system,
        srq: record.srq,
        status: record.status,
        reason: record.reason,
        reviewedAt: record.reviewedAt,
        reviewer: record.reviewer,
        srqHash: record.srqHash,
      }
    case "human-alignment-review":
      return {
        system: record.system,
        srq: record.srq,
        status: record.status,
        reviewedAt: record.reviewedAt,
        reviewer: record.reviewer,
        note: record.note,
        srqHash: record.srqHash,
        implHash: record.implHash,
        testHash: record.testHash,
        docHash: record.docHash,
      }
    case "proposal":
      return proposalIdentityContent(record)
    case "proposal-decision":
      return decisionIdentityContent(record)
    case "benchmark-setup":
    case "benchmark-run":
    case "benchmark-event":
      return benchmarkIdentityContent(record)
  }
}

/** The content as it is stored: the commits in a fixed order, nothing else changed. */
export function normalizeContent(record: RecordsRecordContent): RecordsRecordContent {
  if (record.kind !== "system-version") return record
  return { ...record, commits: sortCommits(record.commits) }
}

/** The id a record must carry, taken over its content. */
export function expectedRecordId(record: RecordsRecordContent): string {
  return recordsContentId(record.kind, recordsIdentityContent(normalizeContent(record)))
}

/** The id of a record of a kind, taken over a content. */
export function recordsContentId(kind: RecordsRecordKind, content: unknown): string {
  return `${kind}:${sha256Hex(canonicalJson(content))}`
}

/** What the service does with a delivery when the record is already stored. */
export type RecordsMerge =
  | { readonly outcome: "store"; readonly record: RecordsRecord }
  | { readonly outcome: "unchanged"; readonly record: RecordsRecord }
  | { readonly outcome: "conflict"; readonly reason: string }

/**
 * What a delivery means against the record that is already stored.
 *
 * The rules come from the plan: the reports and the snapshots never change, the name of a
 * system version may be added once, and a repeated delivery of the same content changes
 * nothing instead of being an error.
 */
export function mergeRecords(
  stored: RecordsRecord | undefined,
  incoming: RecordsRecord,
): RecordsMerge {
  if (!stored) return { outcome: "store", record: incoming }
  if (stored.kind !== incoming.kind) {
    return {
      outcome: "conflict",
      reason: `the stored record is a ${stored.kind}, the delivery is a ${incoming.kind}`,
    }
  }

  // The decision of a proposal is the one kind whose id does not cover its content: the
  // id is the proposal, so that a second decision cannot become a second record. The
  // content is compared instead, and a second decision about one proposal is refused.
  if (incoming.kind === "proposal-decision" && stored.kind === "proposal-decision") {
    return mergeProposalDecision(stored, incoming)
  }

  if (incoming.kind !== "system-version" || stored.kind !== "system-version") {
    const same = canonicalJson(recordsIdentityContent(stored)) === canonicalJson(recordsIdentityContent(incoming))
    if (same) return { outcome: "unchanged", record: stored }
    return {
      outcome: "conflict",
      reason: `the stored ${incoming.kind} holds other content under the same id`,
    }
  }

  const storedCommits = canonicalJson(sortCommits(stored.commits))
  const incomingCommits = canonicalJson(sortCommits(incoming.commits))
  if (storedCommits !== incomingCommits) {
    return {
      outcome: "conflict",
      reason: "the commits of the system version differ from the stored ones",
    }
  }

  const storedSnapshot = canonicalJson(stored.snapshot ?? null)
  const incomingSnapshot = canonicalJson(incoming.snapshot ?? null)
  if (storedSnapshot !== incomingSnapshot) {
    return {
      outcome: "conflict",
      reason:
        stored.snapshot === undefined
          ? "the stored system version has no snapshot; the snapshot is fixed with the first write"
          : "the snapshot does not match the one already stored for the same commits",
    }
  }

  const nextCommittedAt = stored.committedAt ?? incoming.committedAt
  const committedAtAdded = stored.committedAt === undefined && nextCommittedAt !== undefined

  if (stored.name === undefined) {
    if (incoming.name === undefined && !committedAtAdded) return { outcome: "unchanged", record: stored }
    return {
      outcome: "store",
      record: {
        ...stored,
        ...(incoming.name !== undefined ? { name: incoming.name } : {}),
        ...(nextCommittedAt !== undefined ? { committedAt: nextCommittedAt } : {}),
      },
    }
  }
  if (incoming.name === undefined || incoming.name === stored.name) {
    if (!committedAtAdded) return { outcome: "unchanged", record: stored }
    return {
      outcome: "store",
      record: { ...stored, committedAt: nextCommittedAt },
    }
  }
  return {
    outcome: "conflict",
    reason: "the name of the system version was already set and may not be changed",
  }
}
