/**
 * Lightweight requirement text-hash lookup (SRQ-REQ-088).
 *
 * Computes current text hashes directly from workspace manifests and requirement Markdown
 * files without running full workspace alignment, source-file hashing, git version lookups,
 * or remote review-service calls. Shares the exact manifest discovery, scope slicing,
 * Markdown parsing, and `hashRequirementText` rules used by `evaluateSystem`.
 */

import { resolve } from "node:path"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import { readArtefactDir, readSrqDir } from "./parser.js"
import { hashRequirementText } from "./requirement-text.js"
import { applyScopeSlice } from "./scope-slice.js"
import type { SystemManifest } from "./types.js"

/** A single requirement's current text hash and source file path. */
export interface RequirementTextHashItem {
  readonly id: string
  readonly project: string
  readonly kind: "PRQ" | "UC" | "SRQ"
  readonly textHash: string
  /** Absolute path to the Markdown file carrying this requirement. */
  readonly sourcePath: string
}

/** Result returned by `readRequirementTextHashes` and `reqcoon show --hashes-only --json`. */
export interface RequirementTextHashesResult {
  readonly readOnly: true
  readonly items: readonly RequirementTextHashItem[]
  readonly notFound: readonly string[]
}

/** Options for scoping a lightweight text-hash or manifest-narrowed lookup. */
export interface RequirementTextHashesOptions {
  readonly project?: string
  readonly allowProjects?: ReadonlySet<string> | readonly string[]
}

const PREFIXED_ID_RE = /^(VIS|PRQ|EPI|UC|SRQ)-([A-Z0-9]+)-\d+$/i

/**
 * Filter loaded workspace manifests by explicit project/allowlist constraints and, when
 * every requested ID carries a standard `<KIND>-<PREFIX>-<NNN>` prefix matching at least
 * one manifest, narrow to only those prefix-matched manifests.
 *
 * Falls back to all allowed manifests whenever any ID has no standard prefix or matches
 * no manifest prefix so narrowing can never cause false `notFound` answers.
 */
export function selectManifestsForIds(
  manifests: readonly SystemManifest[],
  ids: readonly string[],
  options: RequirementTextHashesOptions = {},
): readonly SystemManifest[] {
  const allowSet = options.allowProjects
    ? options.allowProjects instanceof Set
      ? options.allowProjects
      : new Set(options.allowProjects)
    : undefined
  const allowed = manifests.filter((m) => {
    if (options.project && m.id !== options.project) return false
    if (allowSet && !allowSet.has(m.id)) return false
    return true
  })
  if (allowed.length <= 1 || ids.length === 0) return allowed

  const byPrefix = new Map<string, SystemManifest[]>()
  for (const m of allowed) {
    const key = m.prefix.toUpperCase()
    const list = byPrefix.get(key) ?? []
    list.push(m)
    byPrefix.set(key, list)
  }

  const matched = new Set<SystemManifest>()
  for (const rawId of ids) {
    const trimmed = rawId.trim()
    if (!trimmed) continue
    const match = PREFIXED_ID_RE.exec(trimmed)
    if (!match) return allowed
    const owners = byPrefix.get(match[2]!.toUpperCase())
    if (!owners || owners.length === 0) return allowed
    for (const owner of owners) matched.add(owner)
  }
  return matched.size > 0 ? allowed.filter((m) => matched.has(m)) : allowed
}

function requestedKindsOf(ids: readonly string[]): { readonly prq: boolean; readonly uc: boolean; readonly srq: boolean } {
  let prq = false
  let uc = false
  let srq = false
  for (const rawId of ids) {
    const upper = rawId.trim().toUpperCase()
    if (upper.startsWith("PRQ-")) prq = true
    else if (upper.startsWith("UC-")) uc = true
    else if (upper.startsWith("SRQ-")) srq = true
    else return { prq: true, uc: true, srq: true }
  }
  return { prq, uc, srq }
}

/**
 * Resolve current text hashes for a list of requirement IDs directly from workspace
 * manifests and Markdown sources without running full alignment evaluation or remote calls.
 */
export function readRequirementTextHashes(
  workspaceRoot: string,
  ids: readonly string[],
  options: RequirementTextHashesOptions = {},
): RequirementTextHashesResult {
  const cleanIds = ids.map((id) => id.trim()).filter((id) => id.length > 0)
  if (cleanIds.length === 0) return { readOnly: true, items: [], notFound: [] }

  const manifests = discoverWorkspaceManifests(workspaceRoot).map(loadSystemManifest)
  const selected = selectManifestsForIds(manifests, cleanIds, options)
  const kinds = requestedKindsOf(cleanIds)

  const byUpperId = new Map<string, RequirementTextHashItem[]>()
  const indexItem = (item: RequirementTextHashItem): void => {
    const key = item.id.toUpperCase()
    const list = byUpperId.get(key) ?? []
    list.push(item)
    byUpperId.set(key, list)
  }

  for (const manifest of selected) {
    if (manifest.scope) {
      const prqs = readArtefactDir(manifest.paths.intent, "PRQ", manifest.rootDir).items
      const epics = readArtefactDir(manifest.paths.epics, "EPI", manifest.rootDir).items
      const ucs = readArtefactDir(manifest.paths.useCases, "UC", manifest.rootDir).items
      const srqs = readSrqDir(manifest.paths.requirements, manifest.rootDir)
      const slice = applyScopeSlice(prqs, epics, ucs, srqs, manifest.scope)
      if (kinds.srq) {
        for (const row of slice.srqs) {
          indexItem({
            id: row.id,
            project: manifest.id,
            kind: "SRQ",
            textHash: hashRequirementText(row.id, row.requirement),
            sourcePath: resolve(manifest.rootDir, row.file),
          })
        }
      }
      if (kinds.uc) {
        for (const uc of slice.ucs.values()) {
          indexItem({
            id: uc.id,
            project: manifest.id,
            kind: "UC",
            textHash: uc.textHash,
            sourcePath: resolve(manifest.rootDir, uc.file),
          })
        }
      }
      if (kinds.prq) {
        for (const prq of slice.prqs.values()) {
          indexItem({
            id: prq.id,
            project: manifest.id,
            kind: "PRQ",
            textHash: prq.textHash,
            sourcePath: resolve(manifest.rootDir, prq.file),
          })
        }
      }
      continue
    }

    if (kinds.srq) {
      for (const row of readSrqDir(manifest.paths.requirements, manifest.rootDir)) {
        indexItem({
          id: row.id,
          project: manifest.id,
          kind: "SRQ",
          textHash: hashRequirementText(row.id, row.requirement),
          sourcePath: resolve(manifest.rootDir, row.file),
        })
      }
    }
    if (kinds.uc) {
      for (const uc of readArtefactDir(manifest.paths.useCases, "UC", manifest.rootDir).items.values()) {
        indexItem({
          id: uc.id,
          project: manifest.id,
          kind: "UC",
          textHash: uc.textHash,
          sourcePath: resolve(manifest.rootDir, uc.file),
        })
      }
    }
    if (kinds.prq) {
      for (const prq of readArtefactDir(manifest.paths.intent, "PRQ", manifest.rootDir).items.values()) {
        indexItem({
          id: prq.id,
          project: manifest.id,
          kind: "PRQ",
          textHash: prq.textHash,
          sourcePath: resolve(manifest.rootDir, prq.file),
        })
      }
    }
  }

  const items: RequirementTextHashItem[] = []
  const notFound: string[] = []
  for (const rawId of cleanIds) {
    const found = byUpperId.get(rawId.toUpperCase())
    if (!found || found.length === 0) {
      notFound.push(rawId)
    } else {
      items.push(...found)
    }
  }
  return { readOnly: true, items, notFound }
}

/** Human-readable output for `reqcoon show --hashes-only`. */
export function formatRequirementHashesText(result: RequirementTextHashesResult): string {
  const lines = result.items.map((item) => `${item.id} ${item.textHash} (${item.project})`)
  if (result.notFound.length > 0) {
    lines.push(`Not found: ${result.notFound.join(", ")}`)
  }
  return lines.length > 0 ? `${lines.join("\n")}\n` : ""
}
