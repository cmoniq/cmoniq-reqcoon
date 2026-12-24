import type { RecordsSnapshotNode, RecordsSystemVersionRecord } from "../records/model.js"
import { normalizeWording, wordingOfSnapshotText } from "./requirement-text.js"

/**
 * Shared requirement-node freshness rule for semantic audits (SRQ-REQ-006).
 *
 * Both the Cockpit (`src/core/records-state.ts`) and the read-only MCP bridge
 * (`src/bridge/records-audit-matching.ts`) judge whether an audit's requirement node still
 * matches the current requirement through this single module.
 */

/** Inputs for judging whether the requirement node of an audit report matches today. */
export interface RequirementFreshnessInput {
  /** The requirement hash recorded inside the audit report node. */
  readonly auditedHash: string
  /** The current definition hash of the requirement (`hashSrqDefinition` or snapshot hash). */
  readonly currentHash: string
  /** The current requirement wording (Requirement cell alone, without verification). */
  readonly currentWording?: string
  /** The current `## Terms` hash (`hashSrqTerms`), when known. */
  readonly currentTermsHash?: string
  /** The snapshot requirement node from the audit's `systemVersionId`, when present. */
  readonly auditedSnapshotNode?: RecordsSnapshotNode
}

/** Lookup source for stored system versions, either as an array or pre-indexed map. */
export type SystemVersionLookup =
  | readonly RecordsSystemVersionRecord[]
  | ReadonlyMap<string, RecordsSystemVersionRecord>

/**
 * Find the requirement snapshot node inside the system version named by an audit report.
 */
export function findSnapshotRequirementNode(
  systemVersions: SystemVersionLookup | undefined,
  systemVersionId: string,
  srqId: string,
): RecordsSnapshotNode | undefined {
  if (!systemVersions) return undefined
  const version =
    "get" in systemVersions && typeof systemVersions.get === "function"
      ? systemVersions.get(systemVersionId)
      : (systemVersions as readonly RecordsSystemVersionRecord[]).find(
          (candidate) => candidate.id === systemVersionId,
        )
  return version?.snapshot?.nodes.find(
    (node) => node.kind === "requirement" && node.id === srqId,
  )
}

/**
 * Whether the requirement node of an audit report counts as unchanged (SRQ-REQ-006).
 *
 * Counts as unchanged when either:
 * 1. the stored requirement hash equals the current hash, or
 * 2. the wording in the snapshot of the report's system version equals the current wording,
 *    AND the `## Terms` hashes are equal (skipping the Terms comparison when the old
 *    snapshot node carries no `termsHash`).
 *
 * When the system version or its requirement snapshot node is missing, only rule 1 applies.
 */
export function requirementNodeMatchesCurrent(input: RequirementFreshnessInput): boolean {
  if (input.auditedHash === input.currentHash) return true
  const snapshotText = input.auditedSnapshotNode?.text
  if (snapshotText === undefined || input.currentWording === undefined) return false
  if (
    normalizeWording(wordingOfSnapshotText(snapshotText)) !==
    normalizeWording(input.currentWording)
  ) {
    return false
  }
  const auditedTermsHash = input.auditedSnapshotNode?.termsHash
  if (auditedTermsHash !== undefined && input.currentTermsHash !== undefined) {
    return auditedTermsHash === input.currentTermsHash
  }
  return true
}
