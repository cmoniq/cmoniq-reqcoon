import type { HealthRollup } from "./rollup.js"
import type { RattorneyWipRequest } from "./rattorney-types.js"
import type { AgenticAuditSummary, ReqoncileSrqAudit } from "./reqoncile-types.js"
import type { AlignmentReviewView, RequirementReviewView } from "./review-states.js"
import type { AlignmentState, FileHashEntry, SrqTestStatus, TestClass } from "./types.js"

/**
 * The nodes of the evaluated workspace.
 *
 * They live in a module of their own, because the types of the cockpit are many and a
 * file of them grows: the node types are read by the report, by the rollup, by the
 * bridge and by the page.
 *
 * Every node carries the six kinds of state of D56 apart: the documented state, the test
 * result, the two agentic reviews and the two human reviews. The requirement review and
 * the alignment review never change each other (SRQ-REQ-070).
 */

export interface EvaluatedSrqNode {
  readonly id: string
  readonly requirement: string
  readonly verification: string
  readonly serves: readonly string[]
  readonly docState: string
  readonly draftState: string
  readonly aiReason?: string
  readonly alignmentState: AlignmentState
  /** True when an AI drafted this requirement and no human has accepted it (provenance). */
  readonly isAiDraft: boolean
  /** The requirement review: the human one and the agentic one, apart. */
  readonly requirementReview: RequirementReviewView
  /** The alignment review: the human one and the agentic one, apart. */
  readonly alignmentReview: AlignmentReviewView
  readonly staleReasons: readonly string[]
  readonly unalignedChangeIncident: boolean
  /** The functional proof of this requirement, as far as the last run knew it. */
  readonly testStatus: SrqTestStatus
  /** Latest unit test result for this requirement on the displayed system version (SRQ-REQ-057). */
  readonly unitTestStatus?: SrqTestStatus
  /** Latest deployment test result for this requirement on the displayed system version (SRQ-REQ-057). */
  readonly deploymentTestStatus?: SrqTestStatus
  /** The class of the proof behind the verdict: the code class or the deployment class. */
  readonly testClass?: TestClass
  readonly area: string
  readonly file: string
  readonly srqHash: string
  /** The hash of the id and the Requirement cell alone (`requirement-text.ts`). */
  readonly textHash: string
  readonly implHash: string
  readonly testHash: string
  readonly docHash: string
  readonly referenceHash: string
  /** Combined hash of workflows (`WF-*`) tracing to this requirement, when any exist (SRQ-REQ-097). */
  readonly workflowHash?: string
  readonly impl: readonly FileHashEntry[]
  readonly tests: readonly FileHashEntry[]
  readonly docs: readonly FileHashEntry[]
  readonly references: readonly FileHashEntry[]
  /** Workflow IDs (`WF-<PREFIX>-NN`) tracing to this system requirement (SRQ-REQ-097). */
  readonly workflows?: readonly string[]
  /** The Layer 2 semantic audit of `reqoncile`, when the workspace is connected to it. */
  readonly semanticAudit?: ReqoncileSrqAudit
  /** Displayed agentic state (`aligned`, `drifted`, `outdated`, or `not-audited`) with last confidence (SRQ-REQ-008). */
  readonly agenticState: AgenticAuditSummary
  /** The requests of `rattorney` that are working on this requirement right now. */
  readonly activeRequests?: readonly RattorneyWipRequest[]
}

export interface EvaluatedUcNode {
  readonly id: string
  readonly title: string
  readonly file: string
  readonly draftState: string
  readonly aiReason?: string
  readonly prqs: readonly string[]
  readonly epics: readonly string[]
  readonly realised: readonly string[]
  readonly needs: string
  readonly srqs: readonly EvaluatedSrqNode[]
  readonly references: readonly FileHashEntry[]
  /** Workflow IDs (`WF-<PREFIX>-NN`) tracing to this use case (SRQ-REQ-097). */
  readonly workflows?: readonly string[]
  readonly rollup: HealthRollup
  /** The requirement review of this use case — the human one and the agentic one, apart. */
  readonly requirementReview: RequirementReviewView
  /** The newest Layer 2 semantic audit covering this use case, when one exists (SRQ-REQ-008). */
  readonly semanticAudit?: ReqoncileSrqAudit
  /** Displayed agentic state (`aligned`, `drifted`, `outdated`, or `not-audited`) with last confidence (SRQ-REQ-008). */
  readonly agenticState: AgenticAuditSummary
  /** The requests of `rattorney` that are working on this use case right now. */
  readonly activeRequests?: readonly RattorneyWipRequest[]
  /** The hash of the id and the wording of the page alone (`requirement-text.ts`). */
  readonly textHash: string
}

export interface EvaluatedEpicNode {
  readonly id: string
  readonly title: string
  readonly purpose: string
  readonly file: string
  readonly draftState: string
  readonly aiReason?: string
  readonly prqs: readonly string[]
  readonly ucs: readonly EvaluatedUcNode[]
  readonly references: readonly FileHashEntry[]
  readonly rollup: HealthRollup
  /** The requirement review of this epic — the human one and the agentic one, apart. */
  readonly requirementReview: RequirementReviewView
  /** The newest Layer 2 semantic audit covering this epic, when one exists (SRQ-REQ-008). */
  readonly semanticAudit?: ReqoncileSrqAudit
  /** Displayed agentic state (`aligned`, `drifted`, `outdated`, or `not-audited`) with last confidence (SRQ-REQ-008). */
  readonly agenticState: AgenticAuditSummary
  /** The hash of the id and the wording of the page alone (`requirement-text.ts`). */
  readonly textHash: string
}

export interface EvaluatedPrqNode {
  readonly id: string
  readonly title: string
  readonly file: string
  readonly draftState: string
  readonly aiReason?: string
  /** The vision statements this product requirement names — the upward link. */
  readonly visions: readonly string[]
  readonly epics: readonly EvaluatedEpicNode[]
  /** Use cases linked directly to this PRQ without an epic. */
  readonly directUcs: readonly EvaluatedUcNode[]
  readonly references: readonly FileHashEntry[]
  readonly rollup: HealthRollup
  /** The requirement review of this product requirement — the human one and the agentic one, apart. */
  readonly requirementReview: RequirementReviewView
  /** The newest Layer 2 semantic audit covering this product requirement, when one exists (SRQ-REQ-008). */
  readonly semanticAudit?: ReqoncileSrqAudit
  /** Displayed agentic state (`aligned`, `drifted`, `outdated`, or `not-audited`) with last confidence (SRQ-REQ-008). */
  readonly agenticState: AgenticAuditSummary
  /** The requests of `rattorney` that are working on this question right now. */
  readonly activeRequests?: readonly RattorneyWipRequest[]
  /** The stable content hash of the text of the page. */
  readonly contentHash: string
  /** The hash of the id and the wording of the page alone (`requirement-text.ts`). */
  readonly textHash: string
}

/**
 * A vision statement of a project, as the report shows it.
 *
 * It sits above the product requirements: it names the product requirements that belong
 * to it, and every one of them names it back.
 */
export interface EvaluatedVisionNode {
  readonly id: string
  readonly title: string
  readonly file: string
  readonly draftState: string
  readonly verifiedDate: string
  /** The product requirements that name this vision statement. */
  readonly prqs: readonly EvaluatedPrqNode[]
  readonly references: readonly FileHashEntry[]
  /** The health of the requirements under this vision statement, rolled up. */
  readonly rollup: HealthRollup
  /** The stable content hash of the text of the page. */
  readonly contentHash: string
}
