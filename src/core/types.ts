/**
 * Core types for `alignment-cockpit` — Pillar 3 (Requirements <-> Features) and
 * Pillar 4 (Specification <-> Implementation).
 *
 * Strictly report-only: never blocks commits. Computes deterministic link graphs,
 * content hashes, staleness, orphan detection, and rolled-up alignment states across
 * interconnected systems.
 *
 * The types live in modules of their own, one concern each, because a file of them
 * grows; this module re-exports them, so that every module that reads the types of the
 * cockpit keeps one import.
 */

export type { DiscoveredElementRow, ElementExtractorSpec } from "./element-types.js"
export type { AlignmentFinding } from "./findings.js"
export type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedSrqNode,
  EvaluatedUcNode,
  EvaluatedVisionNode,
} from "./evaluated-nodes.js"
export type { DocumentedStateRollup, HealthRollup, TestResultRollup } from "./rollup.js"
export type { RattorneyWipRequest, SystemRattorneyReport } from "./rattorney-types.js"
export type {
  AgenticAuditStatus,
  AgenticAuditSummary,
  ReqoncileAuditRecord,
  ReqoncileAuditVerdict,
  ReqoncileDifference,
  ReqoncileSrqAudit,
  SystemReqoncileReport,
} from "./reqoncile-types.js"
export type {
  SystemVersionBindings,
  SystemVersionOption,
  SystemVersionTestResults,
  SystemVersionView,
  VersionTestKindSummary,
} from "./system-version.js"

/** The artefacts as the parser reads them, and the hashes of the linked files. */
export type { FileHashEntry, ParsedArtefact, ParsedSrq, ParsedVision } from "./artefact-types.js"

/** The declaration and the record of the functional proof of a project. */
export type {
  JudgedRelease,
  SrqTestStatus,
  SystemTestCase,
  SystemTestConfig,
  TestCaseResult,
  TestResultFile,
  TestRunStatus,
} from "./functional-test-types.js"
export { TEST_CLASSES } from "./functional-test-types.js"
export type { TestClass } from "./functional-test-types.js"

/** The project handbook of `rizzstructions` as the report shows it. */
export type {
  DomainInstructionSetReport,
  InstructionScopeReport,
  InstructionSkillEntry,
  ProjectInstructionSetReport,
  WorkspaceGeneralInstructionsReport,
  WorkspaceInstructionsReport,
} from "./instruction-types.js"

/** The declaration of a project: the manifest and the parts it names. */
export type {
  ProjectMode,
  SystemColour,
  SystemDependencyDeclaration,
  SystemLinkDeclaration,
  SystemManifest,
  SystemRizzstructionsConfig,
  SystemScopeConfig,
  WorkspaceRizzstructionsConfig,
} from "./manifest-types.js"

/** The report of a project and of a workspace. */
export type { ReverseImplRow, SystemAlignmentReport, WorkspaceAlignmentReport } from "./report-types.js"

/** Multi-kind anticipated workflow specifications (`WORKFLOWS.md`, SRQ-REQ-097). */
export type {
  EvaluatedWorkflowConnection,
  EvaluatedWorkflowNode,
  GeneralWorkflowStepRow,
  KnownWorkflowKind,
  ParsedWorkflowSection,
  UiWorkflowStepRow,
  WorkflowConnectionRef,
  WorkflowProofEntry,
  WorkflowStepRow,
} from "./workflow-types.js"

/** Map-derived project connections and uncheckable mapped dependencies (SRQ-REQ-007, SRQ-REQ-096). */
export type {
  NotCheckableMappedDependency,
  ProjectMapConnection,
  ProjectMapConnectionsReport,
  ProjectMapLibrary,
  ResolvedWorkspaceConnectionMap,
} from "./map-connections.js"

/** The documented state of a requirement and the review of a human. */
export type { AlignmentState, HumanReviewRecord, HumanReviewStatus, RequirementDocState } from "./review-types.js"
