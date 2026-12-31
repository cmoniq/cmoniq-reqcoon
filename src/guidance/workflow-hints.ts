/**
 * WF-* workflow indexing, compact hint formatting, and canonical edge matching for Reqcoon
 * chain propagation (`SRQ-RIZ-009`, `SRQ-REQ-097`).
 */
import { PUBLIC_PART_IDS } from "@cmoniq/cmoniq-map"
import {
  normalizePath,
  parseReport,
  type ChainReport,
  type ChainSrq,
  type ChainSystem,
  type ChainUc,
  type ChainWorkflow,
  type ChainWorkflowConnection,
} from "./chain-report.js"

/** Above this count, workflow hints switch to a single-line compact summary. */
export const MAX_DETAILED_WORKFLOWS = 10

const PUBLIC_PART_ID_SET: ReadonlySet<string> = new Set<string>(PUBLIC_PART_IDS)
const PRO_PACKAGE_SUFFIX = "-pro"

/** Normalized workflow reference surfaced in file hints. */
export interface ChainWorkflowRef {
  readonly systemId: string
  readonly system: string
  readonly id: string
  readonly kind: string
  readonly title?: string
  readonly file?: string
  readonly tracesTo: readonly string[]
  readonly proofs: readonly string[]
  readonly connections: readonly ChainWorkflowConnection[]
  readonly mapView?: string
}

/** Cross-project index from canonical `cmoniq-map` edge keys to workflows traversing each edge. */
export interface WorkflowEdgeIndex {
  readonly byEdge: ReadonlyMap<string, readonly ChainWorkflowRef[]>
}

/** Per-project workflow lookup tables attached to a `SystemIndex`. */
export interface SystemWorkflowIndex {
  readonly workflows: Map<string, ChainWorkflowRef>
  readonly workflowsBySrq: Map<string, ChainWorkflowRef[]>
  readonly workflowsByUc: Map<string, ChainWorkflowRef[]>
  readonly workflowsByProofFile: Map<string, ChainWorkflowRef[]>
  readonly workflowDocFiles: Set<string>
}

function addWorkflowToMap(
  map: Map<string, ChainWorkflowRef[]>,
  key: string,
  workflow: ChainWorkflowRef,
): void {
  const list = map.get(key) ?? []
  if (!list.some((existing) => existing.id === workflow.id)) list.push(workflow)
  map.set(key, list)
}

/** Workspace-wide workflow lookup supporting cross-project `Traces to:` hints (SRQ-REQ-097). */
export interface WorkspaceWorkflowHintContext {
  readonly byId: ReadonlyMap<string, ChainWorkflowRef>
  readonly crossByTarget: ReadonlyMap<string, readonly ChainWorkflowRef[]>
}

/** Build a workspace-wide workflow index across all systems, respecting declared `dependencies[]`. */
export function buildWorkspaceWorkflowHintContext(
  systems: readonly ChainSystem[],
): WorkspaceWorkflowHintContext {
  const byId = new Map<string, ChainWorkflowRef>()
  const crossAccum = new Map<string, Map<string, ChainWorkflowRef>>()

  for (const sys of systems) {
    const sysName = sys.name ?? sys.id
    const depTargets = new Set((sys.dependencies ?? []).map((dep) => dep.target))
    for (const wf of sys.workflows ?? []) {
      const ref = toWorkflowRef(sys.id, sysName, wf)
      if (!byId.has(ref.id)) byId.set(ref.id, ref)
      for (const depTarget of depTargets) {
        if (depTarget === sys.id) continue
        let bucket = crossAccum.get(depTarget)
        if (!bucket) {
          bucket = new Map<string, ChainWorkflowRef>()
          crossAccum.set(depTarget, bucket)
        }
        bucket.set(workflowSessionKey(ref), ref)
      }
    }
  }

  const crossByTarget = new Map<string, readonly ChainWorkflowRef[]>()
  for (const [targetId, bucket] of crossAccum) {
    crossByTarget.set(targetId, [...bucket.values()].sort(compareWorkflowRefs))
  }
  return { byId, crossByTarget }
}

/** Build per-project workflow indexes by traced SRQ, traced UC, and proof test files. */
export function indexSystemWorkflows(
  system: ChainSystem,
  ucs: ReadonlyMap<string, ChainUc>,
  onKnownFile: (path: string | undefined) => void,
  workspaceContext?: WorkspaceWorkflowHintContext,
): SystemWorkflowIndex {
  const index: SystemWorkflowIndex = {
    workflows: new Map(),
    workflowsBySrq: new Map(),
    workflowsByUc: new Map(),
    workflowsByProofFile: new Map(),
    workflowDocFiles: new Set(),
  }
  const sysName = system.name ?? system.id
  const localSrqIds = new Set((system.srqs ?? []).map((srq) => srq.id))

  for (const wf of system.workflows ?? []) {
    const ref = toWorkflowRef(system.id, sysName, wf)
    index.workflows.set(ref.id, ref)
    if (ref.file) {
      onKnownFile(ref.file)
      index.workflowDocFiles.add(ref.file)
    }
    for (const traceId of ref.tracesTo) {
      if (traceId.startsWith("SRQ-")) addWorkflowToMap(index.workflowsBySrq, traceId, ref)
      else if (traceId.startsWith("UC-")) addWorkflowToMap(index.workflowsByUc, traceId, ref)
    }
    for (const proofPath of ref.proofs) {
      onKnownFile(proofPath)
      addWorkflowToMap(index.workflowsByProofFile, proofPath, ref)
    }
  }

  for (const srq of system.srqs ?? []) {
    for (const wfId of srq.workflows ?? []) {
      const ref = index.workflows.get(wfId) ?? workspaceContext?.byId.get(wfId)
      if (ref) addWorkflowToMap(index.workflowsBySrq, srq.id, ref)
    }
  }
  for (const uc of ucs.values()) {
    for (const wfId of uc.workflows ?? []) {
      const ref = index.workflows.get(wfId) ?? workspaceContext?.byId.get(wfId)
      if (ref) addWorkflowToMap(index.workflowsByUc, uc.id, ref)
    }
  }

  for (const crossRef of workspaceContext?.crossByTarget.get(system.id) ?? []) {
    for (const traceId of crossRef.tracesTo) {
      if (traceId.startsWith("SRQ-") && localSrqIds.has(traceId)) {
        addWorkflowToMap(index.workflowsBySrq, traceId, crossRef)
      } else if (traceId.startsWith("UC-") && ucs.has(traceId)) {
        addWorkflowToMap(index.workflowsByUc, traceId, crossRef)
      }
    }
  }

  return index
}

/** Collect every WF-* workflow affected by a tracked file via traced SRQ/UC or proof test file. */
export function collectWorkflowsForFile(
  workflowIndex: SystemWorkflowIndex,
  rel: string,
  carryingSrqs: readonly ChainSrq[],
  fileUcs: readonly ChainUc[],
): ChainWorkflowRef[] {
  if (
    workflowIndex.workflows.size === 0 &&
    workflowIndex.workflowsBySrq.size === 0 &&
    workflowIndex.workflowsByUc.size === 0 &&
    workflowIndex.workflowsByProofFile.size === 0
  ) {
    return []
  }
  const found = new Map<string, ChainWorkflowRef>()
  const collect = (list: readonly ChainWorkflowRef[] | undefined): void => {
    if (!list) return
    for (const wf of list) found.set(wf.id, wf)
  }

  for (const srq of carryingSrqs) {
    collect(workflowIndex.workflowsBySrq.get(srq.id))
    for (const ucId of srq.serves ?? []) {
      collect(workflowIndex.workflowsByUc.get(ucId))
    }
  }
  for (const uc of fileUcs) {
    collect(workflowIndex.workflowsByUc.get(uc.id))
  }
  collect(workflowIndex.workflowsByProofFile.get(rel))

  return [...found.values()].sort(compareWorkflowRefs)
}

/** Canonical session deduplication key for one workflow. */
export function workflowSessionKey(workflow: Pick<ChainWorkflowRef, "systemId" | "id">): string {
  return `${workflow.systemId}|${workflow.id}`
}

/** Convert a raw `sys.workflows` entry into a normalized ref. */
export function toWorkflowRef(
  systemId: string,
  systemName: string,
  workflow: ChainWorkflow,
): ChainWorkflowRef {
  const proofs = [...new Set((workflow.proofs ?? []).map((p) => normalizePath(p.path)).filter(Boolean))]
  const connections = (workflow.connections ?? []).filter(
    (c) => Boolean(c.from) && Boolean(c.to) && Boolean(c.type),
  )
  return {
    systemId,
    system: systemName,
    id: workflow.id,
    kind: workflow.kind && workflow.kind.trim().length > 0 ? workflow.kind.trim() : "unknown",
    ...(workflow.title ? { title: workflow.title } : {}),
    ...(workflow.file ? { file: normalizePath(workflow.file) } : {}),
    tracesTo: [...new Set((workflow.tracesTo ?? []).filter(Boolean))],
    proofs,
    connections,
    ...(workflow.mapView ? { mapView: workflow.mapView } : {}),
  }
}

function normalizeMapPart(part: string): string {
  if (part.endsWith(PRO_PACKAGE_SUFFIX)) {
    const base = part.slice(0, -PRO_PACKAGE_SUFFIX.length)
    if (PUBLIC_PART_ID_SET.has(base)) return base
  }
  return part
}

/** Canonical comparison key for a logical `@cmoniq/cmoniq-map` edge (`from -> to (type)`). */
export function mapConnectionEdgeKey(edge: ChainWorkflowConnection): string {
  return `${normalizeMapPart(edge.from)}|${normalizeMapPart(edge.to)}|${edge.type}`
}

/** Format one logical map edge in canonical `from -> to (type)` syntax. */
export function formatWorkflowEdge(edge: ChainWorkflowConnection): string {
  return `${edge.from} -> ${edge.to} (${edge.type})`
}

function compareWorkflowRefs(a: ChainWorkflowRef, b: ChainWorkflowRef): number {
  const byId = a.id.localeCompare(b.id)
  return byId !== 0 ? byId : a.systemId.localeCompare(b.systemId)
}

/** Index all `sys.workflows` across a report by their declared `cmoniq-map` edges. */
export function buildWorkflowEdgeIndex(report: ChainReport | string): WorkflowEdgeIndex {
  const parsed = parseReport(report)
  const buckets = new Map<string, Map<string, ChainWorkflowRef>>()

  for (const sys of parsed.systems ?? []) {
    const sysName = sys.name ?? sys.id
    for (const wf of sys.workflows ?? []) {
      const ref = toWorkflowRef(sys.id, sysName, wf)
      if (ref.connections.length === 0) continue
      const key = workflowSessionKey(ref)
      for (const conn of ref.connections) {
        const edge = mapConnectionEdgeKey(conn)
        let bucket = buckets.get(edge)
        if (!bucket) {
          bucket = new Map<string, ChainWorkflowRef>()
          buckets.set(edge, bucket)
        }
        bucket.set(key, ref)
      }
    }
  }

  const byEdge = new Map<string, readonly ChainWorkflowRef[]>()
  for (const [edge, bucket] of buckets) {
    byEdge.set(edge, [...bucket.values()].sort(compareWorkflowRefs))
  }
  return { byEdge }
}

/** Find all unique workflows whose declared `Connections:` traverse any of `connections`. */
export function findWorkflowsForConnections(
  index: WorkflowEdgeIndex,
  connections: readonly ChainWorkflowConnection[],
): ChainWorkflowRef[] {
  if (index.byEdge.size === 0 || connections.length === 0) return []
  const found = new Map<string, ChainWorkflowRef>()
  for (const conn of connections) {
    const hits = index.byEdge.get(mapConnectionEdgeKey(conn))
    if (!hits) continue
    for (const wf of hits) {
      found.set(workflowSessionKey(wf), wf)
    }
  }
  return [...found.values()].sort(compareWorkflowRefs)
}

/** Format affected workflows either in full detail or as a single compact noise-bounded line. */
export function formatWorkflowHintLines(
  workflows: readonly ChainWorkflowRef[],
  options: { readonly summarized?: boolean; readonly touchedSystemIds?: ReadonlySet<string> } = {},
): { readonly lines: readonly string[]; readonly summarized: boolean } {
  if (workflows.length === 0) return { lines: [], summarized: false }

  const ownerTag = (wf: ChainWorkflowRef): string =>
    options.touchedSystemIds && options.touchedSystemIds.size > 0 && !options.touchedSystemIds.has(wf.systemId)
      ? ` (${wf.systemId})`
      : ""

  const summarize = options.summarized === true || workflows.length > MAX_DETAILED_WORKFLOWS
  if (summarize) {
    const shown = workflows.slice(0, MAX_DETAILED_WORKFLOWS)
    const listed = shown.map((wf) => `${wf.id} [${wf.kind}]${ownerTag(wf)}`).join(", ")
    const remaining = workflows.length - shown.length
    const line =
      remaining > 0
        ? `Affected workflows (${workflows.length}; showing first ${MAX_DETAILED_WORKFLOWS}): ${listed}, +${remaining} more`
        : `Affected workflows (${workflows.length}): ${listed}`
    return { lines: [line], summarized: true }
  }

  const lines: string[] = ["Affected workflows:"]
  for (const wf of workflows) {
    const titleSuffix = wf.title ? ` — ${wf.title}` : ""
    const crossTag = ownerTag(wf)
    lines.push(`- ${wf.id} [${wf.kind}]${crossTag}${titleSuffix}`)
    if (wf.proofs.length > 0) {
      lines.push(`  proof test(s)${crossTag}: ${wf.proofs.join(", ")}`)
    }
    if (wf.connections.length > 0) {
      lines.push(`  map edge(s): ${wf.connections.map(formatWorkflowEdge).join(", ")}`)
    }
  }
  return { lines, summarized: false }
}
