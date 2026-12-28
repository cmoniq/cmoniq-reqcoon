/**
 * The chain of a requirement: the product requirements, the epics and the use cases
 * above it.
 *
 * The chain is one thing — it is what `reqcoon show --chain` prints — and it lives in a
 * module of its own, so that the query of a workspace stays a query.
 */

import type { ChainNodeRef, RequirementChainInfo } from "./query-types.js"
import { visionRefs } from "./vision-chain.js"
import type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedSrqNode,
  EvaluatedUcNode,
  SystemAlignmentReport,
  WorkspaceAlignmentReport,
} from "./types.js"

export function collectSystemUcs(sys: SystemAlignmentReport): EvaluatedUcNode[] {
  const out: EvaluatedUcNode[] = []
  const seen = new Set<string>()
  const add = (uc: EvaluatedUcNode) => {
    if (seen.has(uc.id)) return
    seen.add(uc.id)
    out.push(uc)
  }
  for (const prq of sys.prqs) {
    for (const ep of prq.epics) {
      for (const uc of ep.ucs) add(uc)
    }
    for (const uc of prq.directUcs) add(uc)
  }
  for (const uc of sys.unattachedUcs) add(uc)
  return out
}

export function collectSystemEpics(sys: SystemAlignmentReport): EvaluatedEpicNode[] {
  const out: EvaluatedEpicNode[] = []
  const seen = new Set<string>()
  for (const prq of sys.prqs) {
    for (const ep of prq.epics) {
      if (seen.has(ep.id)) continue
      seen.add(ep.id)
      out.push(ep)
    }
  }
  return out
}

/**
 * The vision statements above a set of product requirements.
 *
 * A product requirement names the vision statement it belongs to; a vision statement that
 * no product requirement of the set names stays out of the chain.
 */

export function buildChainForSrq(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  srq: EvaluatedSrqNode,
): RequirementChainInfo {
  const ucs = collectSystemUcs(sys)
  const epics = collectSystemEpics(sys)
  const matchedUcs = ucs.filter((u) => srq.serves.includes(u.id))
  const epicIds = new Set(matchedUcs.flatMap((u) => u.epics))
  const prqIds = new Set(matchedUcs.flatMap((u) => u.prqs))
  const matchedEpics = epics.filter((e) => epicIds.has(e.id))
  const matchedPrqs = sys.prqs.filter(
    (p) => prqIds.has(p.id) || p.epics.some((e) => epicIds.has(e.id)) || p.directUcs.some((u) => srq.serves.includes(u.id)),
  )
  const siblingSrqIds = new Set<string>([srq.id])
  for (const uc of matchedUcs) {
    for (const s of uc.srqs) siblingSrqIds.add(s.id)
  }
  const chainSrqs = sys.srqs
    .filter((s) => siblingSrqIds.has(s.id))
    .map((s) => ({
      id: s.id,
      requirement: s.requirement,
      alignmentState: s.alignmentState,
      testStatus: s.testStatus,
    }))
  const edges = report.edges.filter(
    (e) => (e.from === sys.id || e.to === sys.id) && (!e.srq || siblingSrqIds.has(e.srq)),
  )

  return {
    visions: visionRefs(sys, matchedPrqs),
    prqs: matchedPrqs.map((p) => ({ id: p.id, title: p.title, file: p.file, state: p.rollup.state })),
    epics: matchedEpics.map((e) => ({ id: e.id, title: e.title, file: e.file, state: e.rollup.state })),
    ucs: matchedUcs.map((u) => ({ id: u.id, title: u.title, file: u.file, state: u.rollup.state })),
    srqs: chainSrqs,
    edges,
  }
}

export function buildChainForUc(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  uc: EvaluatedUcNode,
): RequirementChainInfo {
  const epics = collectSystemEpics(sys)
  const epicIds = new Set(uc.epics)
  const prqIds = new Set(uc.prqs)
  const matchedEpics = epics.filter((e) => epicIds.has(e.id))
  const matchedPrqs = sys.prqs.filter(
    (p) => prqIds.has(p.id) || p.epics.some((e) => epicIds.has(e.id)) || p.directUcs.some((u) => u.id === uc.id),
  )
  const srqIds = new Set(uc.srqs.map((s) => s.id))
  const edges = report.edges.filter((e) => (e.from === sys.id || e.to === sys.id) && (!e.srq || srqIds.has(e.srq)))

  return {
    visions: visionRefs(sys, matchedPrqs),
    prqs: matchedPrqs.map((p) => ({ id: p.id, title: p.title, file: p.file, state: p.rollup.state })),
    epics: matchedEpics.map((e) => ({ id: e.id, title: e.title, file: e.file, state: e.rollup.state })),
    ucs: [{ id: uc.id, title: uc.title, file: uc.file, state: uc.rollup.state }],
    srqs: uc.srqs.map((s) => ({
      id: s.id,
      requirement: s.requirement,
      alignmentState: s.alignmentState,
      testStatus: s.testStatus,
    })),
    edges,
  }
}

export function buildChainForEpic(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  epic: EvaluatedEpicNode,
): RequirementChainInfo {
  const prqIds = new Set(epic.prqs)
  const matchedPrqs = sys.prqs.filter(
    (p) => prqIds.has(p.id) || p.epics.some((e) => e.id === epic.id),
  )
  const srqMap = new Map<string, EvaluatedSrqNode>()
  for (const uc of epic.ucs) {
    for (const s of uc.srqs) srqMap.set(s.id, s)
  }
  const srqs = [...srqMap.values()]
  const srqIds = new Set(srqMap.keys())
  const edges = report.edges.filter(
    (e) => (e.from === sys.id || e.to === sys.id) && (!e.srq || srqIds.has(e.srq)),
  )

  return {
    visions: visionRefs(sys, matchedPrqs),
    prqs: matchedPrqs.map((p) => ({ id: p.id, title: p.title, file: p.file, state: p.rollup.state })),
    epics: [{ id: epic.id, title: epic.title, file: epic.file, state: epic.rollup.state }],
    ucs: epic.ucs.map((u) => ({ id: u.id, title: u.title, file: u.file, state: u.rollup.state })),
    srqs: srqs.map((s) => ({
      id: s.id,
      requirement: s.requirement,
      alignmentState: s.alignmentState,
      testStatus: s.testStatus,
    })),
    edges,
  }
}

export function buildChainForPrq(
  report: WorkspaceAlignmentReport,
  sys: SystemAlignmentReport,
  prq: EvaluatedPrqNode,
): RequirementChainInfo {
  const ucs: EvaluatedUcNode[] = [...prq.directUcs, ...prq.epics.flatMap((e) => e.ucs)]
  const srqMap = new Map<string, EvaluatedSrqNode>()
  for (const uc of ucs) {
    for (const s of uc.srqs) srqMap.set(s.id, s)
  }
  const srqs = [...srqMap.values()]
  const srqIds = new Set(srqMap.keys())
  const edges = report.edges.filter((e) => (e.from === sys.id || e.to === sys.id) && (!e.srq || srqIds.has(e.srq)))

  return {
    visions: visionRefs(sys, [prq]),
    prqs: [{ id: prq.id, title: prq.title, file: prq.file, state: prq.rollup.state }],
    epics: prq.epics.map((e) => ({ id: e.id, title: e.title, file: e.file, state: e.rollup.state })),
    ucs: ucs.map((u) => ({ id: u.id, title: u.title, file: u.file, state: u.rollup.state })),
    srqs: srqs.map((s) => ({
      id: s.id,
      requirement: s.requirement,
      alignmentState: s.alignmentState,
      testStatus: s.testStatus,
    })),
    edges,
  }
}
