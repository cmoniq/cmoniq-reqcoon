import type { RecordsSemanticAuditRecord, RecordsSnapshotNode } from "../records/model.js"
import type { RecordsHumanAlignmentReviewRecord } from "../records/review-model.js"
import { type WorkspaceRecords } from "../records/workspace-records.js"
import {
  auditHashes,
  coversNode,
  differenceStates,
  isFreshChanges,
  systemVersionIdsFor,
  type AuditChanges,
  type RequirementAudit,
} from "./artefact-audit-state.js"
import {
  requirementNodeMatchesCurrent,
  selectSemanticAudit,
  testResultChangedSinceAudit,
} from "./audit-freshness.js"
import { getRecordsLookupIndex } from "./records-index.js"
import type { FileHashEntry, HumanReviewRecord, HumanReviewStatus, SrqTestStatus } from "./types.js"

export {
  artefactAuditState,
  type AuditChanges,
  type CurrentArtefactChainState,
  type RequirementAudit,
} from "./artefact-audit-state.js"

/**
 * The files and upstream chain of a requirement as they are now, with the hashes they have.
 *
 * The hashes of the service are compared with these: "outdated" is calculated, never
 * stored.
 */
interface CurrentRequirementFiles {
  /** The system id owning this requirement (used to scope test-report freshness). */
  readonly systemId?: string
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
  /** Traced workflow sections (`WF-*`) and their per-section hashes (SRQ-REQ-097). */
  readonly workflows?: readonly { readonly id: string; readonly workflowHash: string }[]
  /**
   * Accepted current hashes for upstream chain nodes (`VIS`, `PRQ`, `EPI`, `UC`) linked
   * above this requirement. Editing any audited upstream chain node invalidates the audit,
   * while unrelated neighbor SRQs are excluded and stay isolated (SRQ-REQ-006).
   */
  readonly chainNodeHashes?: ReadonlyMap<string, readonly string[]>
  /** Optional local test-result status & timestamp for test-result freshness checks. */
  readonly localTestResult?: {
    readonly status: SrqTestStatus
    readonly generatedAt?: string
  }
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
  const index = getRecordsLookupIndex(records)
  const record = newestReview(index.alignmentReviewsBySrq.get(srqId) ?? [], srqId, project)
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
 * The audit of a system requirement, as the service holds it.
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
  const index = getRecordsLookupIndex(records)
  const effectiveProject = project ?? current.systemId
  const audits = index.auditsCoveringSrq(effectiveProject, srqId)
  if (audits.length === 0) return undefined
  const systemVersionIds = systemVersionIdsFor(records, effectiveProject)
  const scopedTestReports =
    effectiveProject !== undefined && systemVersionIds
      ? (index.testReportsByProject.get(effectiveProject) ?? [])
      : records.testReports
  const changesFor = (candidate: RecordsSemanticAuditRecord): AuditChanges => {
    const candidateSnapshot =
      candidate.systemVersionId !== undefined
        ? index.snapshotRequirementNode(candidate.systemVersionId, srqId)
        : undefined
    const testChanged = testResultChangedSinceAudit({
      report: candidate,
      srqId,
      testReports: scopedTestReports,
      systemVersionIds,
      hasLinkedTests: current.tests.length > 0,
      ...(current.localTestResult ? { localTestResult: current.localTestResult } : {}),
    })
    return auditChanges(candidate, current, srqId, candidateSnapshot, testChanged)
  }
  const report = selectSemanticAudit(
    audits,
    (candidate) => coversNode(candidate, srqId),
    (candidate) => isFreshChanges(changesFor(candidate)),
  )
  if (!report) return undefined
  const hashes = auditHashes(report, srqId)
  const changes = changesFor(report)
  const matchesCurrentHashes = isFreshChanges(changes)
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
    matchesCurrentHashes,
    changes,
  }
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

/**
 * What changed since the audit was made.
 *
 * The comparison is per path and per upstream chain node: an audit of a chain names
 * the files of sibling requirements too, and those sibling files do not invalidate this
 * requirement; while any change to this requirement, its linked files, its audited
 * upstream chain nodes (`VIS`, `PRQ`, `EPI`, `UC`), or its test results marks the audit
 * outdated (SRQ-REQ-006).
 */
function auditChanges(
  report: RecordsSemanticAuditRecord,
  current: CurrentRequirementFiles,
  srqId: string,
  auditedSnapshotNode: RecordsSnapshotNode | undefined,
  testResults: boolean,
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

  const workflowHashById = new Map<string, string>()
  for (const wf of current.workflows ?? []) {
    workflowHashById.set(wf.id, wf.workflowHash)
  }

  let requirement = false
  let implementation = false
  let tests = false
  let documentation = false
  let references = false
  let workflows = false
  let chain = false
  const named = new Set<string>()
  const namedWorkflows = new Set<string>()

  for (const node of report.nodes) {
    if (node.id === srqId && node.kind === "requirement") {
      if (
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
    const upstreamHashes = current.chainNodeHashes?.get(node.id)
    if (upstreamHashes) {
      if (!upstreamHashes.includes(node.hash)) chain = true
      continue
    }
    if (node.kind === "workflow") {
      const currentWfHash = workflowHashById.get(node.id)
      if (currentWfHash !== undefined) {
        namedWorkflows.add(node.id)
        if (currentWfHash !== node.hash) workflows = true
      }
      continue
    }
    if (node.kind === "requirement") continue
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

  for (const [wfId] of workflowHashById) {
    if (!namedWorkflows.has(wfId)) {
      workflows = true
      break
    }
  }

  return {
    requirement,
    implementation,
    tests,
    documentation,
    references,
    workflows,
    chain,
    testResults,
    implementationAlone: implementation && !requirement && !documentation && !references && !workflows && !chain,
  }
}
