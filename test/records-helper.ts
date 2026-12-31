import { expectedRecordId, RECORDS_SCHEMA_VERSION, type RecordsAuditNode, type RecordsAuditReportRecord } from "../src/records/model.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsHumanAlignmentReviewRecord,
  RecordsHumanRequirementReviewRecord,
} from "../src/records/review-model.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import type {
  RecordsProposalDecisionRecord,
  RecordsProposalRecord,
  RecordsProposalTargetKind,
} from "../src/records/proposal-model.js"
import type { FileHashEntry } from "../src/core/types.js"

/**
 * The records of the service, built by hand for the tests.
 *
 * The clients read the records only from the service. A test that wants a review in the
 * report builds the record here — with the hashes of the requirement it belongs to — and
 * hands the records to the engine. A test that wants no service at all builds the
 * unavailable records: the review is then not missing, it is unknown.
 */

/** The records of a service that holds nothing. */
export function emptyRecords(): WorkspaceRecords {
  return {
    available: true,
    systemVersions: [],
    alignmentReviews: [],
    requirementReviews: [],
    auditReports: [],
    sessionAudits: [],
    testReports: [],
    releaseNotes: [],
    proposals: [],
    proposalDecisions: [],
  }
}

/** The records of a service that cannot be read. */
export function unavailableRecords(reason = "the records service cannot be reached"): WorkspaceRecords {
  return {
    available: false,
    reason,
    systemVersions: [],
    alignmentReviews: [],
    requirementReviews: [],
    auditReports: [],
    sessionAudits: [],
    testReports: [],
    releaseNotes: [],
    proposals: [],
    proposalDecisions: [],
  }
}

/** What an alignment review of the test needs. */
export interface ReviewSeed {
  readonly system: string
  readonly srq: string
  readonly status: "fulfilled" | "violated"
  readonly reviewedAt: string
  readonly reviewer?: string
  readonly note?: string
  readonly srqHash: string
  readonly implHash: string
  readonly testHash: string
  readonly docHash: string
}

/** One alignment review, as the service holds it. */
export function alignmentReviewRecord(seed: ReviewSeed): RecordsHumanAlignmentReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-alignment-review" as const,
    system: seed.system,
    srq: seed.srq,
    status: seed.status,
    reviewedAt: seed.reviewedAt,
    reviewer: seed.reviewer ?? "test",
    ...(seed.note ? { note: seed.note } : {}),
    srqHash: seed.srqHash,
    implHash: seed.implHash,
    testHash: seed.testHash,
    docHash: seed.docHash,
  }
  return { id: expectedRecordId(content), ...content }
}

/** What a requirement review of the test needs. */
export interface RequirementReviewSeed {
  readonly system: string
  readonly srq: string
  readonly status: "accepted" | "disputed"
  readonly reviewedAt: string
  readonly reviewer?: string
  readonly reason?: string
  readonly srqHash: string
}

/** One requirement review, as the service holds it. */
export function requirementReviewRecord(
  seed: RequirementReviewSeed,
): RecordsHumanRequirementReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-requirement-review" as const,
    system: seed.system,
    srq: seed.srq,
    status: seed.status,
    ...(seed.reason ? { reason: seed.reason } : {}),
    reviewedAt: seed.reviewedAt,
    reviewer: seed.reviewer ?? "test",
    srqHash: seed.srqHash,
  }
  return { id: expectedRecordId(content), ...content }
}

/** The records of a service that holds the given alignment reviews. */
export function recordsWithAlignmentReviews(seeds: readonly ReviewSeed[]): WorkspaceRecords {
  return { ...emptyRecords(), alignmentReviews: seeds.map(alignmentReviewRecord) }
}

/** The records of a service that holds the given requirement reviews. */
export function recordsWithRequirementReviews(
  seeds: readonly RequirementReviewSeed[],
): WorkspaceRecords {
  return { ...emptyRecords(), requirementReviews: seeds.map(requirementReviewRecord) }
}

/**
 * The audit of a requirement, as the service holds it.
 *
 * The audit names the requirement and every file it looked at, with the hash the file
 * had then. An audit that names the files of today matches the state of today.
 */
export function auditReportFor(
  node: {
    readonly id: string
    readonly srqHash: string
    readonly impl: readonly FileHashEntry[]
    readonly tests: readonly FileHashEntry[]
    readonly docs: readonly FileHashEntry[]
  },
  options: {
    readonly system: string
    readonly systemVersionId?: string
    readonly srqHashOverride?: string
    readonly result?: "aligned" | "drifted"
    readonly auditedAt?: string
    readonly auditor?: string
    readonly evidence?: string
    /** Make the audit speak about files that changed since: its hashes are wrong. */
    readonly outdated?: boolean
    /** The agentic requirement review of the report — the second result of an audit. */
    readonly requirementReview?: RecordsAgenticRequirementReview
  },
): RecordsAuditReportRecord {
  const nodes: RecordsAuditNode[] = [
    { id: node.id, kind: "requirement", hash: options.srqHashOverride ?? node.srqHash },
  ]
  const kinds: readonly (readonly ["implementation" | "test" | "document", readonly FileHashEntry[]])[] = [
    ["implementation", node.impl],
    ["test", node.tests],
    ["document", node.docs],
  ]
  for (const [kind, files] of kinds) {
    for (const file of files) {
      if (!file.exists || file.sha256 === undefined) continue
      nodes.push({ id: file.path, kind, hash: options.outdated ? "0".repeat(64) : file.sha256 })
    }
  }
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId: options.systemVersionId ?? `${options.system}@1`,
    startNode: node.id,
    nodes,
    result: options.result ?? "aligned",
    confidence: 90,
    evidence: options.evidence ?? "The requirement says what the code does.",
    differences:
      (options.result ?? "aligned") === "drifted"
        ? [{ evidence: "The code does not do what the requirement says.", nodes: [node.id] }]
        : [],
    auditor: options.auditor ?? "reqoncile",
    auditedAt: options.auditedAt ?? "2026-11-30T09:00:00.000Z",
    ...(options.requirementReview ? { requirementReview: options.requirementReview } : {}),
  }
  return { id: expectedRecordId(content), ...content }
}

/** The records of a service that holds the given audits. */
export function recordsWithAudits(audits: readonly RecordsAuditReportRecord[]): WorkspaceRecords {
  return { ...emptyRecords(), auditReports: [...audits] }
}

/** What a proposal of the test needs. */
export interface ProposalSeed {
  readonly system: string
  readonly target: string
  readonly targetKind?: RecordsProposalTargetKind
  readonly newText: string
  readonly facts: string
  readonly newHash?: string
  readonly proposer?: string
  readonly reason?: string
  readonly proposedAt?: string
}

/** One proposal, as the service holds it. */
export function proposalRecord(seed: ProposalSeed): RecordsProposalRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "proposal" as const,
    system: seed.system,
    target: seed.target,
    targetKind: seed.targetKind ?? ("SRQ" as const),
    newText: seed.newText,
    facts: seed.facts,
    newHash: seed.newHash ?? `${seed.facts}-new`,
    proposer: seed.proposer ?? "agent",
    reason: seed.reason ?? "The wording does not say what the code does.",
    proposedAt: seed.proposedAt ?? "2026-12-04T09:00:00.000Z",
  }
  return { id: expectedRecordId(content), ...content }
}

/** What a decision of the test needs. */
export interface ProposalDecisionSeed {
  readonly system: string
  readonly proposalId: string
  readonly target: string
  readonly status: "accepted" | "rejected"
  readonly reason?: string
  readonly facts: string
  readonly decidedAt?: string
  readonly decider?: string
}

/** One decision about a proposal, as the service holds it. */
export function proposalDecisionRecord(
  seed: ProposalDecisionSeed,
): RecordsProposalDecisionRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "proposal-decision" as const,
    system: seed.system,
    proposalId: seed.proposalId,
    target: seed.target,
    status: seed.status,
    ...(seed.reason ? { reason: seed.reason } : {}),
    facts: seed.facts,
    decidedAt: seed.decidedAt ?? "2026-12-04T10:00:00.000Z",
    decider: seed.decider ?? "operator",
  }
  return { id: expectedRecordId(content), ...content }
}

/** The records of a service that holds the given proposals and decisions. */
export function recordsWithProposals(
  proposals: readonly RecordsProposalRecord[],
  decisions: readonly RecordsProposalDecisionRecord[] = [],
): WorkspaceRecords {
  return { ...emptyRecords(), proposals: [...proposals], proposalDecisions: [...decisions] }
}

/**
 * A proposal of a change of a requirement, as the samples of the tests make it.
 *
 * The facts are the hash of the text the proposal was made on, so a decision that names
 * other facts is a decision about a proposal whose facts have changed since it was made.
 */
export function sampleProposal(): RecordsProposalRecord {
  return proposalRecord({
    system: "reqcoon",
    target: "SRQ-REQ-001",
    newText: "The records of Reqcoon live in one database.",
    facts: "b".repeat(64),
  })
}

/**
 * A decision about the sample proposal.
 *
 * The facts are the facts of the proposal, so that the service accepts the decision: a
 * decision with other facts is refused, because the change no longer fits.
 */
export function sampleProposalDecision(): RecordsProposalDecisionRecord {
  const proposal = sampleProposal()
  return proposalDecisionRecord({
    system: proposal.system,
    proposalId: proposal.id,
    target: proposal.target,
    status: "accepted",
    facts: proposal.facts,
  })
}
