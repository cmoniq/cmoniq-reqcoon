/**
 * Alignment findings and use-case structural checks (report-only).
 *
 * Extracted from `types.ts` and `report.ts` so finding definitions and structural
 * rules (such as the per-UC SRQ cap) stay modular and well within the file-size budget.
 */

import { existsSync } from "node:fs"
import type { EvaluatedSrqNode } from "./evaluated-nodes.js"
import type { ParsedArtefact, ParsedVision, SystemManifest } from "./types.js"

/** Hard upper bound on SRQs serving one UC before reqcoon emits an `oversized-uc` warning. */
export const UC_MAX_SRQS = 7

export interface AlignmentFinding {
  readonly severity: "incident" | "warning" | "info"
  readonly kind:
    | "broken-link"
    | "orphan-impl"
    | "undocumented-element"
    | "unaligned-change"
    | "stale"
    | "drifted"
    | "unknown-uc"
    | "unknown-vision"
    | "uncovered-uc"
    | "oversized-uc"
    | "orphan-srq"
    | "invalid-state"
    | "empty-verification"
    | "duplicate-id"
    | "test-failed"
    | "stale-test-result"
    | "missing-instruction"
    | "missing-project"
    | "untracked-incomplete-srq"
    | "shadowed-ontology-term"
    | "workflow-contract"
    | "unknown-workflow-trace"
    | "undeclared-workflow-dependency"
    | "unknown-workflow-connection"
    | "unknown-workflow-map-view"
    | "unconfirmed-mapped-dependency"
  readonly nodeId?: string
  readonly path?: string
  readonly message: string
}

/**
 * Check structural UC health: flag UCs served by 0 SRQs (`uncovered-uc`) and UCs
 * served by more than `UC_MAX_SRQS` (7) SRQs (`oversized-uc`) as warnings.
 */
export function checkUcFindings(
  ucMap: ReadonlyMap<string, ParsedArtefact>,
  srqsByUc: ReadonlyMap<string, readonly EvaluatedSrqNode[]>,
): AlignmentFinding[] {
  const findings: AlignmentFinding[] = []
  for (const ucId of [...ucMap.keys()].sort()) {
    const uc = ucMap.get(ucId)!
    const count = srqsByUc.get(ucId)?.length ?? 0
    if (count === 0) {
      findings.push({
        severity: "warning",
        kind: "uncovered-uc",
        nodeId: ucId,
        message: `${ucId}: no SRQ serves this use case`,
      })
    } else if (count > UC_MAX_SRQS) {
      findings.push({
        severity: "warning",
        kind: "oversized-uc",
        nodeId: ucId,
        path: uc.file,
        message: `${ucId}: served by ${count} SRQs (exceeds maximum of ${UC_MAX_SRQS} per use case)`,
      })
    }
  }
  return findings
}

/**
 * The broken links of the vision tier.
 *
 * A product requirement names a vision statement that is not there: the link points at
 * nothing, and the report says so. A product requirement that names no vision statement
 * is valid — it is a product requirement without a vision, not a broken one.
 */
export function checkVisionFindings(
  prqMap: ReadonlyMap<string, ParsedArtefact>,
  visionMap: ReadonlyMap<string, ParsedVision>,
): AlignmentFinding[] {
  const findings: AlignmentFinding[] = []
  for (const prqId of [...prqMap.keys()].sort()) {
    const prq = prqMap.get(prqId)!
    for (const visionId of prq.visions) {
      if (visionMap.has(visionId)) continue
      findings.push({
        severity: "warning",
        kind: "unknown-vision",
        nodeId: prqId,
        path: prq.file,
        message: `${prqId}: names unknown vision statement ${visionId}`,
      })
    }
  }
  return findings
}

/** Detects missing project root or missing requirements directories (SRQ-REQ-066). */
export function checkMissingProject(
  manifest: Pick<SystemManifest, "id" | "rootDir" | "paths">,
  findings: AlignmentFinding[],
): string | undefined {
  const reqDirs = [...manifest.paths.intent, ...manifest.paths.useCases, ...manifest.paths.requirements]
  if (!existsSync(manifest.rootDir)) {
    const reason = `project folder does not exist: ${manifest.rootDir}`
    findings.push({ severity: "incident", kind: "missing-project", nodeId: manifest.id, path: manifest.rootDir, message: `${manifest.id}: ${reason}` })
    return reason
  }
  if (reqDirs.length > 0 && !reqDirs.some((dir) => existsSync(dir))) {
    const reason = `requirements folder does not exist under ${manifest.rootDir}`
    findings.push({ severity: "incident", kind: "missing-project", nodeId: manifest.id, path: reqDirs[0], message: `${manifest.id}: ${reason}` })
    return reason
  }
  return undefined
}
