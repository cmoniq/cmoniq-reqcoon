/**
 * Local requirement-chain report types, linked-worktree normalization, and in-process loader
 * for Reqcoon live guidance (`SRQ-RIZ-009`, `SRQ-REQ-081`).
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { evaluateWorkspace } from "../core/report.js"

const GITDIR_LINE = /^gitdir:\s*(.+)$/m
const MAX_WORKSPACE_PARENTS = 8

/** A file the report knows, with the hash reqcoon recorded for it. */
export interface ChainFileEntry {
  readonly path: string
  readonly exists?: boolean
  readonly sha256?: string
}

/** One logical cross-tool connection traversed by a workflow (`from -> to (type)`). */
export interface ChainWorkflowConnection {
  readonly from: string
  readonly to: string
  readonly type: string
}

/** One executable proof test file referenced by a workflow's `Proof:` field. */
export interface ChainWorkflowProof {
  readonly path: string
  readonly exists?: boolean
  readonly tagged?: boolean
  readonly sha256?: string
}

/** One anticipated workflow declared by a project (`sys.workflows`). */
export interface ChainWorkflow {
  readonly id: string
  readonly title?: string
  readonly kind?: string
  readonly file?: string
  readonly tracesTo?: readonly string[]
  readonly proofs?: readonly ChainWorkflowProof[]
  readonly connections?: readonly ChainWorkflowConnection[]
  readonly mapView?: string
}

/** One requirement of the chain. */
export interface ChainSrq {
  readonly id: string
  readonly requirement?: string
  readonly alignmentState?: string
  readonly serves?: readonly string[]
  readonly file?: string
  readonly impl?: readonly ChainFileEntry[]
  readonly tests?: readonly ChainFileEntry[]
  readonly docs?: readonly ChainFileEntry[]
  readonly workflows?: readonly string[]
}

/** One use case of the chain. */
export interface ChainUc {
  readonly id: string
  readonly title?: string
  readonly file?: string
  readonly prqs?: readonly string[]
  readonly epics?: readonly string[]
  readonly workflows?: readonly string[]
}

/** One epic of the chain. */
export interface ChainEpic {
  readonly id: string
  readonly title?: string
  readonly file?: string
  readonly ucs?: readonly ChainUc[]
}

/** The intent of the chain. */
export interface ChainPrq {
  readonly id: string
  readonly title?: string
  readonly file?: string
  readonly epics?: readonly ChainEpic[]
  readonly directUcs?: readonly ChainUc[]
}

/** Reqcoon's reverse view: one implementation file and the requirements that claim it. */
export interface ChainReverseRow {
  readonly path: string
  readonly exists?: boolean
  readonly srqs?: readonly string[]
  readonly orphan?: boolean
}

/** One tracked project of the workspace. */
export interface ChainSystem {
  readonly id: string
  readonly name?: string
  readonly mode?: "internal" | "external"
  readonly rootDir?: string
  readonly manifestPath?: string
  readonly srqs?: readonly ChainSrq[]
  readonly prqs?: readonly ChainPrq[]
  readonly unattachedUcs?: readonly ChainUc[]
  readonly reverseImpl?: readonly ChainReverseRow[]
  readonly dependencies?: readonly { readonly target: string }[]
  readonly workflows?: readonly ChainWorkflow[]
}

/** The part of Reqcoon's workspace report read by chain propagation. */
export interface ChainReport {
  readonly workspaceRoot?: string
  readonly systems: readonly ChainSystem[]
}

export function normalizePath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "")
}

export function isAbsolutePath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:\//.test(value)
}

/** Path of `target` relative to `base`, or undefined when it lies outside `base`. */
export function relativeTo(base: string, target: string): string | undefined {
  const b = normalizePath(base)
  const t = normalizePath(target)
  if (!b || t === b) return undefined
  return t.startsWith(`${b}/`) ? t.slice(b.length + 1) : undefined
}

/** Every directory of a path, from the file's own directory up to the root. */
export function ancestorDirs(rel: string): string[] {
  const parts = rel.split("/").slice(0, -1)
  const dirs: string[] = []
  for (let i = parts.length; i > 0; i -= 1) {
    dirs.push(parts.slice(0, i).join("/"))
  }
  return dirs
}

/** Parse a `ChainReport` object or JSON text, failing open to an empty report on invalid data. */
export function parseReport(report: ChainReport | string): ChainReport {
  if (typeof report !== "string") {
    return report && Array.isArray(report.systems) ? report : { systems: [] }
  }
  try {
    const parsed = JSON.parse(report) as ChainReport
    return parsed && Array.isArray(parsed.systems) ? parsed : { systems: [] }
  } catch {
    return { systems: [] }
  }
}

function readPrimaryCheckoutFromGitFile(dotGitPath: string, worktreeRoot: string): string | undefined {
  let content: string
  try {
    content = readFileSync(dotGitPath, "utf8")
  } catch {
    return undefined
  }
  const match = GITDIR_LINE.exec(content)
  if (!match) return undefined
  const gitDir = resolve(worktreeRoot, match[1]!.trim())

  let commonDir: string | undefined
  try {
    const commonRaw = readFileSync(join(gitDir, "commondir"), "utf8").trim()
    if (commonRaw.length > 0) commonDir = resolve(gitDir, commonRaw)
  } catch {
    // Fall back to dirname when `.git/worktrees/<name>` lacks commondir.
  }
  if (!commonDir) {
    const parent = dirname(gitDir)
    if (parent.endsWith("/worktrees") || parent.endsWith("\\worktrees")) {
      commonDir = dirname(parent)
    }
  }
  if (!commonDir) return undefined
  const primaryRoot = dirname(commonDir)
  return primaryRoot && primaryRoot !== worktreeRoot ? primaryRoot : undefined
}

/**
 * Map a path inside a linked Git worktree to the corresponding path in its primary checkout.
 */
export function resolvePrimaryCheckoutPath(filePath: string): string {
  const absPath = resolve(filePath)
  let startFolder = dirname(absPath)
  try {
    if (lstatSync(absPath).isDirectory()) startFolder = absPath
  } catch {
    // Non-existent path: start from its parent directory.
  }
  for (let folder = startFolder; ; folder = dirname(folder)) {
    const dotGit = join(folder, ".git")
    let stat: ReturnType<typeof lstatSync> | undefined
    try {
      stat = lstatSync(dotGit)
    } catch {
      stat = undefined
    }
    if (stat !== undefined) {
      if (stat.isDirectory()) return absPath
      if (stat.isFile()) {
        const primaryRoot = readPrimaryCheckoutFromGitFile(dotGit, folder)
        if (primaryRoot !== undefined) return join(primaryRoot, relative(folder, absPath))
      }
      return absPath
    }
    const parent = dirname(folder)
    if (parent === folder) return absPath
  }
}

/** Locate the enclosing workspace root holding `.reqcoon/projects`, if any. */
export function findReqcoonWorkspace(startDir: string | undefined): string | undefined {
  if (!startDir) return undefined
  try {
    let dir = existsSync(startDir) ? realpathSync(startDir) : resolve(startDir)
    for (let i = 0; i < MAX_WORKSPACE_PARENTS; i += 1) {
      if (existsSync(join(dir, ".reqcoon", "projects"))) return dir
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  } catch {
    // Unreadable directory holds no workspace.
  }
  return undefined
}

/** Fast fingerprint of `.reqcoon/projects/*` and `.reqcoon/ontology.json` for workspace refresh. */
export function workspaceChainFingerprint(workspaceRoot: string): string {
  const parts: string[] = []
  const projectsDir = join(workspaceRoot, ".reqcoon", "projects")
  try {
    const entries = readdirSync(projectsDir).sort()
    for (const name of entries) {
      const full = join(projectsDir, name)
      try {
        const st = statSync(full)
        parts.push(`${name}:${st.mtimeMs}:${st.size}`)
      } catch {
        parts.push(`${name}:missing`)
      }
    }
  } catch {
    return "missing"
  }
  const ontologyFile = join(workspaceRoot, ".reqcoon", "ontology.json")
  try {
    const st = statSync(ontologyFile)
    parts.push(`ontology:${st.mtimeMs}:${st.size}`)
  } catch {
    parts.push("ontology:missing")
  }
  return parts.join("|")
}

/**
 * Evaluate the local Reqcoon workspace report in-process (lightweight mode, fail-open).
 *
 * Returns `undefined` when `.reqcoon/projects` is missing or evaluation fails on broken manifests.
 */
export function loadLocalChainReport(
  workspaceRoot: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): ChainReport | undefined {
  if (!workspaceRoot || !existsSync(join(workspaceRoot, ".reqcoon", "projects"))) return undefined
  try {
    const report = evaluateWorkspace(workspaceRoot, undefined, undefined, undefined, {
      env,
      lightweight: true,
    })
    return report as unknown as ChainReport
  } catch {
    return undefined
  }
}
