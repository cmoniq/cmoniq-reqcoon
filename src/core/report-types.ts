/**
 * The report of a project and of a workspace.
 *
 * The types live in a module of their own, because the types of the cockpit are many and
 * a file of them grows; `types.ts` re-exports them, so that every module that reads the
 * types of the cockpit keeps one import.
 */

import type { ConnectionPlace } from "@cmoniq/cmoniq-map"
import type { DiscoveredElementRow } from "./element-types.js"
import type { EvaluatedEpicNode, EvaluatedPrqNode, EvaluatedSrqNode, EvaluatedUcNode, EvaluatedVisionNode } from "./evaluated-nodes.js"
import type { AlignmentFinding } from "./findings.js"
import type { JudgedRelease, TestRunStatus } from "./functional-test-types.js"
import type { ProjectInstructionSetReport, WorkspaceInstructionsReport } from "./instruction-types.js"
import type { ProjectMode, SystemColour, SystemDependencyDeclaration } from "./manifest-types.js"
import type { ProjectMapConnectionsReport } from "./map-connections.js"
import type { SystemRattorneyReport } from "./rattorney-types.js"
import type { SystemReqoncileReport } from "./reqoncile-types.js"
import type { HealthRollup } from "./rollup.js"
import type { WorkspaceOntologyView } from "./ontology.js"
import type { EvaluatedWorkflowNode } from "./workflow-types.js"
import type {
  SystemVersionBindings,
  SystemVersionOption,
  SystemVersionTestResults,
  SystemVersionView,
} from "./system-version.js"

export interface ReverseImplRow {
  readonly path: string
  readonly exists: boolean
  readonly srqs: readonly string[]
  readonly orphan: boolean
}

export interface SystemAlignmentReport {
  readonly id: string
  readonly name: string
  readonly prefix: string
  readonly mode: ProjectMode
  readonly colour: SystemColour
  readonly description: string
  readonly docsUrl?: string
  readonly rootDir: string
  readonly manifestPath: string
  readonly missing?: boolean; readonly missingReason?: string; readonly generatedAt: string
  /** Functional test state of the whole system, as of the last recorded run. */
  readonly testStatus: TestRunStatus | "not-run" | "not-configured"
  /** Latest unit and deployment test results for the displayed system version (SRQ-REQ-057). */
  readonly testResultsByKind: SystemVersionTestResults
  /** The release of the workspace this report judged, when the copy names one. */
  readonly release?: JudgedRelease
  /** The version of the system, as the service of the records holds it. */
  readonly systemVersion?: SystemVersionView
  /** All selectable system versions stored for this system, newest first (SRQ-REQ-057). */
  readonly availableVersions?: readonly SystemVersionOption[]
  /** Audit reports, test reports, and release notes strictly bound to `systemVersion` (SRQ-REQ-065). */
  readonly versionBindings?: SystemVersionBindings
  readonly rollup: HealthRollup
  readonly prqs: readonly EvaluatedPrqNode[]
  /** The vision statements of the project, with the product requirements that name them. */
  readonly visions: readonly EvaluatedVisionNode[]
  /** Any UCs not attached to a PRQ (still visible in the tree!). */
  readonly unattachedUcs: readonly EvaluatedUcNode[]
  /** Flat SRQ list for search & filtering. */
  readonly srqs: readonly EvaluatedSrqNode[]
  /** Reverse coverage view: IMPL file -> claiming SRQs. */
  readonly reverseImpl: readonly ReverseImplRow[]
  /** The declared elements of the project (`[[coverage.elements]]`) with their claim state. */
  readonly elements?: readonly DiscoveredElementRow[]
  /** Multi-kind anticipated workflows declared via `paths.workflows` (SRQ-REQ-097). */
  readonly workflows?: readonly EvaluatedWorkflowNode[]
  readonly dependencies: readonly SystemDependencyDeclaration[]
  /** Connections and shared libraries from the shared interface map with machine-local `place` (SRQ-REQ-007, SRQ-REQ-096). */
  readonly mapConnections?: ProjectMapConnectionsReport
  readonly findings: readonly AlignmentFinding[]
  /** The project handbook of `rizzstructions` that belongs to this project, if connected. */
  readonly instructionSet?: ProjectInstructionSetReport
  /** The Layer 2 audits and tasks of `reqoncile`, if the workspace is connected to it. */
  readonly reqoncile?: SystemReqoncileReport
  /** The ongoing work of `rattorney`, if the workspace is connected to it. */
  readonly rattorney?: SystemRattorneyReport
}

export interface WorkspaceAlignmentReport {
  readonly workspaceRoot: string
  readonly generatedAt: string
  /** Combined human-readable name for the active configuration of versions across systems (SRQ-REQ-038). */
  readonly versionConfigurationName?: string
  readonly rollup: HealthRollup
  readonly systems: readonly SystemAlignmentReport[]
  /** The instructions of the workspace itself, when `rizzstructions` is connected. */
  readonly workspaceInstructions?: WorkspaceInstructionsReport
  /** The workspace ontology: its state, its problems, its concepts and its dependencies. */
  readonly ontology: WorkspaceOntologyView
  readonly edges: readonly {
    readonly from: string
    readonly to: string
    readonly kind: string
    readonly place?: ConnectionPlace
    readonly srq?: string
    readonly note?: string
  }[]
}
