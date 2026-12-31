import type {
  RecordsSemanticAuditRecord,
  RecordsSnapshotNode,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "../records/model.js"
import type {
  RecordsHumanAlignmentReviewRecord,
  RecordsHumanRequirementReviewRecord,
} from "../records/review-model.js"
import { allSemanticAudits, type WorkspaceRecords } from "../records/workspace-records.js"

/**
 * Lazy read-only O(1) lookup index cached per `WorkspaceRecords` instance via a `WeakMap`.
 *
 * Eliminates repeated O(N) scans across thousands of stored system versions, semantic audits,
 * test reports, release notes, and human reviews when evaluating every requirement across all
 * projects in a workspace. Never mutates or retains `WorkspaceRecords` beyond caller lifetime.
 */
export interface RecordsLookupIndex {
  readonly allAudits: readonly RecordsSemanticAuditRecord[]
  readonly versionById: ReadonlyMap<string, RecordsSystemVersionRecord>
  readonly versionsByProject: ReadonlyMap<string, readonly RecordsSystemVersionRecord[]>
  readonly versionIdsByProject: ReadonlyMap<string, ReadonlySet<string>>
  readonly auditsByProject: ReadonlyMap<string, readonly RecordsSemanticAuditRecord[]>
  readonly orphanAudits: readonly RecordsSemanticAuditRecord[]
  readonly testReportsByVersion: ReadonlyMap<string, readonly RecordsTestReportRecord[]>
  readonly testReportsByProject: ReadonlyMap<string, readonly RecordsTestReportRecord[]>
  readonly latestTimestampByVersion: ReadonlyMap<string, string>
  readonly alignmentReviewsBySrq: ReadonlyMap<string, readonly RecordsHumanAlignmentReviewRecord[]>
  readonly requirementReviewsByTarget: ReadonlyMap<string, readonly RecordsHumanRequirementReviewRecord[]>
  snapshotRequirementNode(versionId: string, srqId: string): RecordsSnapshotNode | undefined
  auditsCoveringSrq(project: string | undefined, srqId: string): readonly RecordsSemanticAuditRecord[]
  auditsCoveringAnyNode(project: string | undefined, targetId: string): readonly RecordsSemanticAuditRecord[]
}

const EMPTY_AUDITS: readonly RecordsSemanticAuditRecord[] = []
const INDEX_CACHE = new WeakMap<WorkspaceRecords, RecordsLookupIndex>()

function pushToMapArray<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const existing = map.get(key)
  if (existing) existing.push(value)
  else map.set(key, [value])
}

function recordNewestVersionTimestamp(
  target: Map<string, string>,
  versionId: string | undefined,
  timestamp: string,
): void {
  if (!versionId || !timestamp) return
  const current = target.get(versionId)
  if (current === undefined || timestamp > current) {
    target.set(versionId, timestamp)
  }
}

function indexAuditsByNode(
  audits: readonly RecordsSemanticAuditRecord[],
  requirementNodesOnly: boolean,
): Map<string, RecordsSemanticAuditRecord[]> {
  const byNode = new Map<string, RecordsSemanticAuditRecord[]>()
  for (const audit of audits) {
    const covered = new Set<string>()
    if (audit.startNode) covered.add(audit.startNode)
    for (const node of audit.nodes) {
      if (requirementNodesOnly && node.kind !== "requirement") continue
      covered.add(node.id)
    }
    for (const id of covered) {
      pushToMapArray(byNode, id, audit)
    }
  }
  return byNode
}

function buildRecordsLookupIndex(records: WorkspaceRecords): RecordsLookupIndex {
  const allAudits = allSemanticAudits(records)
  const versionById = new Map<string, RecordsSystemVersionRecord>()
  const versionsByProject = new Map<string, RecordsSystemVersionRecord[]>()
  const versionIdsByProject = new Map<string, Set<string>>()

  for (const version of records.systemVersions) {
    versionById.set(version.id, version)
    pushToMapArray(versionsByProject, version.system, version)
    let idSet = versionIdsByProject.get(version.system)
    if (!idSet) {
      idSet = new Set<string>()
      versionIdsByProject.set(version.system, idSet)
    }
    idSet.add(version.id)
  }

  const auditsByProject = new Map<string, RecordsSemanticAuditRecord[]>()
  const orphanAudits: RecordsSemanticAuditRecord[] = []
  const latestTimestampByVersion = new Map<string, string>()

  for (const audit of allAudits) {
    if (audit.systemVersionId) {
      recordNewestVersionTimestamp(latestTimestampByVersion, audit.systemVersionId, audit.auditedAt)
    }
    if (audit.kind === "session-audit") {
      pushToMapArray(auditsByProject, audit.system, audit)
      continue
    }
    const owner = versionById.get(audit.systemVersionId)?.system
    if (owner !== undefined) {
      pushToMapArray(auditsByProject, owner, audit)
    } else {
      orphanAudits.push(audit)
    }
  }

  const testReportsByVersion = new Map<string, RecordsTestReportRecord[]>()
  const testReportsByProject = new Map<string, RecordsTestReportRecord[]>()
  for (const report of records.testReports) {
    pushToMapArray(testReportsByVersion, report.systemVersionId, report)
    recordNewestVersionTimestamp(latestTimestampByVersion, report.systemVersionId, report.ranAt)
    const owner = versionById.get(report.systemVersionId)?.system
    if (owner !== undefined) {
      pushToMapArray(testReportsByProject, owner, report)
    }
  }

  for (const notes of records.releaseNotes) {
    recordNewestVersionTimestamp(latestTimestampByVersion, notes.systemVersionId, notes.writtenAt)
  }

  const alignmentReviewsBySrq = new Map<string, RecordsHumanAlignmentReviewRecord[]>()
  for (const review of records.alignmentReviews) {
    pushToMapArray(alignmentReviewsBySrq, review.srq, review)
  }

  const requirementReviewsByTarget = new Map<string, RecordsHumanRequirementReviewRecord[]>()
  for (const review of records.requirementReviews) {
    pushToMapArray(requirementReviewsByTarget, review.srq, review)
  }

  const snapshotReqNodesByVersion = new Map<string, ReadonlyMap<string, RecordsSnapshotNode>>()
  let allAuditsByReqNode: Map<string, RecordsSemanticAuditRecord[]> | undefined
  let allAuditsByAnyNode: Map<string, RecordsSemanticAuditRecord[]> | undefined
  let orphanAuditsByReqNode: Map<string, RecordsSemanticAuditRecord[]> | undefined
  let orphanAuditsByAnyNode: Map<string, RecordsSemanticAuditRecord[]> | undefined
  const projectAuditsByReqNode = new Map<string, Map<string, RecordsSemanticAuditRecord[]>>()
  const projectAuditsByAnyNode = new Map<string, Map<string, RecordsSemanticAuditRecord[]>>()

  const getOrphanByReq = (): Map<string, RecordsSemanticAuditRecord[]> => {
    if (!orphanAuditsByReqNode) orphanAuditsByReqNode = indexAuditsByNode(orphanAudits, true)
    return orphanAuditsByReqNode
  }

  const getOrphanByAny = (): Map<string, RecordsSemanticAuditRecord[]> => {
    if (!orphanAuditsByAnyNode) orphanAuditsByAnyNode = indexAuditsByNode(orphanAudits, false)
    return orphanAuditsByAnyNode
  }

  const snapshotRequirementNode = (
    versionId: string,
    srqId: string,
  ): RecordsSnapshotNode | undefined => {
    let nodesById = snapshotReqNodesByVersion.get(versionId)
    if (!nodesById) {
      const map = new Map<string, RecordsSnapshotNode>()
      const version = versionById.get(versionId)
      for (const node of version?.snapshot?.nodes ?? []) {
        if (node.kind === "requirement" && !map.has(node.id)) {
          map.set(node.id, node)
        }
      }
      snapshotReqNodesByVersion.set(versionId, map)
      nodesById = map
    }
    return nodesById.get(srqId)
  }

  const auditsCoveringSrq = (
    project: string | undefined,
    srqId: string,
  ): readonly RecordsSemanticAuditRecord[] => {
    if (project === undefined) {
      if (!allAuditsByReqNode) allAuditsByReqNode = indexAuditsByNode(allAudits, true)
      return allAuditsByReqNode.get(srqId) ?? EMPTY_AUDITS
    }
    let perProject = projectAuditsByReqNode.get(project)
    if (!perProject) {
      perProject = indexAuditsByNode(auditsByProject.get(project) ?? EMPTY_AUDITS, true)
      projectAuditsByReqNode.set(project, perProject)
    }
    const own = perProject.get(srqId)
    if (orphanAudits.length === 0) return own ?? EMPTY_AUDITS
    const orphans = getOrphanByReq().get(srqId)
    if (!own) return orphans ?? EMPTY_AUDITS
    if (!orphans) return own
    return [...own, ...orphans]
  }

  const auditsCoveringAnyNode = (
    project: string | undefined,
    targetId: string,
  ): readonly RecordsSemanticAuditRecord[] => {
    if (project === undefined) {
      if (!allAuditsByAnyNode) allAuditsByAnyNode = indexAuditsByNode(allAudits, false)
      return allAuditsByAnyNode.get(targetId) ?? EMPTY_AUDITS
    }
    let perProject = projectAuditsByAnyNode.get(project)
    if (!perProject) {
      perProject = indexAuditsByNode(auditsByProject.get(project) ?? EMPTY_AUDITS, false)
      projectAuditsByAnyNode.set(project, perProject)
    }
    const own = perProject.get(targetId)
    if (orphanAudits.length === 0) return own ?? EMPTY_AUDITS
    const orphans = getOrphanByAny().get(targetId)
    if (!own) return orphans ?? EMPTY_AUDITS
    if (!orphans) return own
    return [...own, ...orphans]
  }

  return {
    allAudits,
    versionById,
    versionsByProject,
    versionIdsByProject,
    auditsByProject,
    orphanAudits,
    testReportsByVersion,
    testReportsByProject,
    latestTimestampByVersion,
    alignmentReviewsBySrq,
    requirementReviewsByTarget,
    snapshotRequirementNode,
    auditsCoveringSrq,
    auditsCoveringAnyNode,
  }
}

/** Return the cached O(1) lookup index for `records`, building it once on first access. */
export function getRecordsLookupIndex(records: WorkspaceRecords): RecordsLookupIndex {
  const existing = INDEX_CACHE.get(records)
  if (existing) return existing
  const built = buildRecordsLookupIndex(records)
  INDEX_CACHE.set(records, built)
  return built
}
