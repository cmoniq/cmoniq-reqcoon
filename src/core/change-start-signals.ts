/**
 * Change-start signal collection, path matching, artefact bundling, and text formatting (SRQ-REQ-022).
 *
 * Kept separate from `change-start.ts` so Git/rattorney signal collection and formatting
 * stay independent of the workspace graph traversal.
 */

import type { ConnectionData } from "@cmoniq/cmoniq-config"
import { spawnSync } from "node:child_process"
import { relative, resolve } from "node:path"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { OntologyValidity } from "./ontology.js"
import type { RequirementChainInfo, RequirementTestsInfo } from "./query-types.js"
import type { RattorneyOngoing } from "./rattorney-types.js"
import type {
  AgenticAuditSummary,
  EvaluatedSrqNode,
  EvaluatedWorkflowNode,
  FileHashEntry,
  WorkflowConnectionRef,
} from "./types.js"

/** A linked file path and whether it currently exists on disk. */
export interface LinkedFilePresence {
  readonly path: string
  readonly exists: boolean
}

/** Lightweight workflow reference included in change-start impact bundles (SRQ-REQ-097). */
export interface LinkedWorkflowRef {
  readonly id: string
  /** Owning project ID that declares this workflow in `paths.workflows`. */
  readonly project?: string
  readonly kind: string
  readonly title: string
  readonly file: string
  readonly workflowHash: string
  readonly valid: boolean
  readonly proofPaths: readonly string[]
  readonly connections: readonly WorkflowConnectionRef[]
}

/** Aggregated linked artefacts for an affected requirement or an entire change-start lookup. */
export interface LinkedArtefactsBundle {
  readonly impl: readonly LinkedFilePresence[]
  readonly tests: readonly LinkedFilePresence[]
  readonly docs: readonly LinkedFilePresence[]
  readonly references: readonly FileHashEntry[]
  readonly workflows: readonly LinkedWorkflowRef[]
}

/** One requirement affected by a starting change or linked-file modification (SRQ-REQ-022). */
export interface AffectedRequirementEntry {
  readonly project: string
  readonly kind: "VIS" | "PRQ" | "EPI" | "UC" | "SRQ"
  readonly id: string
  readonly summary: string
  readonly state: string
  readonly file: string
  readonly textHash?: string
  readonly agenticState?: AgenticAuditSummary
  /** Concrete signals that caused this requirement to be included (paths, active work, IDs, query). */
  readonly matchedBy: readonly string[]
  /** Full requirement chain (`VIS -> PRQ -> EPI -> UC -> SRQ` + cross-system edges). */
  readonly chain: RequirementChainInfo
  /** All linked implementation, test, documentation, and normative reference artefacts. */
  readonly artefacts: LinkedArtefactsBundle
  /** Linked test files, project/case commands, and last recorded test run. */
  readonly testsInfo?: RequirementTestsInfo
}

/** Input options for `lookupChangeStart`. */
export interface ChangeStartOptions {
  readonly project?: string
  readonly paths?: readonly string[]
  readonly ids?: readonly string[]
  readonly query?: string
  /** Optional Git base ref to diff the working tree against (in addition to `git status`). */
  readonly baseRef?: string
  /** Whether to inspect Git working-tree changes automatically (defaults to `true`). */
  readonly includeGit?: boolean
  /** Optional ongoing work from `rattorney` (active session paths and cited requirement IDs). */
  readonly rattorneyOngoing?: RattorneyOngoing
  /** Optional records from the records service (attaches agentic states and reviews). */
  readonly records?: WorkspaceRecords
  /** Optional machine connection data for `@cmoniq/cmoniq-map` workflow impact checks. */
  readonly connectionData?: ConnectionData
  readonly allowProjects?: ReadonlySet<string>
}

/** Full result of a change-start / linked-file impact lookup (SRQ-REQ-022). */
export interface ChangeStartResult {
  readonly generatedAt: string
  readonly readOnly: true
  readonly ontologyWarning?: string
  readonly ontology: OntologyValidity
  readonly project?: string
  readonly sources: {
    readonly explicitPaths: readonly string[]
    readonly gitPaths: readonly string[]
    readonly rattorneyPaths: readonly string[]
    readonly rattorneyIds: readonly string[]
    readonly explicitIds: readonly string[]
    readonly query?: string
  }
  readonly changedPaths: readonly string[]
  readonly affected: readonly AffectedRequirementEntry[]
  readonly linkedArtefacts: LinkedArtefactsBundle
}

/** Normalize a relative path separator and leading `./` prefix. */
export function normalizeChangePath(raw: string): string {
  return raw.replace(/\\/g, "/").replace(/^\.\//, "").trim()
}

function normalizeLower(raw: string): string {
  return normalizeChangePath(raw).toLowerCase()
}

/** Express a system-relative candidate path relative to the workspace root, when inside it. */
export function workspaceRelativePath(
  workspaceRoot: string,
  systemRootDir: string,
  candidate: string,
): string | undefined {
  const rel = relative(workspaceRoot, resolve(systemRootDir, candidate)).replace(/\\/g, "/")
  return rel.startsWith("..") ? undefined : rel
}

/** Return every needle in `needles` matching `candidate` or its workspace-relative form. */
export function matchesAnyPath(
  candidate: string,
  wsRelative: string | undefined,
  needles: readonly string[],
): string[] {
  const norm = normalizeLower(candidate)
  const wsNorm = wsRelative ? normalizeLower(wsRelative) : undefined
  const hits: string[] = []
  for (const rawNeedle of needles) {
    const needle = normalizeLower(rawNeedle)
    if (!needle) continue
    const direct =
      norm === needle ||
      norm.endsWith(`/${needle}`) ||
      needle.endsWith(`/${norm}`)
    const wsHit =
      wsNorm !== undefined &&
      (wsNorm === needle || wsNorm.endsWith(`/${needle}`) || needle.endsWith(`/${wsNorm}`))
    if (direct || wsHit) hits.push(rawNeedle)
  }
  return hits
}

function unquoteGitPath(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\")
  }
  return trimmed
}

/**
 * Automatically detect modified, staged, renamed, and untracked paths in Git for the
 * workspace (plus any diff against `baseRef` when provided).
 *
 * Returns an empty list when `workspaceRoot` is not inside a Git repository.
 */
export function detectGitChangedPaths(
  workspaceRoot: string,
  baseRef?: string,
): readonly string[] {
  const top = spawnSync("git", ["-C", workspaceRoot, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  })
  if (top.error || top.status !== 0) return []
  const repoRoot = (top.stdout ?? "").trim()
  if (!repoRoot) return []

  const found = new Set<string>()
  const addRepoPath = (repoRel: string): void => {
    const clean = unquoteGitPath(repoRel)
    if (!clean) return
    const abs = resolve(repoRoot, clean)
    const wsRel = relative(workspaceRoot, abs).replace(/\\/g, "/")
    found.add(wsRel.startsWith("..") ? normalizeChangePath(clean) : normalizeChangePath(wsRel))
  }

  const status = spawnSync("git", ["-C", repoRoot, "status", "--porcelain=v1", "-uall"], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  })
  if (!status.error && status.status === 0) {
    for (const rawLine of (status.stdout ?? "").split("\n")) {
      if (rawLine.length < 4) continue
      const body = rawLine.slice(3)
      if (body.includes(" -> ")) {
        const [fromPath, toPath] = body.split(" -> ")
        if (fromPath) addRepoPath(fromPath)
        if (toPath) addRepoPath(toPath)
      } else {
        addRepoPath(body)
      }
    }
  }

  if (baseRef) {
    const diff = spawnSync("git", ["-C", repoRoot, "diff", "--name-only", baseRef], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    })
    if (!diff.error && diff.status === 0) {
      for (const line of (diff.stdout ?? "").split("\n")) {
        if (line.trim()) addRepoPath(line.trim())
      }
    }
  }

  return [...found].sort()
}

/** Collect and deduplicate linked implementation, test, doc, reference, and workflow artefacts. */
export function collectArtefactsFromSrqs(
  srqs: readonly EvaluatedSrqNode[],
  extraRefs: readonly FileHashEntry[] = [],
  extraWorkflows: readonly EvaluatedWorkflowNode[] = [],
): LinkedArtefactsBundle {
  const impl = new Map<string, LinkedFilePresence>()
  const tests = new Map<string, LinkedFilePresence>()
  const docs = new Map<string, LinkedFilePresence>()
  const references = new Map<string, FileHashEntry>()
  const workflows = new Map<string, LinkedWorkflowRef>()

  for (const ref of extraRefs) references.set(ref.path, ref)
  for (const wf of extraWorkflows) {
    workflows.set(wf.id, {
      id: wf.id,
      ...(wf.project ? { project: wf.project } : {}),
      kind: wf.kind,
      title: wf.title,
      file: wf.file,
      workflowHash: wf.workflowHash,
      valid: wf.valid,
      proofPaths: wf.proofs.map((p) => p.path),
      connections: wf.connections,
    })
  }
  for (const srq of srqs) {
    for (const f of srq.impl) impl.set(f.path, { path: f.path, exists: f.exists })
    for (const f of srq.tests) tests.set(f.path, { path: f.path, exists: f.exists })
    for (const f of srq.docs) docs.set(f.path, { path: f.path, exists: f.exists })
    for (const f of srq.references) references.set(f.path, f)
  }

  return {
    impl: [...impl.values()].sort((a, b) => a.path.localeCompare(b.path)),
    tests: [...tests.values()].sort((a, b) => a.path.localeCompare(b.path)),
    docs: [...docs.values()].sort((a, b) => a.path.localeCompare(b.path)),
    references: [...references.values()].sort((a, b) => a.path.localeCompare(b.path)),
    workflows: [...workflows.values()].sort((a, b) => a.id.localeCompare(b.id)),
  }
}

/** Tokenize a free-text search query into lowercase whitespace-separated terms. */
export function tokenizeQuery(query: string | undefined): readonly string[] {
  if (!query) return []
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

/** Whether every token in `tokens` appears inside `haystack` (case-insensitive). */
export function matchesTokens(haystack: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return false
  const lower = haystack.toLowerCase()
  return tokens.every((token) => lower.includes(token))
}

/** Record a match reason under `id` in a map of reason sets. */
export function addMatchReason(map: Map<string, Set<string>>, id: string, reason: string): void {
  let set = map.get(id)
  if (!set) {
    set = new Set<string>()
    map.set(id, set)
  }
  set.add(reason)
}

/** Collect active paths and requirement IDs cited by in-flight `rattorney` work. */
export function collectRattorneySignals(
  ongoing: RattorneyOngoing | undefined,
  visibleProjectIds: ReadonlySet<string>,
): {
  readonly paths: readonly string[]
  readonly idsByProject: ReadonlyMap<string, ReadonlySet<string>>
  readonly allIds: readonly string[]
} {
  const paths = new Set<string>()
  const idsByProject = new Map<string, Set<string>>()
  const allIds = new Set<string>()
  if (!ongoing?.available) return { paths: [], idsByProject, allIds: [] }

  const recordId = (project: string, id: string): void => {
    if (!visibleProjectIds.has(project)) return
    let set = idsByProject.get(project)
    if (!set) {
      set = new Set<string>()
      idsByProject.set(project, set)
    }
    const upper = id.trim().toUpperCase()
    if (!upper) return
    set.add(upper)
    allIds.add(id.trim())
  }

  for (const rec of ongoing.records) {
    if (rec.requests.length === 0) continue
    for (const p of rec.paths) {
      const clean = normalizeChangePath(p)
      if (clean) paths.add(clean)
    }
    for (const req of rec.requests) {
      for (const refs of req.requirements) {
        for (const id of [...refs.prqs, ...refs.ucs, ...refs.srqs]) {
          recordId(refs.project, id)
        }
      }
    }
  }

  for (const task of ongoing.tasks ?? []) {
    for (const refs of task.requirements) {
      for (const id of [...refs.prqs, ...refs.ucs, ...refs.srqs]) {
        recordId(refs.project, id)
      }
    }
  }

  return {
    paths: [...paths].sort(),
    idsByProject,
    allIds: [...allIds].sort(),
  }
}

/** Human-readable plain-text rendering of `reqcoon impact`. */
export function formatChangeStartText(result: ChangeStartResult): string {
  const lines: string[] = []
  const scope = result.project ? `project=${result.project}` : "all projects"
  lines.push(
    `Reqcoon change-start impact (${scope}) — ${result.affected.length} affected requirement(s), ${result.changedPaths.length} changed path(s)`,
  )
  if (result.ontologyWarning) lines.push(result.ontologyWarning)
  if (result.changedPaths.length > 0) {
    lines.push(`Changed paths: ${result.changedPaths.join(", ")}`)
  }
  if (result.sources.rattorneyIds.length > 0) {
    lines.push(`Active rattorney requirements: ${result.sources.rattorneyIds.join(", ")}`)
  }
  if (result.affected.length === 0) {
    lines.push("  (no affected requirements)")
    return `${lines.join("\n")}\n`
  }

  for (const item of result.affected) {
    lines.push("")
    lines.push(`=== [${item.project}] ${item.kind} ${item.id} (${item.state}) ===`)
    lines.push(`Summary: ${item.summary}`)
    lines.push(`Matched by: ${item.matchedBy.join(", ")}`)
    lines.push(`File: ${item.file}`)
    const chainParts: string[] = []
    if (item.chain.visions.length) chainParts.push(`VIS=${item.chain.visions.map((v) => v.id).join(",")}`)
    if (item.chain.prqs.length) chainParts.push(`PRQ=${item.chain.prqs.map((p) => p.id).join(",")}`)
    if (item.chain.epics.length) chainParts.push(`EPI=${item.chain.epics.map((e) => e.id).join(",")}`)
    if (item.chain.ucs.length) chainParts.push(`UC=${item.chain.ucs.map((u) => u.id).join(",")}`)
    if (item.chain.srqs.length) chainParts.push(`SRQ=${item.chain.srqs.map((s) => s.id).join(",")}`)
    lines.push(`Chain: ${chainParts.join(" -> ") || "(none)"}`)
    if (item.artefacts.impl.length) {
      lines.push(`IMPL: ${item.artefacts.impl.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    }
    if (item.artefacts.tests.length) {
      lines.push(`TESTS: ${item.artefacts.tests.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    }
    if (item.artefacts.docs.length) {
      lines.push(`DOCS: ${item.artefacts.docs.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    }
    if (item.artefacts.references.length) {
      lines.push(`REFERENCES: ${item.artefacts.references.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    }
    if (item.artefacts.workflows.length) {
      const wfList = item.artefacts.workflows.map(
        (w) => `${w.project && w.project !== item.project ? `[${w.project}] ` : ""}${w.id} [${w.kind}] (${w.file})`,
      )
      lines.push(`WORKFLOWS: ${wfList.join(", ")}`)
    }
  }
  return `${lines.join("\n")}\n`
}
