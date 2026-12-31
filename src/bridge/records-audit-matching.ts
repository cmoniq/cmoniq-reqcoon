import {
  findSnapshotRequirementNode,
  projectAudits,
  requirementNodeMatchesCurrent,
  selectSemanticAudit,
  testResultChangedSinceAudit,
  type SystemVersionLookup,
} from "../core/audit-freshness.js"
import { wordingOfSnapshotText } from "../core/requirement-text.js"
import type {
  RecordsSemanticAuditRecord,
  RecordsSnapshotNode,
  RecordsTestReportRecord,
} from "../records/model.js"

const NON_FILE_NODE_KINDS = new Set(["requirement", "vision", "prq"])

export { projectAudits }

/** Snapshot context used to judge whether an automated `audit-report` is still current. */
export interface CurrentSnapshotContext {
  readonly node: RecordsSnapshotNode
  readonly byId: ReadonlyMap<string, RecordsSnapshotNode>
  readonly systemVersions?: SystemVersionLookup
  readonly testContext?: {
    readonly testReports?: readonly RecordsTestReportRecord[]
    readonly systemVersionIds?: ReadonlySet<string>
  }
  /** Workflow hashes from latest stored snapshots of sibling projects (SRQ-REQ-097). */
  readonly externalWorkflowHashes?: ReadonlyMap<string, string>
}

/**
 * The selected semantic audit that covers a requirement (SRQ-REQ-008, SRQ-REQ-095).
 *
 * When `current` snapshot context is supplied, the newest current automated `audit-report`
 * takes precedence over any `session-audit` stand-in covering unchanged artefacts so a
 * stand-in never masks an independent automated verdict. Otherwise (or when no current
 * `audit-report` exists), the newest semantic audit across both kinds wins, breaking exact
 * timestamp ties in favor of `audit-report`.
 */
export function newestAudit(
  audits: readonly RecordsSemanticAuditRecord[],
  requirementId: string,
  current?: CurrentSnapshotContext,
): RecordsSemanticAuditRecord | undefined {
  return selectSemanticAudit(
    audits,
    (audit) => covers(audit, requirementId),
    current
      ? (audit) =>
          !auditIsOutdated(
            audit,
            current.node,
            current.byId,
            current.systemVersions,
            current.testContext,
            current.externalWorkflowHashes,
          )
      : undefined,
  )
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
  testContext?: {
    readonly testReports?: readonly RecordsTestReportRecord[]
    readonly systemVersionIds?: ReadonlySet<string>
  },
  externalWorkflowHashes?: ReadonlyMap<string, string>,
): boolean {
  const linkIds = node.links !== undefined ? new Set(node.links) : undefined
  const matchedLinks = new Set<string>()
  let auditHasFiles = false
  let auditHasWorkflows = false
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
    if (named.kind === "vision" || named.kind === "prq") {
      const currentChainNode = byId.get(named.id)
      if (currentChainNode && currentChainNode.hash !== named.hash) return true
      continue
    }
    if (named.kind === "workflow") {
      auditHasWorkflows = true
      if (linkIds?.has(named.id)) matchedLinks.add(named.id)
      const currentWorkflowHash = byId.get(named.id)?.hash ?? externalWorkflowHashes?.get(named.id)
      if (currentWorkflowHash !== undefined && currentWorkflowHash !== named.hash) return true
      continue
    }
    if (NON_FILE_NODE_KINDS.has(named.kind)) continue
    auditHasFiles = true
    const linked = linkIds ? resolveLinkedNode(named.id, linkIds, byId) : byId.get(named.id)
    if (!linked) continue
    matchedLinks.add(linked.id)
    if (linked.hash !== named.hash) return true
  }

  if (linkIds && (auditHasFiles || auditHasWorkflows)) {
    for (const link of linkIds) {
      const target = byId.get(link)
      if (!target || NON_FILE_NODE_KINDS.has(target.kind)) continue
      if (target.kind === "workflow" && !auditHasWorkflows) continue
      if (target.kind !== "workflow" && !auditHasFiles) continue
      if (!matchedLinks.has(link)) return true
    }
  }
  if (
    testContext?.testReports &&
    testResultChangedSinceAudit({
      report: audit,
      srqId: node.id,
      testReports: testContext.testReports,
      systemVersionIds: testContext.systemVersionIds,
      hasLinkedTests: (node.links ?? []).some((id) => byId.get(id)?.kind === "test"),
    })
  ) {
    return true
  }
  return false
}
