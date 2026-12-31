/**
 * Project file-to-requirement and file-to-workflow index for Reqcoon chain propagation (`SRQ-RIZ-009`).
 */
import { isAbsolute, resolve } from "node:path"
import {
  ancestorDirs,
  isAbsolutePath,
  normalizePath,
  relativeTo,
  resolvePrimaryCheckoutPath,
  type ChainEpic,
  type ChainPrq,
  type ChainSrq,
  type ChainSystem,
  type ChainUc,
} from "./chain-report.js"
import {
  buildWorkspaceWorkflowHintContext,
  collectWorkflowsForFile,
  indexSystemWorkflows,
  type ChainWorkflowRef,
  type SystemWorkflowIndex,
  type WorkspaceWorkflowHintContext,
} from "./workflow-hints.js"

/**
 * The kind of link that reaches a file.
 *
 * `impl`, `requirement` and `ancestor` carry the requirement itself; `test` and `doc` are
 * evidence files that move with the chain rather than starting it.
 */
export type ChainClaimKind = "impl" | "requirement" | "ancestor" | "test" | "doc"

/** The claim kinds that carry the requirement itself. */
export const CARRIES_THE_REQUIREMENT = new Set<ChainClaimKind>(["impl", "requirement", "ancestor"])

/** One requirement that claims a file, and the kinds of link that reach it. */
export interface ChainClaim {
  readonly srq: ChainSrq
  readonly kinds: Set<ChainClaimKind>
}

export interface SystemIndex {
  readonly system: ChainSystem
  readonly id: string
  readonly name: string
  readonly mode: "internal" | "external"
  readonly rootDir?: string
  readonly byFile: Map<string, ChainClaim[]>
  readonly knownFiles: Set<string>
  readonly knownDirs: Set<string>
  readonly orphanFiles: Set<string>
  readonly ucs: Map<string, ChainUc>
  readonly ucsByFile: Map<string, ChainUc[]>
  readonly epics: Map<string, ChainEpic>
  readonly prqs: Map<string, ChainPrq>
  readonly workflowIndex: SystemWorkflowIndex
}

export interface ResolvedFile {
  readonly known?: string
  readonly candidates: readonly string[]
}

function normalizeAbsoluteToPrimary(path: string | undefined): string | undefined {
  if (!path) return undefined
  const norm = normalizePath(path)
  if (!norm) return undefined
  if (isAbsolute(norm)) return normalizePath(resolvePrimaryCheckoutPath(norm))
  return norm
}

function addUcToFileMap(index: SystemIndex, uc: ChainUc): void {
  if (!uc.file) return
  const rel = normalizePath(uc.file)
  if (!rel) return
  const list = index.ucsByFile.get(rel) ?? []
  if (!list.some((existing) => existing.id === uc.id)) list.push(uc)
  index.ucsByFile.set(rel, list)
}

function addKnownFile(index: SystemIndex, path: string | undefined): void {
  if (!path) return
  const rel = normalizePath(path)
  if (!rel) return
  index.knownFiles.add(rel)
  for (const dir of ancestorDirs(rel)) index.knownDirs.add(dir)
}

function addClaim(
  index: SystemIndex,
  path: string | undefined,
  srq: ChainSrq,
  kind: ChainClaimKind,
): void {
  if (!path) return
  const rel = normalizePath(path)
  if (!rel) return
  addKnownFile(index, rel)
  const claims = index.byFile.get(rel) ?? []
  const claim = claims.find((c) => c.srq.id === srq.id)
  if (claim) claim.kinds.add(kind)
  else claims.push({ srq, kinds: new Set([kind]) })
  index.byFile.set(rel, claims)
}

export function indexSystem(
  system: ChainSystem,
  workspaceWorkflows?: WorkspaceWorkflowHintContext,
): SystemIndex {
  const emptyWorkflows: SystemWorkflowIndex = {
    workflows: new Map(),
    workflowsBySrq: new Map(),
    workflowsByUc: new Map(),
    workflowsByProofFile: new Map(),
    workflowDocFiles: new Set(),
  }
  const index: SystemIndex = {
    system,
    id: system.id,
    name: system.name ?? system.id,
    mode: system.mode === "external" ? "external" : "internal",
    rootDir: normalizeAbsoluteToPrimary(system.rootDir),
    byFile: new Map(),
    knownFiles: new Set(),
    knownDirs: new Set(),
    orphanFiles: new Set(),
    ucs: new Map(),
    ucsByFile: new Map(),
    epics: new Map(),
    prqs: new Map(),
    workflowIndex: emptyWorkflows,
  }

  for (const prq of system.prqs ?? []) {
    index.prqs.set(prq.id, prq)
    addKnownFile(index, prq.file)
    for (const epic of prq.epics ?? []) {
      index.epics.set(epic.id, epic)
      addKnownFile(index, epic.file)
      for (const uc of epic.ucs ?? []) {
        index.ucs.set(uc.id, uc)
        addKnownFile(index, uc.file)
        addUcToFileMap(index, uc)
      }
    }
    for (const uc of prq.directUcs ?? []) {
      index.ucs.set(uc.id, uc)
      addKnownFile(index, uc.file)
      addUcToFileMap(index, uc)
    }
  }
  for (const uc of system.unattachedUcs ?? []) {
    index.ucs.set(uc.id, uc)
    addKnownFile(index, uc.file)
    addUcToFileMap(index, uc)
  }

  for (const srq of system.srqs ?? []) {
    addClaim(index, srq.file, srq, "requirement")
    for (const entry of srq.impl ?? []) addClaim(index, entry.path, srq, "impl")
    for (const entry of srq.tests ?? []) addClaim(index, entry.path, srq, "test")
    for (const entry of srq.docs ?? []) addClaim(index, entry.path, srq, "doc")

    for (const ucId of srq.serves ?? []) {
      const uc = index.ucs.get(ucId)
      if (!uc) continue
      addClaim(index, uc.file, srq, "ancestor")
      for (const epicId of uc.epics ?? []) {
        const epic = index.epics.get(epicId)
        if (!epic) continue
        addClaim(index, epic.file, srq, "ancestor")
        for (const prq of system.prqs ?? []) {
          if ((prq.epics ?? []).some((e) => e.id === epic.id)) {
            addClaim(index, prq.file, srq, "ancestor")
          }
        }
      }
      for (const prqId of uc.prqs ?? []) {
        const prq = index.prqs.get(prqId)
        if (prq) addClaim(index, prq.file, srq, "ancestor")
      }
    }
  }

  const wfIndex = indexSystemWorkflows(
    system,
    index.ucs,
    (path) => addKnownFile(index, path),
    workspaceWorkflows,
  )

  for (const row of system.reverseImpl ?? []) {
    const rel = normalizePath(row.path)
    if (!rel) continue
    addKnownFile(index, rel)
    if (row.orphan) index.orphanFiles.add(rel)
  }

  return { ...index, workflowIndex: wfIndex }
}

/** Index every system in a workspace report together so cross-project workflow hints resolve. */
export function indexWorkspaceSystems(systems: readonly ChainSystem[]): SystemIndex[] {
  const workspaceWorkflows = buildWorkspaceWorkflowHintContext(systems)
  return systems.map((system) => indexSystem(system, workspaceWorkflows))
}

/** Collect every WF-* workflow affected by a tracked file via traced SRQ/UC or proof test file. */
export function workflowsForFile(
  index: SystemIndex,
  rel: string,
  claims: readonly ChainClaim[],
): ChainWorkflowRef[] {
  const carryingSrqs = claims
    .filter((claim) => [...claim.kinds].some((kind) => CARRIES_THE_REQUIREMENT.has(kind)))
    .map((claim) => claim.srq)
  return collectWorkflowsForFile(index.workflowIndex, rel, carryingSrqs, index.ucsByFile.get(rel) ?? [])
}

function workspacePrefixOf(
  index: SystemIndex,
  workspaceRoot: string | undefined,
): string | undefined {
  const primaryWorkspace = normalizeAbsoluteToPrimary(workspaceRoot)
  if (!primaryWorkspace || !index.rootDir) return undefined
  return relativeTo(primaryWorkspace, index.rootDir)
}

function candidateRelatives(
  file: string,
  index: SystemIndex,
  workspaceRoot: string | undefined,
): string[] {
  const candidates: string[] = []
  const primaryWorkspace = normalizeAbsoluteToPrimary(workspaceRoot)
  if (isAbsolutePath(file)) {
    const primaryFile = normalizeAbsoluteToPrimary(file) ?? file
    if (index.rootDir) {
      const rel = relativeTo(index.rootDir, primaryFile)
      if (rel) candidates.push(rel)
    }
    const prefix = workspacePrefixOf(index, primaryWorkspace)
    if (primaryWorkspace && index.rootDir) {
      const fromWorkspace = relativeTo(primaryWorkspace, primaryFile)
      if (fromWorkspace && prefix) candidates.push(normalizePath(`${prefix}/${fromWorkspace}`))
    }
  } else {
    candidates.push(file)
    const prefix = workspacePrefixOf(index, primaryWorkspace)
    if (prefix) {
      if (file.startsWith(`${prefix}/`)) candidates.push(file.slice(prefix.length + 1))
      candidates.push(normalizePath(`${prefix}/${file}`))
    }
  }
  return [...new Set(candidates.filter((c) => c.length > 0))]
}

export function resolveInSystem(
  file: string,
  index: SystemIndex,
  workspaceRoot: string | undefined,
): ResolvedFile | undefined {
  const candidates = candidateRelatives(file, index, workspaceRoot)
  if (candidates.length === 0) return undefined

  for (const candidate of candidates) {
    if (index.knownFiles.has(candidate)) return { known: candidate, candidates }
  }

  if (!index.rootDir) return undefined
  const primaryWorkspace = normalizeAbsoluteToPrimary(workspaceRoot)
  const primaryFile = isAbsolutePath(file) ? (normalizeAbsoluteToPrimary(file) ?? file) : file
  if (isAbsolutePath(file) && !relativeTo(index.rootDir, primaryFile)) {
    const fromWorkspace = primaryWorkspace ? relativeTo(primaryWorkspace, primaryFile) : undefined
    const prefix = primaryWorkspace ? relativeTo(primaryWorkspace, index.rootDir) : undefined
    if (!fromWorkspace || !prefix) return undefined
    return { candidates }
  }
  return { candidates }
}

/** Resolve a relative touched path against an absolute `cwd`/`callDir` when inside any indexed root. */
export function resolveTouchedPathForIndexes(
  file: string,
  baseDir: string | undefined,
  indexes: readonly SystemIndex[],
  workspaceRoot: string | undefined,
): string {
  const trimmed = file.trim()
  if (trimmed.length === 0 || isAbsolutePath(trimmed) || !baseDir || !isAbsolute(baseDir)) {
    return trimmed
  }
  const primaryCandidate = normalizeAbsoluteToPrimary(resolve(baseDir, trimmed))
  if (!primaryCandidate) return trimmed
  const primaryWorkspace = normalizeAbsoluteToPrimary(workspaceRoot)
  if (primaryWorkspace && relativeTo(primaryWorkspace, primaryCandidate)) return primaryCandidate
  for (const index of indexes) {
    if (index.rootDir && relativeTo(index.rootDir, primaryCandidate)) return primaryCandidate
  }
  return trimmed
}

/** Canonical deduplication key shared by project-relative, workspace-relative, absolute, and worktree paths. */
export function canonicalFileKey(
  file: string,
  indexes: readonly SystemIndex[],
  workspaceRoot: string | undefined,
): string {
  const norm = normalizePath(file)
  if (!norm) return ""
  const primaryWorkspace = normalizeAbsoluteToPrimary(workspaceRoot)

  if (isAbsolutePath(norm)) {
    const primaryFile = normalizeAbsoluteToPrimary(norm) ?? norm
    let bestMatch: { readonly id: string; readonly rel: string; readonly rootLength: number } | undefined
    for (const index of indexes) {
      const rel = index.rootDir ? relativeTo(index.rootDir, primaryFile) : undefined
      if (rel && (!bestMatch || index.rootDir!.length > bestMatch.rootLength)) {
        bestMatch = { id: index.id, rel, rootLength: index.rootDir!.length }
      }
    }
    if (bestMatch) return `${bestMatch.id}|${bestMatch.rel}`
    if (primaryWorkspace) {
      const rel = relativeTo(primaryWorkspace, primaryFile)
      if (rel) return `workspace|${rel}`
    }
    return `path|${primaryFile}`
  }

  let bestPrefixMatch: { readonly id: string; readonly rel: string; readonly prefixLength: number } | undefined
  for (const index of indexes) {
    const prefix = workspacePrefixOf(index, primaryWorkspace)
    if (
      prefix &&
      norm.startsWith(`${prefix}/`) &&
      (!bestPrefixMatch || prefix.length > bestPrefixMatch.prefixLength)
    ) {
      bestPrefixMatch = {
        id: index.id,
        rel: norm.slice(prefix.length + 1),
        prefixLength: prefix.length,
      }
    }
  }
  if (bestPrefixMatch) return `${bestPrefixMatch.id}|${bestPrefixMatch.rel}`
  for (const index of indexes) {
    if (index.knownFiles.has(norm)) return `${index.id}|${norm}`
  }
  for (const index of indexes) {
    if (isInTrackedSurface(index, norm)) return `${index.id}|${norm}`
  }
  return primaryWorkspace ? `workspace|${norm}` : `path|${norm}`
}

/** Whether the file sits in a directory the report knows — the tracked surface of the project. */
export function isInTrackedSurface(index: SystemIndex, rel: string): boolean {
  const dir = rel.split("/").slice(0, -1).join("/")
  for (const known of index.knownDirs) {
    if (dir === known) return true
    if (dir.startsWith(`${known}/`)) return true
  }
  return false
}

/**
 * Whether `rel` (relative to `index.rootDir`) falls inside a more specific nested registered
 * project's `rootDir`, so the enclosing project must not emit unlinked/orphan warnings for it.
 */
export function isOwnedByNestedSystem(
  index: SystemIndex,
  rel: string,
  indexes: readonly SystemIndex[],
): boolean {
  if (!index.rootDir) return false
  for (const other of indexes) {
    if (other.id === index.id || !other.rootDir) continue
    const nestedPrefix = relativeTo(index.rootDir, other.rootDir)
    if (!nestedPrefix) continue
    if (relativeTo(nestedPrefix, rel) !== undefined) return true
  }
  return false
}

/** Manifest path relative to the workspace root when possible. */
export function manifestOf(index: SystemIndex, workspaceRoot: string | undefined): string {
  const manifest = index.system.manifestPath
  if (!manifest) return `.reqcoon/projects/${index.id}.toml`
  const relative = workspaceRoot ? relativeTo(workspaceRoot, manifest) : undefined
  return relative ?? manifest
}
