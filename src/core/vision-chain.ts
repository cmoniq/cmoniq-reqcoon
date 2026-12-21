import type { ChainNodeRef, RequirementChainInfo } from "./query-types.js"
import type {
  EvaluatedPrqNode,
  EvaluatedSrqNode,
  EvaluatedVisionNode,
  SystemAlignmentReport,
  WorkspaceAlignmentReport,
} from "./types.js"

/**
 * The vision tier of the chain: the vision statements above the product requirements.
 *
 * It lives in a module of its own, because the vision tier is a concern of its own — the
 * chain of the other tiers reads it, and it says nothing about them.
 */

/**
 * The vision statements above a set of product requirements.
 *
 * A product requirement names the vision statement it belongs to; a vision statement that
 * no product requirement of the set names stays out of the chain.
 */
export function visionRefs(sys: SystemAlignmentReport, prqs: readonly EvaluatedPrqNode[]): ChainNodeRef[] {
  const ids = new Set(prqs.flatMap((p) => p.visions))
  return sys.visions
    .filter((v) => ids.has(v.id))
    .map((v) => ({ id: v.id, title: v.title, file: v.file, state: v.draftState }))
}

/**
 * The chain of a vision statement: the product requirements that name it, and below
 * them the use cases and the requirements.
 */
export function buildChainForVision(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  vision: EvaluatedVisionNode,
): RequirementChainInfo {
  const prqs = vision.prqs
  const epics = uniqueNodes(prqs.flatMap((p) => p.epics))
  const ucs = uniqueNodes(prqs.flatMap((p) => [...p.directUcs, ...p.epics.flatMap((e) => e.ucs)]))
  const srqMap = new Map<string, EvaluatedSrqNode>()
  for (const uc of ucs) {
    for (const s of uc.srqs) srqMap.set(s.id, s)
  }
  const srqIds = new Set(srqMap.keys())
  const edges = report.edges.filter(
    (e) => (e.from === sys.id || e.to === sys.id) && (!e.srq || srqIds.has(e.srq)),
  )

  return {
    visions: [{ id: vision.id, title: vision.title, file: vision.file, state: vision.draftState }],
    prqs: prqs.map((p) => ({ id: p.id, title: p.title, file: p.file, state: p.rollup.state })),
    epics: epics.map((e) => ({ id: e.id, title: e.title, file: e.file, state: e.rollup.state })),
    ucs: ucs.map((u) => ({ id: u.id, title: u.title, file: u.file, state: u.rollup.state })),
    srqs: [...srqMap.values()].map((s) => ({
      id: s.id,
      requirement: s.requirement,
      alignmentState: s.alignmentState,
      testStatus: s.testStatus,
    })),
    edges,
  }
}

/** The nodes of a kind, each of them once — the same node belongs to two paths. */
function uniqueNodes<T extends { id: string }>(nodes: readonly T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const node of nodes) {
    if (seen.has(node.id)) continue
    seen.add(node.id)
    out.push(node)
  }
  return out
}
