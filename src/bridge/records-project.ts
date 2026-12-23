import type {
  RecordsAuditReportRecord,
  RecordsReleaseNotesRecord,
  RecordsSnapshotNode,
  RecordsSystemCommit,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "../records/model.js"
import type { RecordsHumanAlignmentReviewRecord } from "../records/review-model.js"
import { buildVersionView } from "../records/version-view.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { combineFileHashes } from "../core/hash.js"
import { isHumanAlignmentReviewOutdated } from "../core/review-states.js"
import { latestSystemVersion } from "../core/system-version.js"

/**
 * The state of one project, as the records of the service hold it.
 *
 * The bridge of Marvin answers from here and from nowhere else: the calculation of the
 * checkout is not a source any more. Everything that the answers of the bridge claim —
 * the version, the time, what is outdated, what is missing — comes from the records of
 * the service, and a service that cannot be read leaves the answers unavailable.
 *
 * The state knows the project it was asked about, and it holds the records of that
 * project as they were written: every node, every link, every difference. Nothing is
 * taken out of a record because it names a node of another project — the limit of the
 * projects decides what may be read at all.
 */

/** The version of a project, as the service holds it. */
export interface RecordsVersionState {
  readonly id: string
  readonly name?: string
  /** The commits of the version — the exact state it describes. */
  readonly commits: readonly RecordsSystemCommit[]
  /** The time of the newest record of the version. */
  readonly time?: string
}

/** The audit of a requirement, as the service holds it. */
interface RecordsAuditState {
  readonly verdict: "aligned" | "drifted"
  readonly confidence: number
  readonly evidence: string
  readonly auditedAt: string
  readonly auditor: string
  /** Whether the audit speaks about the snapshot of the version. */
  readonly outdated: boolean
  readonly differences: readonly { readonly evidence: string; readonly nodes: readonly string[] }[]
}

/** The review of a requirement, as the service holds it. */
interface RecordsReviewState {
  readonly status: "fulfilled" | "violated"
  readonly reviewedAt: string
  readonly reviewer: string
  readonly note?: string
  /** Whether the review speaks about the snapshot of the version. */
  readonly outdated: boolean
}

/** One file that a requirement claims, with the hash it had in the snapshot. */
interface RecordsFileState {
  readonly path: string
  readonly kind: string
  readonly hash: string
}

/** One requirement of a project, with everything the records say about it. */
export interface RecordsRequirementState {
  readonly id: string
  /** The wording of the requirement, as the snapshot holds it. */
  readonly text: string
  /** The files the requirement claims. */
  readonly files: readonly RecordsFileState[]
  /** The newest audit that covers the requirement — undefined when none does. */
  readonly audit?: RecordsAuditState
  /** The newest review of the requirement — undefined when nobody reviewed it. */
  readonly review?: RecordsReviewState
}

/** The state of one project, as the records of the service hold it. */
export interface RecordsProjectState {
  readonly project: string
  /** Whether the records could be read at all. */
  readonly available: boolean
  /** Why they could not be read — never empty when they could not. */
  readonly reason?: string
  /** The latest version of the project — undefined when the service holds none. */
  readonly version?: RecordsVersionState
  /** The requirements of the snapshot of the version. */
  readonly requirements: readonly RecordsRequirementState[]
  /** What is missing for the version — never shown as good. */
  readonly missing: readonly string[]
  /** The test reports of the version. */
  readonly testReports: readonly RecordsTestReportRecord[]
  /** The release notes of the version. */
  readonly releaseNotes: readonly RecordsReleaseNotesRecord[]
  /** The audits of the version that do not speak about its snapshot. */
  readonly outdatedAudits: readonly string[]
}

/**
 * The state of one project, as the records of the service hold it.
 *
 * Without a service there is no state: the answer is unavailable and says so. A service
 * that holds no version of the project is available and has no version — the answer says
 * that the version is unknown, and never that the project is empty.
 */
export function projectState(
  records: WorkspaceRecords | undefined,
  project: string,
): RecordsProjectState {
  if (!records) {
    return {
      project,
      available: false,
      reason: "the records of the service are not available",
      requirements: [],
      missing: [],
      testReports: [],
      releaseNotes: [],
      outdatedAudits: [],
    }
  }
  if (!records.available) {
    return {
      project,
      available: false,
      reason: records.reason ?? "the records of the service cannot be read",
      requirements: [],
      missing: [],
      testReports: [],
      releaseNotes: [],
      outdatedAudits: [],
    }
  }

  const version = latestVersion(records, project)
  if (!version) {
    return {
      project,
      available: true,
      requirements: [],
      missing: [],
      testReports: [],
      releaseNotes: [],
      outdatedAudits: [],
    }
  }

  const view = buildVersionView({
    systemVersion: version,
    records: [
      ...records.systemVersions,
      ...records.auditReports,
      ...records.testReports,
      ...records.releaseNotes,
      ...records.alignmentReviews,
    ],
  })
  const nodes = version.snapshot?.nodes ?? []
  const reviews = records.alignmentReviews.filter((review) => review.system === project)
  const requirements = requirementStates(nodes, view.auditReports, reviews)

  return {
    project,
    available: true,
    version: {
      id: version.id,
      ...(version.name ? { name: version.name } : {}),
      commits: version.commits,
      ...(versionTime(version, view, reviews) ? { time: versionTime(version, view, reviews)! } : {}),
    },
    requirements,
    missing: view.missing,
    testReports: view.testReports,
    releaseNotes: view.releaseNotes,
    outdatedAudits: outdatedAuditIds(nodes, view.auditReports),
  }
}

/**
 * The latest version of a project, ordered chronologically instead of by SHA-256 id.
 */
function latestVersion(
  records: WorkspaceRecords,
  project: string,
): RecordsSystemVersionRecord | undefined {
  const versions = records.systemVersions.filter((version) => version.system === project)
  return latestSystemVersion(records, versions)
}

/** The time of the newest record of a version (including its own committedAt timestamp). */
function versionTime(
  version: RecordsSystemVersionRecord,
  view: { auditReports: readonly RecordsAuditReportRecord[]; testReports: readonly RecordsTestReportRecord[]; releaseNotes: readonly RecordsReleaseNotesRecord[] },
  reviews: readonly RecordsHumanAlignmentReviewRecord[],
): string | undefined {
  const times = [
    ...(version.committedAt ? [version.committedAt] : []),
    ...view.auditReports.map((report) => report.auditedAt),
    ...view.testReports.map((report) => report.ranAt),
    ...view.releaseNotes.map((notes) => notes.writtenAt),
    ...reviews.map((review) => review.reviewedAt),
  ]
  if (times.length === 0) return undefined
  return times.reduce((newest, time) => (time > newest ? time : newest))
}

/** The requirements of a snapshot, with their audit and their review. */
function requirementStates(
  nodes: readonly RecordsSnapshotNode[],
  audits: readonly RecordsAuditReportRecord[],
  reviews: readonly RecordsHumanAlignmentReviewRecord[],
): readonly RecordsRequirementState[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  return nodes
    .filter((node) => node.kind === "requirement")
    .map((node) => {
      const files = (node.links ?? [])
        .map((link) => byId.get(link))
        .filter((linked): linked is RecordsSnapshotNode => linked !== undefined)
        .map((linked) => ({ path: linked.id, kind: linked.kind, hash: linked.hash }))
      const audit = newestAudit(audits, node.id)
      const review = newestReview(reviews, node.id)
      return {
        id: node.id,
        text: node.text ?? "",
        files,
        ...(audit
          ? {
              audit: {
                verdict: audit.result,
                confidence: audit.confidence,
                evidence: audit.evidence,
                auditedAt: audit.auditedAt,
                auditor: audit.auditor,
                outdated: auditIsOutdated(audit, node, byId),
                differences: audit.differences.map((difference) => ({
                  evidence: difference.evidence,
                  nodes: [...difference.nodes],
                })),
              },
            }
          : {}),
        ...(review
          ? {
              review: {
                status: review.status,
                reviewedAt: review.reviewedAt,
                reviewer: review.reviewer,
                ...(review.note ? { note: review.note } : {}),
                outdated: isHumanAlignmentReviewOutdated({
                  review,
                  current: snapshotHashes(node.hash, files),
                  audits,
                  srqId: node.id,
                }),
              },
            }
          : {}),
      }
    })
}

/** Combined file hashes of a snapshot requirement node, matching review record hashes. */
function snapshotHashes(
  srqHash: string,
  files: readonly RecordsFileState[],
): { readonly srqHash: string; readonly implHash: string; readonly testHash: string; readonly docHash: string } {
  const impl = files
    .filter((file) => file.kind === "implementation")
    .map((file) => ({ path: file.path, exists: true, sha256: file.hash }))
  const tests = files
    .filter((file) => file.kind === "test")
    .map((file) => ({ path: file.path, exists: true, sha256: file.hash }))
  const docs = files
    .filter((file) => file.kind === "document")
    .map((file) => ({ path: file.path, exists: true, sha256: file.hash }))
  return {
    srqHash,
    implHash: combineFileHashes(impl),
    testHash: combineFileHashes(tests),
    docHash: combineFileHashes(docs),
  }
}

/** The newest audit that covers a requirement. */
function newestAudit(
  audits: readonly RecordsAuditReportRecord[],
  requirementId: string,
): RecordsAuditReportRecord | undefined {
  let newest: RecordsAuditReportRecord | undefined
  for (const audit of audits) {
    if (!covers(audit, requirementId)) continue
    if (!newest || audit.auditedAt > newest.auditedAt) newest = audit
  }
  return newest
}

/** Whether an audit covers a requirement. */
function covers(audit: RecordsAuditReportRecord, requirementId: string): boolean {
  if (audit.startNode === requirementId) return true
  return audit.nodes.some((node) => node.kind === "requirement" && node.id === requirementId)
}

/** The newest review of a requirement. */
function newestReview(
  reviews: readonly RecordsHumanAlignmentReviewRecord[],
  requirementId: string,
): RecordsHumanAlignmentReviewRecord | undefined {
  let newest: RecordsHumanAlignmentReviewRecord | undefined
  for (const review of reviews) {
    if (review.srq !== requirementId) continue
    if (!newest || review.reviewedAt >= newest.reviewedAt) newest = review
  }
  return newest
}

/**
 * Whether an audit speaks about the snapshot of the version.
 *
 * The audit names the requirement and the files it looked at, with the hash they had
 * then. A hash that is not the hash of the snapshot means that the audit is about an
 * older state: it is outdated, and it is shown as outdated.
 */
function auditIsOutdated(
  audit: RecordsAuditReportRecord,
  node: RecordsSnapshotNode,
  byId: ReadonlyMap<string, RecordsSnapshotNode>,
): boolean {
  for (const named of audit.nodes) {
    if (named.kind === "requirement") {
      if (named.id !== node.id) continue
      if (named.hash !== node.hash) return true
      continue
    }
    const linked = byId.get(named.id)
    if (!linked) continue
    if (linked.hash !== named.hash) return true
  }
  return false
}

/** The audits of a version that do not speak about its snapshot. */
function outdatedAuditIds(
  nodes: readonly RecordsSnapshotNode[],
  audits: readonly RecordsAuditReportRecord[],
): readonly string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const outdated: string[] = []
  for (const audit of audits) {
    const node = byId.get(audit.startNode)
    if (!node) continue
    if (auditIsOutdated(audit, node, byId)) outdated.push(audit.startNode)
  }
  return outdated
}
