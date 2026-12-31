import type { RecordsSystemVersionRecord } from "../records/model.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import { latestSystemVersion } from "../core/system-version.js"
import type { RecordsProjectState } from "./records-project.js"

/**
 * Cross-project workflow helpers for the read-only records bridge (SRQ-REQ-097).
 *
 * Keeps single-owner `system-version` snapshots untouched while resolving cross-project
 * workflow traces across allowed project snapshots and checking external workflow hashes
 * for bridge-side audit freshness.
 */

const SNAPSHOT_TRACES_LINE = /^Traces to:\s*(.+)$/m
const SNAPSHOT_REQ_ID_RE = /\b(?:VIS|PRQ|EPI|UC|SRQ)-[A-Z0-9]+-\d+\b/g

/** Cross-project workflow file reference surfaced on a traced requirement in bridge answers. */
export interface CrossWorkflowFileRef {
  readonly path: string
  readonly kind: "workflow"
  readonly hash: string
  readonly project: string
}

/** Index workflow nodes in allowed project snapshots by the requirement IDs named in `Traces to:`. */
export function collectCrossProjectWorkflowFiles(
  states: readonly RecordsProjectState[],
): ReadonlyMap<string, readonly CrossWorkflowFileRef[]> {
  const byReqId = new Map<string, CrossWorkflowFileRef[]>()
  for (const state of states) {
    for (const wf of state.workflows ?? []) {
      const match = wf.text.match(SNAPSHOT_TRACES_LINE)
      if (!match) continue
      const tracedIds = new Set(match[1]!.match(SNAPSHOT_REQ_ID_RE) ?? [])
      for (const reqId of tracedIds) {
        const list = byReqId.get(reqId) ?? []
        if (!list.some((item) => item.path === wf.id)) {
          list.push({ path: wf.id, kind: "workflow", hash: wf.hash, project: state.project })
          list.sort((a, b) => a.path.localeCompare(b.path))
        }
        byReqId.set(reqId, list)
      }
    }
  }
  return byReqId
}

/** Merge local requirement files (tagging local workflow entries with owning project) with cross-project workflows. */
export function mergeCrossProjectWorkflowFiles(
  projectId: string,
  requirement: {
    readonly files: readonly { readonly path: string; readonly kind: string; readonly hash: string }[]
  },
  crossWorkflows: readonly CrossWorkflowFileRef[] | undefined,
): readonly {
  readonly path: string
  readonly kind: string
  readonly hash: string
  readonly project?: string
}[] {
  const base = requirement.files.map((file) =>
    file.kind === "workflow" ? { ...file, project: projectId } : file,
  )
  if (!crossWorkflows || crossWorkflows.length === 0) return base
  const existingWfIds = new Set(base.filter((f) => f.kind === "workflow").map((f) => f.path))
  const extras = crossWorkflows.filter(
    (wf) => wf.project !== projectId && !existingWfIds.has(wf.path),
  )
  return extras.length > 0 ? [...base, ...extras] : base
}

/** Build filtered project states plus a per-requirement file resolver including cross-project workflows. */
export function resolveBridgeStatesWithWorkflows(
  allowedStates: readonly RecordsProjectState[],
  project?: string,
) {
  const crossByReqId = collectCrossProjectWorkflowFiles(allowedStates)
  const states = project ? allowedStates.filter((s) => s.project === project) : allowedStates
  return {
    states,
    filesFor: (
      projectId: string,
      requirement: {
        readonly id: string
        readonly files: readonly { readonly path: string; readonly kind: string; readonly hash: string }[]
      },
    ) => mergeCrossProjectWorkflowFiles(projectId, requirement, crossByReqId.get(requirement.id)),
  }
}

/** Collect workflow hashes from the latest stored system versions of sibling projects. */
export function latestExternalWorkflowHashes(
  records: WorkspaceRecords,
  excludeProject: string,
): ReadonlyMap<string, string> {
  const byProject = new Map<string, RecordsSystemVersionRecord[]>()
  for (const version of records.systemVersions) {
    if (version.system === excludeProject) continue
    const list = byProject.get(version.system) ?? []
    list.push(version)
    byProject.set(version.system, list)
  }
  const hashes = new Map<string, string>()
  for (const versions of byProject.values()) {
    const latest = latestSystemVersion(records, versions)
    for (const node of latest?.snapshot?.nodes ?? []) {
      if (node.kind === "workflow" && !hashes.has(node.id)) {
        hashes.set(node.id, node.hash)
      }
    }
  }
  return hashes
}
