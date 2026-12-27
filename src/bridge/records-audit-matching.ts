import {
  findSnapshotRequirementNode,
  requirementNodeMatchesCurrent,
  type SystemVersionLookup,
} from "../core/audit-freshness.js"
import { wordingOfSnapshotText } from "../core/requirement-text.js"
import type { RecordsSemanticAuditRecord, RecordsSnapshotNode } from "../records/model.js"
import { allSemanticAudits, type WorkspaceRecords } from "../records/workspace-records.js"

const NON_FILE_NODE_KINDS = new Set(["requirement", "vision", "prq"])

/**
 * Audit reports that belong to a project across all of its recorded system versions.
 *
 * Audits are attached to the system version that was checked when they ran, while
 * freshness is determined by comparing the audited node hashes against the latest
 * snapshot (SRQ-REQ-008). Audits whose system-version record belongs to another project
 * are excluded; an audit whose system-version record was never delivered still matches
 * only if it covers one of this project's requirements.
 */
export function projectAudits(
  records: WorkspaceRecords,
  project: string,
  requirementIds: ReadonlySet<string>,
): readonly RecordsSemanticAuditRecord[] {
  const systemByVersionId = new Map(
    records.systemVersions.map((candidate) => [candidate.id, candidate.system]),
  )
  return allSemanticAudits(records).filter((audit) => {
    if (audit.kind === "session-audit") return audit.system === project
    const owner = systemByVersionId.get(audit.systemVersionId)
    if (owner !== undefined) return owner === project
    return (
      requirementIds.has(audit.startNode) ||
      audit.nodes.some((node) => node.kind === "requirement" && requirementIds.has(node.id))
    )
  })
}

/** The newest audit that covers a requirement. */
export function newestAudit(
  audits: readonly RecordsSemanticAuditRecord[],
  requirementId: string,
): RecordsSemanticAuditRecord | undefined {
  let newest: RecordsSemanticAuditRecord | undefined
  for (const audit of audits) {
    if (!covers(audit, requirementId)) continue
    if (!newest || audit.auditedAt > newest.auditedAt) newest = audit
  }
  return newest
}

/** Whether an audit covers a requirement. */
function covers(audit: RecordsSemanticAuditRecord, requirementId: string): boolean {
  if (audit.startNode === requirementId) return true
  return audit.nodes.some((node) => node.kind === "requirement" && node.id === requirementId)
}

/**
 * Match an audit's file node id to a linked snapshot node of the requirement.
 *
 * Audits record paths relative to the project root (`src/foo.ts`), while monorepo
 * snapshots store repository-relative paths (`08_devOps_projects/reqcoon/src/foo.ts`).
 * Exact match wins; otherwise a unique path-segment suffix match resolves the prefix
 * without crossing into unrelated files from a chain audit.
 */
function resolveLinkedNode(
  namedId: string,
  linkIds: ReadonlySet<string>,
  byId: ReadonlyMap<string, RecordsSnapshotNode>,
): RecordsSnapshotNode | undefined {
  if (linkIds.has(namedId)) return byId.get(namedId)
  const namedSuffix = `/${namedId}`
  let match: RecordsSnapshotNode | undefined
  for (const link of linkIds) {
    if (!link.endsWith(namedSuffix) && !namedId.endsWith(`/${link}`)) continue
    if (match !== undefined) return undefined
    match = byId.get(link)
  }
  return match
}

/**
 * Whether an audit speaks about the snapshot of the version.
 *
 * The audit names the requirement and the files it looked at, with the hash they had
 * then. A hash that is not the hash of the snapshot — or a newly linked file that an
 * audit with file nodes did not inspect — means that the audit is about an older state:
 * it is outdated, and it is shown as outdated.
 */
export function auditIsOutdated(
  audit: RecordsSemanticAuditRecord,
  node: RecordsSnapshotNode,
  byId: ReadonlyMap<string, RecordsSnapshotNode>,
  systemVersions?: SystemVersionLookup,
): boolean {
  const linkIds = node.links !== undefined ? new Set(node.links) : undefined
  const matchedLinks = new Set<string>()
  let auditHasFiles = false
  const auditedSnapshotNode =
    audit.systemVersionId !== undefined
      ? findSnapshotRequirementNode(systemVersions, audit.systemVersionId, node.id)
      : undefined
  const currentWording = node.text !== undefined ? wordingOfSnapshotText(node.text) : undefined

  for (const named of audit.nodes) {
    if (named.kind === "requirement") {
      if (named.id !== node.id) continue
      if (
        !requirementNodeMatchesCurrent({
          auditedHash: named.hash,
          currentHash: node.hash,
          currentWording,
          currentTermsHash: node.termsHash,
          auditedSnapshotNode,
        })
      ) {
        return true
      }
      continue
    }
    if (NON_FILE_NODE_KINDS.has(named.kind)) continue
    auditHasFiles = true
    const linked = linkIds ? resolveLinkedNode(named.id, linkIds, byId) : byId.get(named.id)
    if (!linked) continue
    matchedLinks.add(linked.id)
    if (linked.hash !== named.hash) return true
  }

  if (linkIds && auditHasFiles) {
    for (const link of linkIds) {
      const target = byId.get(link)
      if (!target || NON_FILE_NODE_KINDS.has(target.kind)) continue
      if (!matchedLinks.has(link)) return true
    }
  }
  return false
}
