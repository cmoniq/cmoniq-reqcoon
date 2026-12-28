import type { RecordsSemanticAuditRecord, RecordsSnapshotNode } from "../records/model.js"
import type { RecordsHumanAlignmentReviewRecord } from "../records/review-model.js"
import { allSemanticAudits, type WorkspaceRecords } from "../records/workspace-records.js"
import {
  findSnapshotRequirementNode,
  projectAudits,
  requirementNodeMatchesCurrent,
  selectSemanticAudit,
} from "./audit-freshness.js"
import { combineFileHashes } from "./hash.js"
import type { FileHashEntry, HumanReviewRecord, HumanReviewStatus } from "./types.js"
import type { ReqoncileDifference, ReqoncileSrqAudit } from "./reqoncile-types.js"

/**
 * The files of a requirement as they are now, with the hashes they have.
 *
 * The hashes of the service are compared with these: "outdated" is calculated, never
 * stored.
 */
interface CurrentRequirementFiles {
  /** The hash of the requirement as it is now. */
  readonly srqHash: string
  /** The current requirement wording (Requirement cell alone), for wording-based freshness. */
  readonly wording?: string
  /** The current `## Terms` hash (`hashSrqTerms`), for wording-based freshness. */
  readonly termsHash?: string
  /** The implementation files and their hashes. */
  readonly impl: readonly FileHashEntry[]
  /** The test files and their hashes. */
  readonly tests: readonly FileHashEntry[]
  /** The document files and their hashes. */
  readonly docs: readonly FileHashEntry[]
  /** The normative reference files and their hashes. */
  readonly references?: readonly FileHashEntry[]
}

/** The state of the human alignment review of a requirement. */
interface HumanAlignmentReviewState {
  /** What the state is — "unavailable" when the service cannot be read. */
  readonly status: HumanReviewStatus
  /** The review itself, when there is one. */
  readonly review?: HumanReviewRecord
}

/**
 * The state of the human alignment review of a requirement, as the service holds it.
 *
 * Without the service the state is "unavailable": the review is not missing and nobody
 * reviewed nothing — nobody could read the answers.
 */
export function humanAlignmentReviewState(
  records: WorkspaceRecords | undefined,
  srqId: string,
  project?: string,
): HumanAlignmentReviewState {
  if (!records?.available) return { status: "unavailable" }
  const record = newestReview(records.alignmentReviews, srqId, project)
  if (!record) return { status: "unreviewed" }
  const review: HumanReviewRecord = {
    srq: record.srq,
    status: record.status,
    reviewedAt: record.reviewedAt,
    reviewer: record.reviewer,
    ...(record.note ? { note: record.note } : {}),
    srqHash: record.srqHash,
    implHash: record.implHash,
    testHash: record.testHash,
    docHash: record.docHash,
  }
  return { status: review.status, review }
}

/**
 * The groups of files of a requirement that changed since the audit was made.
 *
 * The groups are the four kinds of files a requirement is made of. An audit of a chain
 * names the files of the other requirements of the chain too, and their hashes say
 * nothing about this requirement: the groups are therefore counted per path.
 */
export interface AuditChanges {
  /** The requirement itself changed. */
  readonly requirement: boolean
  /** An implementation file of the requirement changed. */
  readonly implementation: boolean
  /** A test file of the requirement changed. */
  readonly tests: boolean
  /** A documentation file of the requirement changed. */
  readonly documentation: boolean
  /** A normative reference file of the requirement changed. */
  readonly references: boolean
  /** Only the implementation changed: the requirement and its documentation stayed as they were. */
  readonly implementationAlone: boolean
}

/** The audit of a requirement, with the change it has seen since it was made. */
export interface RequirementAudit extends ReqoncileSrqAudit {
  /** What changed since the audit was made. */
  readonly changes: AuditChanges
}

/**
 * The audit of a requirement, as the service holds it.
 *
 * The newest audit of the requirement is shown, also when it is outdated: an outdated
 * audit is a fact about the past, and hiding it would hide that the state changed.
 *
 * A report that covers the requirement counts too: an audit that started from the
 * product requirement above says something about every requirement below it.
 */
export function auditState(
  records: WorkspaceRecords | undefined,
  srqId: string,
  current: CurrentRequirementFiles,
  project?: string,
): RequirementAudit | undefined {
  if (!records?.available) return undefined
  const audits =
    project !== undefined
      ? projectAudits(records, project, new Set([srqId]))
      : allSemanticAudits(records)
  const report = selectSemanticAudit(
    audits,
    (candidate) => coversNode(candidate, srqId),
    (candidate) => {
      const candidateSnapshot =
        candidate.systemVersionId !== undefined
          ? findSnapshotRequirementNode(records.systemVersions, candidate.systemVersionId, srqId)
          : undefined
      return auditMatchesCurrent(candidate, current, srqId, candidateSnapshot)
    },
  )
  if (!report) return undefined
  const hashes = auditHashes(report, srqId)
  const auditedSnapshotNode =
    report.systemVersionId !== undefined
      ? findSnapshotRequirementNode(records.systemVersions, report.systemVersionId, srqId)
      : undefined
  return {
    srq: srqId,
    kind: report.kind,
    verdict: report.result,
    confidence: report.confidence,
    auditedAt: report.auditedAt,
    agent: report.auditor,
    ...(report.model ? { model: report.model } : {}),
    ...(report.kind === "session-audit" && report.sessionId ? { sessionId: report.sessionId } : {}),
    ...(report.kind === "session-audit" && report.requestId ? { requestId: report.requestId } : {}),
    reasoning: report.evidence,
    differences: differenceStates(audits, srqId, report),
    srqHash: hashes.srqHash,
    implHash: hashes.implHash,
    testHash: hashes.testHash,
    docHash: hashes.docHash,
    matchesCurrentHashes: auditMatchesCurrent(report, current, srqId, auditedSnapshotNode),
    changes: auditChanges(report, current, srqId, auditedSnapshotNode),
  }
}

/**
 * The differences of the newest report, and the ones that are gone.
 *
 * A difference that an older report named and the newest one does not name any more is
 * `gone`: it was reported once and is not there any more.
 */
function differenceStates(
  reports: readonly RecordsSemanticAuditRecord[],
  srqId: string,
  newest: RecordsSemanticAuditRecord,
): ReqoncileDifference[] {
  const open = newest.differences.map(
    (difference): ReqoncileDifference => ({
      evidence: difference.evidence,
      nodes: [...difference.nodes],
      status: "open",
    }),
  )
  const openKeys = new Set(open.map(differenceKey))
  const gone: ReqoncileDifference[] = []
  const seen = new Set<string>()
  for (const report of reports) {
    if (report.auditedAt >= newest.auditedAt) continue
    if (!coversNode(report, srqId)) continue
    for (const difference of report.differences) {
      const key = differenceKey(difference)
      if (openKeys.has(key) || seen.has(key)) continue
      seen.add(key)
      gone.push({ evidence: difference.evidence, nodes: [...difference.nodes], status: "gone" })
    }
  }
  return [...open, ...gone]
}

/** The key of a difference: the nodes it names, not the words of its evidence. */
function differenceKey(difference: { evidence: string; nodes: readonly string[] }): string {
  return [...difference.nodes].sort().join("|")
}

/**
 * The newest review of a requirement.
 *
 * A new review does not erase the old one: both are records, and the newest one is the
 * state of the requirement today.
 */
function newestReview(
  reviews: readonly RecordsHumanAlignmentReviewRecord[],
  srqId: string,
  project?: string,
): RecordsHumanAlignmentReviewRecord | undefined {
  let newest: RecordsHumanAlignmentReviewRecord | undefined
  for (const review of reviews) {
    if (review.srq !== srqId) continue
    if (project !== undefined && review.system !== project) continue
    if (!newest || review.reviewedAt >= newest.reviewedAt) newest = review
  }
  return newest
}

/** Whether a report covers a requirement. */
function coversNode(report: RecordsSemanticAuditRecord, srqId: string): boolean {
  if (report.startNode === srqId) return true
  return report.nodes.some((node) => node.kind === "requirement" && node.id === srqId)
}

/** The hashes of the nodes of an audit, as the cockpit counts them. */
function auditHashes(
  report: RecordsSemanticAuditRecord,
  srqId: string,
): {
  srqHash: string
  implHash: string
  testHash: string
  docHash: string
} {
  const files = { impl: [] as FileHashEntry[], test: [] as FileHashEntry[], docs: [] as FileHashEntry[] }
  let srqHash = ""
  for (const node of report.nodes) {
    const entry: FileHashEntry = { path: node.id, exists: true, sha256: node.hash }
    switch (node.kind) {
      case "requirement":
        // Only the requirement itself carries its hash into the state of the requirement;
        // the requirements above it have their own.
        if (node.id === srqId) srqHash = node.hash
        break
      case "implementation":
        files.impl.push(entry)
        break
      case "test":
        files.test.push(entry)
        break
      case "document":
        files.docs.push(entry)
        break
    }
  }
  return {
    srqHash,
    implHash: combineFileHashes(files.impl),
    testHash: combineFileHashes(files.test),
    docHash: combineFileHashes(files.docs),
  }
}

/**
 * Whether the audit is about the state that is now.
 *
 * The comparison is of the hashes: the requirement, and every file the audit names for
 * it. The files of the other requirements of the chain do not say anything about this
 * requirement.
 */
function auditMatchesCurrent(
  report: RecordsSemanticAuditRecord,
  current: CurrentRequirementFiles,
  srqId: string,
  auditedSnapshotNode: RecordsSnapshotNode | undefined,
): boolean {
  const currentByPath = new Map<string, string | undefined>()
  for (const entry of [...current.impl, ...current.tests, ...current.docs, ...(current.references ?? [])]) {
    currentByPath.set(entry.path, entry.sha256)
  }
  const named = new Set<string>()
  for (const node of report.nodes) {
    if (node.kind === "requirement") {
      if (node.id !== srqId) continue
      if (
        !requirementNodeMatchesCurrent({
          auditedHash: node.hash,
          currentHash: current.srqHash,
          currentWording: current.wording,
          currentTermsHash: current.termsHash,
          auditedSnapshotNode,
        })
      ) {
        return false
      }
      continue
    }
    const now = currentByPath.get(node.id)
    if (now === undefined) continue
    if (now !== node.hash) return false
    named.add(node.id)
  }
  // A file of the requirement that the audit does not name was not part of it.
  for (const path of currentByPath.keys()) {
    if (!named.has(path)) return false
  }
  return true
}

/**
 * What changed since the audit was made.
 *
 * The comparison is per path, like the freshness of the audit: an audit of a chain names
 * the files of the requirements above and below, and their hashes say nothing about this
 * requirement. A file of the requirement that the audit does not name is a change too —
 * the audit did not look at it.
 */
function auditChanges(
  report: RecordsSemanticAuditRecord,
  current: CurrentRequirementFiles,
  srqId: string,
  auditedSnapshotNode: RecordsSnapshotNode | undefined,
): AuditChanges {
  const groupOf = new Map<string, "implementation" | "tests" | "documentation" | "references">()
  for (const entry of current.impl) groupOf.set(entry.path, "implementation")
  for (const entry of current.tests) groupOf.set(entry.path, "tests")
  for (const entry of current.docs) groupOf.set(entry.path, "documentation")
  for (const entry of current.references ?? []) groupOf.set(entry.path, "references")

  const hashOf = new Map<string, string | undefined>()
  for (const entry of [...current.impl, ...current.tests, ...current.docs, ...(current.references ?? [])]) {
    hashOf.set(entry.path, entry.sha256)
  }

  let requirement = false
  let implementation = false
  let tests = false
  let documentation = false
  let references = false
  const named = new Set<string>()

  for (const node of report.nodes) {
    if (node.kind === "requirement") {
      // Only the requirement itself counts: the requirements above it have their own.
      if (
        node.id === srqId &&
        !requirementNodeMatchesCurrent({
          auditedHash: node.hash,
          currentHash: current.srqHash,
          currentWording: current.wording,
          currentTermsHash: current.termsHash,
          auditedSnapshotNode,
        })
      ) {
        requirement = true
      }
      continue
    }
    const group = groupOf.get(node.id)
    if (!group) continue
    named.add(node.id)
    if (hashOf.get(node.id) === node.hash) continue
    if (group === "implementation") implementation = true
    else if (group === "tests") tests = true
    else if (group === "references") references = true
    else documentation = true
  }

  for (const [path, group] of groupOf) {
    if (named.has(path)) continue
    if (group === "implementation") implementation = true
    else if (group === "tests") tests = true
    else if (group === "references") references = true
    else documentation = true
  }

  return {
    requirement,
    implementation,
    tests,
    documentation,
    references,
    implementationAlone: implementation && !requirement && !documentation && !references,
  }
}
