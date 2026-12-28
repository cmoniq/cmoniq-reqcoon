/**
 * The tree of a project: product requirements, epics, use cases and requirements.
 *
 * The tree is one thing — it is what the cockpit draws — and it is built from the
 * artefacts of the project and the judged requirements. It lives in a module of its own,
 * so that the report of a project stays a report.
 */

import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { FileHashEntry, ParsedArtefact, ParsedVision } from "./artefact-types.js"
import type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedSrqNode,
  EvaluatedUcNode,
  EvaluatedVisionNode,
} from "./evaluated-nodes.js"
import type { AlignmentFinding } from "./findings.js"
import { hashReferenceFiles } from "./hash.js"
import type { SystemManifest } from "./manifest-types.js"
import type { RattorneyWipRequest } from "./rattorney-types.js"
import { artefactRequirementReview } from "./review-states.js"
import { rollupFromSrqs } from "./rollup.js"

/** What the tree is built from. */
export interface ArtefactTreeInput {
  readonly manifest: SystemManifest
  readonly prqs: ReadonlyMap<string, ParsedArtefact>
  readonly epics: ReadonlyMap<string, ParsedArtefact>
  readonly ucs: ReadonlyMap<string, ParsedArtefact>
  /** The vision statements of the project. */
  readonly visions: ReadonlyMap<string, ParsedVision>
  /** The judged requirements of every use case. */
  readonly srqsByUc: ReadonlyMap<string, EvaluatedSrqNode[]>
  readonly records?: WorkspaceRecords
  readonly wipRequests: readonly RattorneyWipRequest[]
}

/** The tree of a project, and the use cases that belong to no product requirement. */
export interface ArtefactTree {
  readonly prqs: readonly EvaluatedPrqNode[]
  readonly unattachedUcs: readonly EvaluatedUcNode[]
  readonly visions: readonly EvaluatedVisionNode[]
  readonly referenceFindings: readonly AlignmentFinding[]
}

/** Resolve and validate inline normative reference files declared on a non-SRQ artefact. */
function resolveArtefactReferences(
  rootDir: string,
  nodeId: string,
  paths: readonly string[],
  findings: AlignmentFinding[],
): readonly FileHashEntry[] {
  if (paths.length === 0) return []
  const hashed = hashReferenceFiles(rootDir, paths)
  const escaped = new Set(hashed.escaped)
  for (const entry of hashed.entries) {
    if (!entry.exists) {
      const reason = escaped.has(entry.path)
        ? `normative reference escapes project root: ${entry.path}`
        : `normative reference missing or unreadable: ${entry.path}`
      findings.push({
        severity: "incident",
        kind: "broken-link",
        nodeId,
        path: entry.path,
        message: `${nodeId}: ${reason}`,
      })
    }
  }
  return hashed.entries
}

function dedupeSrqs(list: readonly EvaluatedSrqNode[]): EvaluatedSrqNode[] {
  const seen = new Set<string>()
  const out: EvaluatedSrqNode[] = []
  for (const s of list) {
    if (!seen.has(s.id)) {
      seen.add(s.id)
      out.push(s)
    }
  }
  return out
}

/**
 * Build the tree of a project.
 *
 * A use case that no product requirement names stays visible in the tree — it is reported
 * as unattached, not hidden.
 */
export function buildArtefactTree(input: ArtefactTreeInput): ArtefactTree {
  const { manifest, prqs, epics, ucs, visions, srqsByUc, records, wipRequests } = input
  const referenceFindings: AlignmentFinding[] = []

  const evaluatedUcs = new Map<string, EvaluatedUcNode>()
  for (const [ucId, uc] of [...ucs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const srqs = srqsByUc.get(ucId) ?? []
    const ucWip = wipRequests.filter((r) => r.ucs.includes(ucId))
    const references = resolveArtefactReferences(manifest.rootDir, ucId, uc.references, referenceFindings)
    evaluatedUcs.set(ucId, {
      id: ucId,
      title: uc.title,
      file: uc.file,
      draftState: uc.draftState,
      ...(uc.aiReason ? { aiReason: uc.aiReason } : {}),
      prqs: uc.serves,
      epics: uc.epics,
      realised: uc.realised,
      needs: uc.needs,
      srqs,
      references,
      rollup: rollupFromSrqs(srqs),
      requirementReview: artefactRequirementReview(records, ucId, manifest.rootDir, uc.file, manifest.id),
      ...(ucWip.length ? { activeRequests: ucWip } : {}),
      textHash: uc.textHash,
    })
  }

  const placedUcs = new Set<string>()
  const prqNodes: EvaluatedPrqNode[] = []
  /** The judged requirements under every product requirement - the rollup of a vision reads them. */
  const srqsByPrq = new Map<string, EvaluatedSrqNode[]>()

  for (const [prqId, prq] of [...prqs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const prqEpics: EvaluatedEpicNode[] = []
    const prqUcs = [...evaluatedUcs.values()].filter((u) => u.prqs.includes(prqId))
    const ucsInEpics = new Set<string>()

    for (const [epiId, epi] of [...epics.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const members = prqUcs.filter((u) => u.epics.includes(epiId))
      const belongsToPrq = epi.serves.includes(prqId) || members.length > 0
      if (!belongsToPrq) continue
      for (const m of members) {
        ucsInEpics.add(m.id)
        placedUcs.add(m.id)
      }
      const epiSrqs = dedupeSrqs(members.flatMap((m) => m.srqs))
      const epiReferences = resolveArtefactReferences(manifest.rootDir, epiId, epi.references, referenceFindings)
      prqEpics.push({
        id: epiId,
        title: epi.title,
        purpose: epi.purpose,
        file: epi.file,
        draftState: epi.draftState,
        ...(epi.aiReason ? { aiReason: epi.aiReason } : {}),
        ucs: members,
        references: epiReferences,
        rollup: rollupFromSrqs(epiSrqs),
        requirementReview: artefactRequirementReview(records, epiId, manifest.rootDir, epi.file, manifest.id),
      })
    }

    const directUcs = prqUcs.filter((u) => !ucsInEpics.has(u.id))
    for (const u of directUcs) placedUcs.add(u.id)
    const prqSrqs = dedupeSrqs(prqUcs.flatMap((u) => u.srqs))
    srqsByPrq.set(prqId, prqSrqs)
    const prqWip = wipRequests.filter((r) => r.prqs.includes(prqId))
    const prqReferences = resolveArtefactReferences(manifest.rootDir, prqId, prq.references, referenceFindings)

    prqNodes.push({
      id: prqId,
      title: prq.title,
      file: prq.file,
      draftState: prq.draftState,
      ...(prq.aiReason ? { aiReason: prq.aiReason } : {}),
      visions: prq.visions,
      epics: prqEpics,
      directUcs,
      references: prqReferences,
      rollup: rollupFromSrqs(prqSrqs),
      requirementReview: artefactRequirementReview(records, prqId, manifest.rootDir, prq.file, manifest.id),
      ...(prqWip.length ? { activeRequests: prqWip } : {}),
      contentHash: prq.contentHash,
      textHash: prq.textHash,
    })
  }

  const unattachedUcs = [...evaluatedUcs.values()].filter((u) => !placedUcs.has(u.id))

  // The vision tier: every vision statement of the project, with the product
  // requirements that name it. A vision statement that no product requirement names
  // stays visible with an empty list — it is the vision of the project itself.
  const visionNodes: EvaluatedVisionNode[] = [...visions.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([visionId, vision]) => {
      const visionPrqs = prqNodes.filter((p) => p.visions.includes(visionId))
      const visionSrqs = dedupeSrqs(visionPrqs.flatMap((p) => srqsByPrq.get(p.id) ?? []))
      const visionReferences = resolveArtefactReferences(manifest.rootDir, visionId, vision.references, referenceFindings)
      return {
        id: visionId,
        title: vision.title,
        file: vision.file,
        draftState: vision.draftState,
        verifiedDate: vision.verifiedDate,
        prqs: visionPrqs,
        references: visionReferences,
        // The health of a vision statement is the health of the requirements under it. A
        // vision statement that no product requirement names carries none: it is unlinked.
        rollup: rollupFromSrqs(visionSrqs, { orphanImpl: visionPrqs.length ? 0 : 1 }),
        contentHash: vision.contentHash,
      }
    })

  return { prqs: prqNodes, unattachedUcs, visions: visionNodes, referenceFindings }
}
