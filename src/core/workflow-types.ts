/**
 * Multi-kind anticipated workflow specification types and named constants (SRQ-REQ-097).
 *
 * Workflows live outside `.specify/` (no extra requirement tier in `VIS -> PRQ -> EPI -> UC -> SRQ`)
 * and bridge UI-agnostic requirements (`UC-*`, `SRQ-*`) to concrete operational steps, recovery
 * branches, executable tagged proof tests, and optional `@cmoniq/cmoniq-map` cross-tool connections.
 *
 * Supports `ui` workflows (6-column Breadboard table + `DESIGN.md` Moment budget) alongside
 * `agent`, `dev`, `ops`, `cli`, and custom lowercase kebab-case workflow kinds (5-column
 * operational step table, no `DESIGN.md` required).
 */

import type { ConnectionPlace, ConnectionResult } from "@cmoniq/cmoniq-map"

/** Well-known canonical workflow kinds. Custom lowercase kebab-case kinds are also permitted. */
export const KNOWN_WORKFLOW_KINDS = ["ui", "agent", "dev", "ops", "cli"] as const

/** Well-known workflow kind literal union. */
export type KnownWorkflowKind = (typeof KNOWN_WORKFLOW_KINDS)[number]

/** Valid workflow kind syntax: lowercase kebab-case slug (e.g. `ui`, `agent`, `dev`, `ops`, `cli`, `release-ops`). */
export const WORKFLOW_KIND_PATTERN = /^[a-z][a-z0-9-]*$/

/** Canonical workflow section ID syntax: `WF-<PREFIX>-NN` (2-4 uppercase letters + 2-3 digits). */
export const WORKFLOW_ID_PATTERN = /^WF-([A-Z]{2,4})-([0-9]{2,3})$/

/** Required metadata bullet keys shared across all workflow kinds. */
export const REQUIRED_WORKFLOW_META_FIELDS = [
  "Kind",
  "Traces to",
  "Actor & surfaces",
  "Trigger",
  "Interaction budget",
  "Success criterion",
  "Proof",
] as const

/** Canonical 6-column Breadboard header prefixes required for `Kind: ui` workflows. */
export const UI_BREADBOARD_HEADER_PREFIXES = [
  "step",
  "place",
  "affordance",
  "ui state",
  "moment",
  "next place",
] as const

/** Canonical 5-column operational flow header prefixes required for non-`ui` workflows. */
export const GENERAL_FLOW_HEADER_PREFIXES = [
  "step",
  "surface",
  "action",
  "state",
  "next",
] as const

/** Tokens denoting an auxiliary UI step outside `DESIGN.md`'s main Moment budget. */
export const EMPTY_MOMENT_TOKENS: ReadonlySet<string> = new Set(["—", "-", "–", ""])

/** Logical cross-tool connection reference matching `@cmoniq/cmoniq-map`'s `{ from, to, type }` triple. */
export interface WorkflowConnectionRef {
  readonly from: string
  readonly to: string
  readonly type: string
}

/**
 * Runtime evaluation of a declared workflow connection against `@cmoniq/cmoniq-map`.
 *
 * Strictly runtime-only: `place` and check verdicts must never be persisted into stored
 * `system-version` snapshots (SRQ-REQ-007, SRQ-REQ-097).
 */
export interface EvaluatedWorkflowConnection extends WorkflowConnectionRef {
  /** Whether the connection is present on the map, missing, or uncheckable without a personal extension. */
  readonly status: "ok" | "missing" | "not-checkable"
  /** Machine-local placement from `resolveConnectionMap`, when present on the map. */
  readonly place?: ConnectionPlace
  /** True when the map marks this connection as recommended rather than configured here. */
  readonly recommended?: true
  /** Machine-local check verdict from `checkConnections`, when applicable. */
  readonly checkResult?: ConnectionResult
  /** Remote address reported when `place === "elsewhere"`. */
  readonly address?: string
  /** Human-readable reason when missing, degraded, or `not-checkable`. */
  readonly reason?: string
  /** Actionable way out from `checkConnections` or workflow validation. */
  readonly wayOut?: string
  /** Proving `<root>:<path>` sources declared on the map connection, when present. */
  readonly src?: readonly string[]
}

/** Executable proof test file referenced by a workflow's `Proof:` field. */
export interface WorkflowProofEntry {
  readonly path: string
  readonly exists: boolean
  /** True when the test file exists on disk and contains the exact `WF-<PREFIX>-NN` tag. */
  readonly tagged: boolean
  readonly sha256?: string
}

/** One parsed Breadboard step row inside a `Kind: ui` workflow. */
export interface UiWorkflowStepRow {
  readonly step: string
  readonly place: string
  readonly affordance: string
  readonly uiState: string
  readonly moment: string
  readonly nextPlace: string
}

/** One parsed operational step row inside a non-`ui` workflow (`agent`, `dev`, `ops`, `cli`, custom). */
export interface GeneralWorkflowStepRow {
  readonly step: string
  readonly surface: string
  readonly action: string
  readonly stateOutput: string
  readonly next: string
}

/** Commands, or tools of an MCP server, that start steps of a workflow (`Step commands`, SRQ-REQ-099, SRQ-REQ-102). */
export interface WorkflowStepCommand {
  readonly commands: readonly string[]
  readonly steps: readonly string[]
}

/** Steps of a workflow that a step of another workflow names. */
export interface WorkflowStepReference {
  readonly workflow: string
  readonly steps: readonly string[]
}

/** Union of UI Breadboard and general operational workflow step rows. */
export type WorkflowStepRow = UiWorkflowStepRow | GeneralWorkflowStepRow

/** Parsed workflow section extracted from a project's declared `paths.workflows` file. */
export interface ParsedWorkflowSection {
  readonly id: string
  readonly prefix: string
  readonly title: string
  readonly kind: string
  /** Project-relative path of the Markdown file defining this workflow. */
  readonly file: string
  /** 1-based starting heading line in `file`. */
  readonly startLine: number
  /** 1-based inclusive last line of this workflow section in `file`. */
  readonly endLine: number
  /** Stable 16-char SHA-256 hash of this workflow section alone (normalized line endings). */
  readonly workflowHash: string
  readonly tracesTo: readonly string[]
  readonly actorSurfaces: string
  readonly trigger: string
  readonly interactionBudget: string
  readonly successCriterion: string
  readonly proofRaw: string
  readonly proofPaths: readonly string[]
  readonly connections: readonly WorkflowConnectionRef[]
  readonly mapView?: string
  readonly stepCommands: readonly WorkflowStepCommand[]
  readonly steps: readonly WorkflowStepRow[]
  readonly moments: readonly string[]
  readonly recoveryBranches: readonly string[]
  readonly hasStatechart: boolean
}

/** Evaluated workflow attached to a `SystemAlignmentReport`. */
export interface EvaluatedWorkflowNode {
  readonly id: string
  /** Owning project ID that declares this workflow in `paths.workflows`. */
  readonly project?: string
  readonly prefix: string
  readonly title: string
  readonly kind: string
  readonly file: string
  readonly startLine: number
  readonly endLine: number
  readonly workflowHash: string
  readonly tracesTo: readonly string[]
  readonly actorSurfaces: string
  readonly trigger: string
  readonly interactionBudget: string
  readonly successCriterion: string
  readonly proofs: readonly WorkflowProofEntry[]
  readonly connections: readonly WorkflowConnectionRef[]
  /** Runtime `@cmoniq/cmoniq-map` validation and machine placement (omitted from snapshots). */
  readonly connectionStates?: readonly EvaluatedWorkflowConnection[]
  readonly mapView?: string
  readonly mapViewStatus?: "ok" | "missing" | "not-checkable"
  readonly steps: readonly WorkflowStepRow[]
  readonly moments: readonly string[]
  readonly recoveryBranches: readonly string[]
  readonly hasStatechart: boolean
  /** True when zero alignment findings reference this workflow ID. */
  readonly valid: boolean
}
