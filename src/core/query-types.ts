/**
 * The shapes of the questions reqcoon asks: what it searches for and what it shows.
 *
 * They live in a module of their own, because the query of a workspace is long enough
 * without them; `query.ts` re-exports them, so that every caller keeps one import.
 */

import type { ConnectionPlace } from "@cmoniq/cmoniq-map"
import type { OntologyAuthorityRef, OntologyNeighborRef, OntologyValidity } from "./ontology.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { AlignmentReviewView, RequirementReviewView } from "./review-states.js"
import type {
  AgenticAuditSummary,
  AlignmentState,
  EvaluatedWorkflowConnection,
  EvaluatedWorkflowNode,
  FileHashEntry,
  JudgedRelease,
  ReqoncileSrqAudit,
  SrqTestStatus,
  SystemAlignmentReport,
  SystemVersionView,
  TestCaseResult,
  WorkflowConnectionRef,
  WorkflowProofEntry,
  WorkflowStepRow,
} from "./types.js"

/**
 * The kinds of node the query of a workspace knows.
 *
 * The vision statement sits above the product requirements: it is the tier that says
 * what the project is for, and a product requirement names it upward.
 */
export type QueryNodeKind = "VIS" | "PRQ" | "UC" | "SRQ"

/** The kinds a search can be narrowed to — the order the chain is read in. */
export const QUERY_NODE_KINDS: readonly QueryNodeKind[] = ["VIS", "PRQ", "UC", "SRQ"]

export interface SearchRequirementsOptions {
  readonly project?: string
  readonly query?: string
  readonly path?: string
  readonly kind?: QueryNodeKind
  readonly limit?: number
  readonly allowProjects?: ReadonlySet<string>
}

export interface SearchMatch {
  readonly project: string
  readonly kind: QueryNodeKind | "EPI" | "WF"
  readonly id: string
  /** Workflow kind (`ui`, `agent`, `dev`, `ops`, `cli`, custom) when `kind === "WF"`. */
  readonly workflowKind?: string
  readonly summary: string
  readonly state: string
  readonly file: string
  readonly matchedOn: readonly string[]
  /** The hash of the id and the wording alone — absent for a vision statement (SRQ-REQ-088). */
  readonly textHash?: string
  /** Per-section content hash when `kind === "WF"` (SRQ-REQ-097). */
  readonly workflowHash?: string
}

export interface SearchRequirementsResult {
  /** The legacy text of the same fact as `ontology` — old clients read this one. */
  readonly ontologyWarning?: string
  /** The state of the workspace ontology: absent, invalid or valid. */
  readonly ontology: OntologyValidity
  readonly generatedAt: string
  readonly readOnly: true
  readonly project?: string
  readonly query?: string
  readonly path?: string
  readonly totalMatches: number
  readonly returned: number
  readonly matches: readonly SearchMatch[]
}

export interface ShowRequirementsOptions {
  readonly ids: readonly string[]
  readonly project?: string
  readonly chain?: boolean
  readonly tests?: boolean
  readonly allowProjects?: ReadonlySet<string>
  /** The records of the service — the reviews live there, nowhere else. */
  readonly records?: WorkspaceRecords
}

export interface ChainNodeRef {
  readonly id: string
  readonly title: string
  readonly file: string
  readonly state?: string
}

export interface RequirementChainInfo {
  /** The vision statements above the product requirements — the top of the chain. */
  readonly visions: readonly ChainNodeRef[]
  readonly prqs: readonly ChainNodeRef[]
  readonly epics: readonly ChainNodeRef[]
  readonly ucs: readonly ChainNodeRef[]
  readonly srqs: readonly {
    readonly id: string
    readonly requirement: string
    readonly alignmentState: AlignmentState
    readonly testStatus: SrqTestStatus
  }[]
  readonly edges: readonly {
    readonly from: string
    readonly to: string
    readonly kind: string
    readonly place?: ConnectionPlace
    readonly srq?: string
    readonly note?: string
  }[]
}

export interface RequirementTestsInfo {
  readonly testStatus: SrqTestStatus | SystemAlignmentReport["testStatus"]
  readonly linkedTestFiles: readonly { readonly path: string; readonly exists: boolean }[]
  readonly projectCommand?: string
  readonly projectCwd?: string
  readonly caseCommands: readonly { readonly srq: string; readonly command: string }[]
  readonly lastRun?: {
    readonly generatedAt: string
    readonly status: string
    readonly exitCode: number
    readonly durationMs: number
    readonly cases: readonly TestCaseResult[]
    readonly outputTail?: string
  }
}

export interface ShownRequirementItem {
  readonly authorityFor?: readonly OntologyAuthorityRef[]
  readonly dependsOn?: readonly OntologyNeighborRef[]
  readonly requiredBy?: readonly OntologyNeighborRef[]
  readonly project: string
  readonly kind: QueryNodeKind | "EPI" | "WF"
  readonly id: string
  /** Workflow kind (`ui`, `agent`, `dev`, `ops`, `cli`, custom) when `kind === "WF"`. */
  readonly workflowKind?: string
  /** Per-section hash when `kind === "WF"` (SRQ-REQ-097). */
  readonly workflowHash?: string
  /** The hash of the id and the wording alone — absent for a vision statement (SRQ-REQ-088). */
  readonly textHash?: string
  readonly title?: string
  readonly area?: string
  readonly requirement?: string
  readonly verification?: string
  readonly docState?: string
  readonly draftState?: string
  readonly alignmentState?: AlignmentState
  /** Agentic audit verdict, confidence, and freshness for this requirement (SRQ-REQ-008). */
  readonly agenticState?: AgenticAuditSummary
  /** Latest Layer 2 semantic audit record covering this requirement, when present. */
  readonly semanticAudit?: ReqoncileSrqAudit
  /** The requirement review of the requirement: the human one and the agentic one, apart. */
  readonly requirementReview?: RequirementReviewView
  /** The alignment review of the requirement: the human one and the agentic one, apart. */
  readonly alignmentReview?: AlignmentReviewView
  readonly testStatus?: SrqTestStatus
  readonly isAiDraft?: boolean
  readonly aiReason?: string
  readonly serves?: readonly string[]
  /**
   * The vision statements of this node.
   *
   * For a product requirement: the vision statements it names upward. For a vision
   * statement: the product requirements that name it — the other end of the same link.
   */
  readonly visions?: readonly string[]
  readonly prqs?: readonly string[]
  readonly epics?: readonly string[]
  readonly realised?: readonly string[]
  readonly needs?: string
  readonly file: string
  readonly content?: string
  readonly impl?: readonly { readonly path: string; readonly exists: boolean }[]
  readonly tests?: readonly { readonly path: string; readonly exists: boolean }[]
  readonly docs?: readonly { readonly path: string; readonly exists: boolean }[]
  readonly references?: readonly FileHashEntry[]
  /** Workflows (`WF-*`) tracing to this UC or SRQ (SRQ-REQ-097). */
  readonly workflows?: readonly EvaluatedWorkflowNode[]
  /** Workflow-specific fields populated when `kind === "WF"` (SRQ-REQ-097). */
  readonly tracesTo?: readonly string[]
  readonly actorSurfaces?: string
  readonly trigger?: string
  readonly interactionBudget?: string
  readonly successCriterion?: string
  readonly proofs?: readonly WorkflowProofEntry[]
  readonly connections?: readonly WorkflowConnectionRef[]
  readonly connectionStates?: readonly EvaluatedWorkflowConnection[]
  readonly mapView?: string
  readonly mapViewStatus?: "ok" | "missing" | "not-checkable"
  readonly steps?: readonly WorkflowStepRow[]
  readonly moments?: readonly string[]
  readonly recoveryBranches?: readonly string[]
  readonly hasStatechart?: boolean
  readonly workflowValid?: boolean
  readonly staleReasons?: readonly string[]
  readonly systemVersion?: SystemVersionView
  readonly release?: JudgedRelease
  readonly chain?: RequirementChainInfo
  readonly testsInfo?: RequirementTestsInfo
}

export interface ShowRequirementsResult {
  /** The legacy text of the same fact as `ontology` — old clients read this one. */
  readonly ontologyWarning?: string
  /** The state of the workspace ontology: absent, invalid or valid. */
  readonly ontology: OntologyValidity
  readonly generatedAt: string
  readonly readOnly: true
  readonly items: readonly ShownRequirementItem[]
  readonly notFound: readonly string[]
}
