import type { RecordsSemanticAuditRecord } from "../records/model.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsHumanRequirementReviewRecord,
} from "../records/review-model.js"
import { type WorkspaceRecords } from "../records/workspace-records.js"
import { selectSemanticAudit } from "./audit-freshness.js"
import { combineFileHashes, hashArtefactText } from "./hash.js"
import { getRecordsLookupIndex } from "./records-index.js"
import { humanAlignmentReviewState, type RequirementAudit } from "./records-state.js"
import type { FileHashEntry, HumanReviewRecord, HumanReviewStatus } from "./types.js"

/**
 * The four kinds of review, as the Cockpit shows them.
 *
 * There are two kinds of review — the requirement review (the wording and the content of
 * a requirement) and the alignment review (whether the product fulfils it) — and each of
 * them is made twice: once by the human and once by the agent. The Cockpit shows the
 * four apart: one review never stands in for another, and one never changes another.
 */

/** What the human decided about the wording and the content of a requirement. */
export type RequirementReviewStatus = "accepted" | "disputed" | "unreviewed" | "unavailable"

/** What the agent found about the wording and the content of a requirement. */
export type AgenticRequirementReviewStatus = "sound" | "flawed" | "unaudited"

/**
 * The state of the requirement review, as the Cockpit shows it.
 *
 * The human verdict wins when there is one, the agentic verdict comes next, and
 * "unreviewed" is what is left when nobody looked at the requirement at all
 * (SRQ-REQ-071). A missing human review alone never makes a requirement "unreviewed":
 * the human column shows the absence, the review itself keeps the verdict of the agent.
 */
export type RequirementReviewState =
  | "accepted"
  | "disputed"
  | "sound"
  | "flawed"
  | "unreviewed"
  | "unavailable"

/** The state of the alignment review, as the Cockpit shows it. */
export type AlignmentReviewState =
  | "fulfilled"
  | "violated"
  | "aligned"
  | "drifted"
  | "unreviewed"
  | "unavailable"

/** What the agent found about the alignment of a requirement. */
export type AgenticAlignmentReviewStatus = "aligned" | "drifted" | "unaudited"

/** The human requirement review of a requirement. */
export interface RequirementReviewRecord {
  /** What the human decided. */
  readonly status: "accepted" | "disputed"
  /** When. */
  readonly reviewedAt: string
  /** Who. */
  readonly reviewer: string
  /** Why the requirement was disputed — a dispute without a reason tells the author nothing. */
  readonly reason?: string
  /** The hash of the text the human looked at. */
  readonly srqHash: string
}

/** The requirement review of a requirement: the human one and the agentic one, apart. */
export interface RequirementReviewView {
  /** The human column of the requirement review. */
  readonly human: RequirementReviewStatus
  /** The agent column of the requirement review. */
  readonly agentic: AgenticRequirementReviewStatus
  /** The state of the review as a whole (SRQ-REQ-071). */
  readonly state: RequirementReviewState
  /** True when the text changed after the human review (SRQ-REQ-069). */
  readonly stale: boolean
  /** The review of the human, when there is one. */
  readonly review?: RequirementReviewRecord
  /** The review of the agent, when there is one. */
  readonly agenticReview?: RecordsAgenticRequirementReview
}

/** The alignment review of a requirement: the human one and the agentic one, apart. */
export interface AlignmentReviewView {
  /** The human column of the alignment review. */
  readonly human: HumanReviewStatus
  /** The agent column of the alignment review. */
  readonly agentic: AgenticAlignmentReviewStatus
  /** The state of the review as a whole. */
  readonly state: AlignmentReviewState
  /** True when the files changed under the review of the human. */
  readonly stale: boolean
  /** The review of the human, when there is one. */
  readonly review?: HumanReviewRecord
}

/**
 * The requirement review of a requirement, as the service holds it.
 *
 * Without the service the state is "unavailable": the review is not missing and nobody
 * reviewed nothing — nobody could read the answers.
 */
export function requirementReviewView(
  records: WorkspaceRecords | undefined,
  targetId: string,
  currentHash: string,
  project?: string,
): RequirementReviewView {
  if (!records?.available) {
    return { human: "unavailable", agentic: "unaudited", state: "unavailable", stale: false }
  }
  const human = humanRequirementReviewState(records, targetId, project)
  const agentic = agenticRequirementReviewState(records, targetId, currentHash, project)
  const state: RequirementReviewState =
    human.status === "accepted" || human.status === "disputed"
      ? human.status
      : agentic.status === "sound" || agentic.status === "flawed"
        ? agentic.status
        : "unreviewed"
  return {
    human: human.status,
    agentic: agentic.status,
    state,
    stale: human.review !== undefined && human.review.srqHash !== currentHash,
    ...(human.review ? { review: human.review } : {}),
    ...(agentic.review ? { agenticReview: agentic.review } : {}),
  }
}

/** The human requirement review of a requirement, as the service holds it. */
function humanRequirementReviewState(
  records: WorkspaceRecords,
  targetId: string,
  project?: string,
): { status: RequirementReviewStatus; review?: RequirementReviewRecord } {
  const index = getRecordsLookupIndex(records)
  const record = newestRequirementReview(
    index.requirementReviewsByTarget.get(targetId) ?? [],
    targetId,
    project,
  )
  if (!record) return { status: "unreviewed" }
  const review: RequirementReviewRecord = {
    status: record.status,
    reviewedAt: record.reviewedAt,
    reviewer: record.reviewer,
    ...(record.reason ? { reason: record.reason } : {}),
    srqHash: record.srqHash,
  }
  return { status: record.status, review }
}

/**
 * The agentic requirement review of a requirement, as the service holds it.
 *
 * It is one of the two results of an audit report. A report that carries no such result
 * has not reviewed the requirement: that is the "unaudited" of the terms, not a verdict.
 */
function agenticRequirementReviewState(
  records: WorkspaceRecords,
  targetId: string,
  currentHash: string,
  project?: string,
): { status: AgenticRequirementReviewStatus; review?: RecordsAgenticRequirementReview } {
  const audits = getRecordsLookupIndex(records).auditsCoveringAnyNode(project, targetId)
  const selected = selectSemanticAudit(
    audits,
    (report) => report.requirementReview !== undefined && coversTarget(report, targetId),
    (report) => report.nodes.some((node) => node.id === targetId && node.hash === currentHash),
  )?.requirementReview
  if (!selected) return { status: "unaudited" }
  return { status: selected.verdict, review: selected }
}

/** Inputs for judging whether a human alignment review is outdated (SRQ-REQ-045). */
export interface HumanAlignmentReviewStalenessInput {
  readonly review: Pick<
    HumanReviewRecord,
    "status" | "reviewedAt" | "srqHash" | "implHash" | "testHash" | "docHash"
  >
  readonly current: {
    readonly srqHash: string
    readonly implHash: string
    readonly testHash: string
    readonly docHash: string
  }
  readonly audits: readonly RecordsSemanticAuditRecord[]
  readonly srqId: string
}

/**
 * Tells whether a human alignment review is outdated (SRQ-REQ-045).
 *
 * A human alignment review becomes outdated when the requirement text changes, or when linked
 * files change and a subsequent audit finds an affecting change (drift/differences, or an
 * aligned audit after a human `violated` verdict). An unaudited file edit or a post-review
 * audit confirming `aligned` on a `fulfilled` review leaves the review current.
 */
export function isHumanAlignmentReviewOutdated(
  input: HumanAlignmentReviewStalenessInput,
): boolean {
  const { review, current, audits, srqId } = input
  if (review.srqHash !== current.srqHash) return true

  const filesChanged =
    review.implHash !== current.implHash ||
    review.testHash !== current.testHash ||
    review.docHash !== current.docHash
  if (!filesChanged) return false

  return audits.some(
    (report) =>
      coversTarget(report, srqId) &&
      report.auditedAt > review.reviewedAt &&
      auditInspectedChangedFiles(report, review) &&
      auditFoundAffectingChange(report, review.status),
  )
}

/**
 * The alignment review of a requirement, from the review of the human and the audit.
 *
 * The human verdict wins when there is one. Without a human review the audit of the
 * agent speaks, and without an audit the review is unreviewed. The review of the human
 * is outdated when the requirement text changes or an audit finds an affecting change
 * (SRQ-REQ-045).
 */
export function alignmentReviewState(
  records: WorkspaceRecords | undefined,
  srqId: string,
  current: { srqHash: string; implHash: string; testHash: string; docHash: string },
  audit: RequirementAudit | undefined,
  project?: string,
): AlignmentReviewView {
  const human = humanAlignmentReviewState(records, srqId, project)
  const stale = human.review
    ? isHumanAlignmentReviewOutdated({
        review: human.review,
        current,
        audits: records
          ? getRecordsLookupIndex(records).auditsCoveringAnyNode(project, srqId)
          : [],
        srqId,
      })
    : false
  const agentic: AgenticAlignmentReviewStatus = audit ? audit.verdict : "unaudited"
  const state: AlignmentReviewState =
    human.status === "fulfilled" || human.status === "violated"
      ? human.status
      : human.status === "unavailable"
        ? "unavailable"
        : agentic === "aligned" || agentic === "drifted"
          ? agentic
          : "unreviewed"
  return {
    human: human.status,
    agentic,
    state,
    stale,
    ...(human.review ? { review: human.review } : {}),
  }
}

/**
 * The requirement review of a product requirement, an epic or a use case.
 *
 * They live in a file of their own: the hash of the file is the hash of the text the
 * human looked at, and a changed text makes the review outdated (SRQ-REQ-069).
 */
export function artefactRequirementReview(
  records: WorkspaceRecords | undefined,
  targetId: string,
  rootDir: string,
  file: string,
  project?: string,
): RequirementReviewView {
  return requirementReviewView(records, targetId, hashArtefactText(rootDir, file), project)
}

/**
 * The newest review of a requirement.
 *
 * A new review does not erase the old one: both are records, and the newest one is the
 * state of the requirement today.
 */
function newestRequirementReview(
  reviews: readonly RecordsHumanRequirementReviewRecord[],
  targetId: string,
  project?: string,
): RecordsHumanRequirementReviewRecord | undefined {
  let newest: RecordsHumanRequirementReviewRecord | undefined
  for (const review of reviews) {
    if (review.srq !== targetId) continue
    if (project !== undefined && review.system !== project) continue
    if (!newest || review.reviewedAt >= newest.reviewedAt) newest = review
  }
  return newest
}

/**
 * Whether an audit report inspected files differing from the reviewed hashes.
 *
 * An audit whose recorded file hashes all equal the review's hashes only judged the
 * already-reviewed state, never a later change. A requirement-only audit record (carrying
 * no file nodes) is treated as inspecting the post-review state when files have changed.
 */
function auditInspectedChangedFiles(
  report: RecordsSemanticAuditRecord,
  review: Pick<HumanReviewRecord, "implHash" | "testHash" | "docHash">,
): boolean {
  const impl: FileHashEntry[] = []
  const tests: FileHashEntry[] = []
  const docs: FileHashEntry[] = []
  for (const node of report.nodes) {
    const entry: FileHashEntry = { path: node.id, exists: true, sha256: node.hash }
    if (node.kind === "implementation") impl.push(entry)
    else if (node.kind === "test") tests.push(entry)
    else if (node.kind === "document") docs.push(entry)
  }
  if (impl.length === 0 && tests.length === 0 && docs.length === 0) return true
  return (
    combineFileHashes(impl) !== review.implHash ||
    combineFileHashes(tests) !== review.testHash ||
    combineFileHashes(docs) !== review.docHash
  )
}

/** Whether an audit verdict represents an affecting change for a human alignment review. */
function auditFoundAffectingChange(
  report: RecordsSemanticAuditRecord,
  humanStatus: HumanReviewStatus,
): boolean {
  if (report.result === "drifted" || report.differences.length > 0) return true
  return humanStatus === "violated" && report.result === "aligned"
}

/**
 * Whether an audit report covers a requirement.
 *
 * A report covers a requirement when it started from it or when it names it as a node of
 * the chain it looked at.
 */
function coversTarget(
  report: { readonly startNode: string; readonly nodes: readonly { readonly id: string }[] },
  targetId: string,
): boolean {
  if (report.startNode === targetId) return true
  return report.nodes.some((node) => node.id === targetId)
}
