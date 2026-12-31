/**
 * The declaration of a project: the manifest and the parts it names.
 *
 * They live in a module of their own, because the types of the cockpit are many and a
 * file of them grows; `types.ts` re-exports them, so that every module that reads the
 * types of the cockpit keeps one import.
 */

import type { ElementExtractorSpec } from "./element-types.js"
import type { SystemTestConfig } from "./functional-test-types.js"

export type SystemColour = "info" | "primary" | "accent" | "error" | "warning" | "success" | "purple" | "base"

/**
 * - `internal`: Owned end-to-end; Reqcoon tracks the full project tree and flags unlinked `tracked_impl` files.
 * - `external`: Read-only slice over a third-party repo; never writes inside the repo and never flags unrelated files as orphans.
 */
export type ProjectMode = "internal" | "external"

export interface SystemLinkDeclaration {
  readonly srq: string
  readonly impl?: readonly string[]
  /** The code class — the tests that prove the requirement without a deployment. */
  readonly tests?: readonly string[]
  /** The code class, named as such. `tests` is its older spelling. */
  readonly unit_tests?: readonly string[]
  /** The deployment class — the tests that need the running board. */
  readonly deployment_tests?: readonly string[]
  readonly docs?: readonly string[]
}

export interface SystemDependencyDeclaration {
  /** Target system id (e.g. "rattorney", "rizzstructions"). */
  readonly target: string
  /** Relationship label (e.g. "uses", "hosts", "configured-by", "consumes-state"). */
  readonly kind: string
  /** Optional local SRQ id carrying this cross-system edge. */
  readonly srq?: string
  /** Optional human note explaining the coupling. */
  readonly note?: string
}

/**
 * Optional semantic `[scope]` slice over a shared requirement tree (e.g. a monorepo or
 * Docusaurus site hosting multiple logical projects).
 * Slices the PRQ -> EPI -> UC -> SRQ graph by epic/area ownership without duplicating files.
 */
export interface SystemScopeConfig {
  readonly epics?: readonly string[]
  readonly excludeEpics?: readonly string[]
  readonly areas?: readonly string[]
  readonly excludeAreas?: readonly string[]
}

/**
 * Optional `[rizzstructions]` section of the workspace registry.
 *
 * The two tools meet through declarative files only: Reqcoon reads the project handbooks of
 * `rizzstructions` and never writes them. A workspace that does not declare this section is
 * simply not connected, and nothing about Reqcoon changes.
 */
export interface WorkspaceRizzstructionsConfig {
  /** Path to `targets.json` resolved relative to workspace root. */
  readonly targetsFile: string
  /** Optional base URL to Rizzstructions UI (e.g. "http://127.0.0.1:4174"). */
  readonly uiUrl?: string
}

/** Optional `[rizzstructions]` section of a project manifest: which project handbook belongs to it. */
export interface SystemRizzstructionsConfig {
  /** Target id in `targets.json` (defaults to manifest `id` when omitted). */
  readonly target?: string
}

/** Declarative project manifest (stored centrally under `.reqcoon/projects/<id>.toml` or standalone `alignment.toml`). */
export interface SystemManifest {
  readonly id: string
  readonly name: string
  readonly prefix: string
  readonly mode: ProjectMode
  readonly colour?: SystemColour
  readonly description?: string
  /** Optional URL to this project's documentation page or Docusaurus section. */
  readonly docsUrl?: string
  /** Root directory that paths in this manifest resolve against (defaults to manifest directory). */
  readonly rootDir: string
  /** Path to the `alignment.toml` file itself. */
  readonly manifestPath: string
  /** Requirements Markdown directories (the format of the requirement set). Each layer accepts 1+ directories. */
  readonly paths: {
    readonly intent: readonly string[]
    readonly epics: readonly string[]
    readonly useCases: readonly string[]
    readonly requirements: readonly string[]
    /** The vision statements of the project (`VIS-<PREFIX>-NNN`). */
    readonly vision: readonly string[]
    /** Optional multi-kind workflow specification files (`WORKFLOWS.md`), relative to `rootDir` (SRQ-REQ-097). */
    readonly workflows: readonly string[]
    /** Optional structural design contract file (`DESIGN.md`) for UI workflow Moment/link checks, relative to `rootDir`. */
    readonly design?: string
    /** Recorded functional test results of this system (`<id>.json`). */
    readonly testResults: string
    /** Recorded human reviews of this system (`<id>.json`). */
    readonly reviews?: string
    /** The record of the release the copy of the workspace holds (`release.json`). */
    readonly release?: string
  }
  /** Optional semantic scope over a shared requirement tree. */
  readonly scope?: SystemScopeConfig
  /** Optional directory roots or relative file paths to scan for orphan IMPL detection. */
  readonly trackedImpl: readonly string[]
  /** Optional relative paths explicitly exempted from orphan reporting (e.g. index barrels, config). */
  readonly ignoreImpl: readonly string[]
  /** Declarative element extractors — the named parts of structured config files (skills, tools, cron jobs, channels). */
  readonly elements?: readonly ElementExtractorSpec[]
  /** The documentation pages that list the parts of the project, relative to `rootDir` (`coverage.element_docs`). */
  readonly elementDocs: readonly string[]
  /** Explicit bidirectional SRQ <-> IMPL / TEST / DOC declarations. */
  readonly links: readonly SystemLinkDeclaration[]
  /** Directed cross-system dependency edges. */
  readonly dependencies: readonly SystemDependencyDeclaration[]
  /** Optional `[tests]` section — the project's functional test command. */
  readonly tests?: SystemTestConfig
  /** Optional link to the project handbook of `rizzstructions` that belongs to this project. */
  readonly rizzstructions?: SystemRizzstructionsConfig
}
