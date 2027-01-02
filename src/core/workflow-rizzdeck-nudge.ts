/**
 * Detection of registered workflows declaring `Step commands` that no workspace rizzdeck
 * explicitly declares for compilation (`SRQ-REQ-102`).
 *
 * Scans workspace rizzdecks structurally (skipping generated/dependency trees and nested
 * independent git checkouts) and checks `rizzdeck.json` `workflows` declarations matching
 * `SRQ-RZL-019`. Never fails workflow checks and fails open on unreadable rizzdecks.
 */

import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import type { SystemManifest } from "./manifest-types.js"
import {
  isWorkflowNudgeSuppressed,
  type WorkflowNudgeDismissal,
} from "./workflow-nudge-dismissals.js"
import { parseWorkflowFile } from "./workflow-parser.js"

const RIZZDECK_DIR_NAME = "rizzdeck"
const RIZZDECK_FILE_NAME = "rizzdeck.json"
const MAX_RIZZDECK_SCAN_DEPTH = 8
const DEFAULT_SNOOZE_SUGGESTION = "7d"

const SKIPPED_SCAN_DIRS: ReadonlySet<string> = new Set([
  ".git",
  ".worktrees",
  ".venv",
  ".cache",
  ".turbo",
  ".docusaurus",
  ".next",
  "node_modules",
  "dist",
  "build",
  "coverage",
  "tmp",
])

/** One non-blocking rizzdeck-creation nudge for a workflow with unwired `Step commands`. */
export interface UnwiredWorkflowNudge {
  readonly project: string
  readonly workflow: string
  readonly title: string
  readonly kind: string
  readonly file: string
  readonly startLine: number
  readonly stepCommands: readonly string[]
  readonly snoozeCommand: string
  readonly silenceCommand: string
  readonly silenceProjectCommand: string
}

/** Exact CLI commands suggested to snooze or silence one workflow nudge. */
export interface WorkflowNudgeDismissCommands {
  readonly snoozeCommand: string
  readonly silenceCommand: string
  readonly silenceProjectCommand: string
}

/** Build the exact snooze/silence CLI commands for a workflow nudge. */
export function formatWorkflowNudgeDismissCommands(
  project: string,
  workflowId: string,
): WorkflowNudgeDismissCommands {
  return {
    snoozeCommand: `reqcoon workflows nudge dismiss --workflow ${workflowId} --for ${DEFAULT_SNOOZE_SUGGESTION}`,
    silenceCommand: `reqcoon workflows nudge dismiss --workflow ${workflowId} --silence`,
    silenceProjectCommand: `reqcoon workflows nudge dismiss --project ${project} --silence`,
  }
}

function canonicalizePath(target: string): string {
  const abs = resolve(target)
  try {
    return realpathSync(abs)
  } catch {
    return abs
  }
}

function recordDeclaredWorkflowsFromDeck(
  deckFilePath: string,
  compiledByFile: Map<string, Set<string>>,
): void {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(deckFilePath, "utf8")) as unknown
  } catch {
    return
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return
  const doc = raw as Record<string, unknown>
  if (typeof doc.workflows !== "string" || doc.workflows.trim().length === 0) return

  const deckDir = dirname(deckFilePath)
  const declaredFile = canonicalizePath(resolve(deckDir, doc.workflows.trim()))
  const ids = new Set<string>()

  if (Array.isArray(doc.conditionalInstructions)) {
    for (const item of doc.conditionalInstructions) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const wf = (item as Record<string, unknown>).workflow
        if (typeof wf === "string" && wf.trim().length > 0) ids.add(wf.trim().toUpperCase())
      }
    }
  }

  if (Array.isArray(doc.skills)) {
    for (const skill of doc.skills) {
      if (!skill || typeof skill !== "object" || Array.isArray(skill)) continue
      const sections = (skill as Record<string, unknown>).sections
      if (!Array.isArray(sections)) continue
      for (const section of sections) {
        if (!section || typeof section !== "object" || Array.isArray(section)) continue
        const slices = (section as Record<string, unknown>).slices
        if (!Array.isArray(slices)) continue
        for (const slice of slices) {
          if (!slice || typeof slice !== "object" || Array.isArray(slice)) continue
          const wf = (slice as Record<string, unknown>).workflow
          if (typeof wf === "string" && wf.trim().length > 0) ids.add(wf.trim().toUpperCase())
        }
      }
    }
  }

  if (ids.size === 0) return
  let bucket = compiledByFile.get(declaredFile)
  if (!bucket) {
    bucket = new Set<string>()
    compiledByFile.set(declaredFile, bucket)
  }
  for (const id of ids) bucket.add(id)
}

function scanDirectoryForRizzdecks(
  startRoot: string,
  dir: string,
  depth: number,
  visitedDirs: Set<string>,
  compiledByFile: Map<string, Set<string>>,
): void {
  if (depth > MAX_RIZZDECK_SCAN_DEPTH) return
  const canonicalDir = canonicalizePath(dir)
  if (visitedDirs.has(canonicalDir)) return
  visitedDirs.add(canonicalDir)

  // Skip nested independent git checkouts structurally (never hardcode repo subfolder names).
  if (depth > 0 && existsSync(join(dir, ".git"))) return

  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (SKIPPED_SCAN_DIRS.has(entry.name)) continue
    const child = join(dir, entry.name)
    if (entry.name === RIZZDECK_DIR_NAME) {
      const deckFile = join(child, RIZZDECK_FILE_NAME)
      if (existsSync(deckFile)) {
        recordDeclaredWorkflowsFromDeck(deckFile, compiledByFile)
      }
      continue
    }
    scanDirectoryForRizzdecks(startRoot, child, depth + 1, visitedDirs, compiledByFile)
  }
}

/**
 * Discover every `(canonicalWorkflowFilePath -> Set<WF-ID>)` explicitly declared for
 * compilation by any `rizzdeck/rizzdeck.json` in the workspace or registered project roots.
 */
export function discoverCompiledWorkflowDeclarations(
  workspaceRoot: string,
  extraRoots: readonly string[] = [],
): ReadonlyMap<string, ReadonlySet<string>> {
  const compiledByFile = new Map<string, Set<string>>()
  const visitedDirs = new Set<string>()
  const scanRoots = [workspaceRoot, ...extraRoots].filter((root) => root && existsSync(root))
  for (const root of scanRoots) {
    scanDirectoryForRizzdecks(root, root, 0, visitedDirs, compiledByFile)
  }
  return compiledByFile
}

/**
 * Collect all non-suppressed rizzdeck-creation nudges for registered projects' workflows
 * declaring `Step commands` that no workspace rizzdeck explicitly declares for compilation.
 */
export function collectUnwiredWorkflowNudges(options: {
  readonly workspaceRoot: string
  readonly manifests: readonly SystemManifest[]
  readonly projectFilter?: string
  readonly kindFilter?: string
  readonly dismissals?: readonly WorkflowNudgeDismissal[]
  readonly now?: Date
}): UnwiredWorkflowNudge[] {
  const nowMs = (options.now ?? new Date()).getTime()
  const targetManifests = options.manifests.filter((manifest) => {
    if (options.projectFilter && manifest.id !== options.projectFilter) return false
    return manifest.paths.workflows.length > 0 && existsSync(manifest.rootDir)
  })
  if (targetManifests.length === 0) return []

  const compiledByFile = discoverCompiledWorkflowDeclarations(
    options.workspaceRoot,
    options.manifests.map((manifest) => manifest.rootDir),
  )

  const nudges: UnwiredWorkflowNudge[] = []
  for (const manifest of targetManifests) {
    for (const relWorkflowFile of manifest.paths.workflows) {
      const parsed = parseWorkflowFile(manifest.rootDir, relWorkflowFile)
      if (!parsed.exists) continue
      const canonicalFile = canonicalizePath(resolve(manifest.rootDir, parsed.file))
      const compiledIds = compiledByFile.get(canonicalFile)
      for (const section of parsed.sections) {
        if (section.stepCommands.length === 0) continue
        if (options.kindFilter && section.kind !== options.kindFilter) continue
        if (compiledIds?.has(section.id.toUpperCase())) continue
        if (isWorkflowNudgeSuppressed(manifest.id, section.id, options.dismissals, nowMs)) continue
        const commands = formatWorkflowNudgeDismissCommands(manifest.id, section.id)
        const stepCommands = [...new Set(section.stepCommands.flatMap((entry) => entry.commands))]
        nudges.push({
          project: manifest.id,
          workflow: section.id,
          title: section.title,
          kind: section.kind,
          file: parsed.file,
          startLine: section.startLine,
          stepCommands,
          ...commands,
        })
      }
    }
  }

  return nudges.sort((a, b) => `${a.project}:${a.workflow}`.localeCompare(`${b.project}:${b.workflow}`))
}

/** Result of evaluating a single touched workflow file for unwired rizzdeck nudges. */
export interface TouchedWorkflowNudgeMatch {
  readonly project: string
  readonly place: string
  readonly nudges: readonly UnwiredWorkflowNudge[]
}

/**
 * Evaluate one read/edited file path against registered workspace workflow files.
 * Returns `undefined` when the touched file is not a declared workflow file.
 */
export function collectUnwiredWorkflowNudgesForFile(options: {
  readonly workspaceRoot: string
  readonly rawPath: string
  readonly baseDir?: string
  readonly dismissals?: readonly WorkflowNudgeDismissal[]
  readonly now?: Date
}): TouchedWorkflowNudgeMatch | undefined {
  const resolvedTouch = isAbsolute(options.rawPath)
    ? options.rawPath
    : resolve(options.baseDir ?? options.workspaceRoot, options.rawPath)
  const canonicalTouch = canonicalizePath(resolvedTouch)

  const manifests: SystemManifest[] = []
  for (const manifestPath of discoverWorkspaceManifests(options.workspaceRoot)) {
    try {
      manifests.push(loadSystemManifest(manifestPath))
    } catch {
      // Fail open on broken manifests.
    }
  }

  let matched: { readonly manifest: SystemManifest; readonly relFile: string } | undefined
  for (const manifest of manifests) {
    if (!existsSync(manifest.rootDir)) continue
    for (const relWf of manifest.paths.workflows) {
      const candidate = canonicalizePath(resolve(manifest.rootDir, relWf))
      if (candidate === canonicalTouch) {
        matched = { manifest, relFile: relWf.replace(/\\/g, "/") }
        break
      }
    }
    if (matched) break
  }
  if (!matched) return undefined

  const allProjectNudges = collectUnwiredWorkflowNudges({
    workspaceRoot: options.workspaceRoot,
    manifests,
    projectFilter: matched.manifest.id,
    dismissals: options.dismissals,
    now: options.now,
  })
  const fileNudges = allProjectNudges.filter((item) => item.file === matched.relFile)
  const place = relative(options.workspaceRoot, resolve(matched.manifest.rootDir, matched.relFile)).replace(/\\/g, "/")
  return {
    project: matched.manifest.id,
    place: place || matched.relFile,
    nudges: fileNudges,
  }
}
