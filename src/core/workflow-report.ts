/**
 * System-level evaluation of declared multi-kind workflow specifications (SRQ-REQ-097).
 *
 * Mirrors `element-report.ts`: stays silent on projects without `paths.workflows`, emits
 * strictly report-only `AlignmentFinding`s (SRQ-REQ-011), validates `ui` sections against
 * sibling `DESIGN.md` Moments/back-links while keeping non-`ui` sections (`agent`, `dev`,
 * `ops`, `cli`, custom) independent of `DESIGN.md`, and validates optional `Connections`
 * and `Map view` entries against live `@cmoniq/cmoniq-map` data.
 */

import type { ConnectionData } from "@cmoniq/cmoniq-config"
import { existsSync } from "node:fs"
import type { AlignmentFinding } from "./findings.js"
import type { SystemManifest } from "./manifest-types.js"
import {
  createWorkflowMapContext,
  evaluateWorkflowMapLinks,
  type WorkflowMapContext,
} from "./workflow-map.js"
import { checkWorkflowSteps, indexWorkflowSteps, type WorkflowStepIndex } from "./workflow-step-commands.js"
import type { EvaluatedWorkflowNode, ParsedWorkflowSection } from "./workflow-types.js"
import {
  collectDesignMoments,
  designLinksToWorkflowFile,
  parseWorkflowFile,
  resolveDesignDocForWorkflow,
  validateWorkflowProofs,
  workflowBasename,
} from "./workflows.js"

/** Inputs required to evaluate all workflows declared by one project manifest. */
export interface EvaluateWorkflowsInput {
  readonly manifest: SystemManifest
  /** All requirement IDs defined in this project (`VIS`, `PRQ`, `EPI`, `UC`, `SRQ`). */
  readonly definedSpecIds: ReadonlySet<string>
  /** Optional workspace-wide map from requirement ID to owning project ID for cross-project `Traces to:` validation. */
  readonly workspaceSpecOwners?: ReadonlyMap<string, string>
  /** The steps of every workflow of the workspace, for pointers to another project (SRQ-REQ-099). */
  readonly workspaceWorkflowSteps?: WorkflowStepIndex
  /** Optional pre-built `@cmoniq/cmoniq-map` context shared across a workspace evaluation. */
  readonly mapContext?: WorkflowMapContext
  /** Optional raw machine `ConnectionData` override (used by tests or single-system calls). */
  readonly connectionData?: ConnectionData
  /** Skip proof-file hashing, DESIGN.md checks, and live map checks in lightweight Requirements-layer runs. */
  readonly lightweight?: boolean
}

/** Cross-project workflow lookup maps keyed by target project's `SRQ-*` / `UC-*` IDs. */
export interface CrossProjectWorkflowIndex {
  readonly workflowsBySrq: ReadonlyMap<string, readonly EvaluatedWorkflowNode[]>
  readonly workflowsByUc: ReadonlyMap<string, readonly EvaluatedWorkflowNode[]>
}

/** Evaluated workflows, findings, and per-UC / per-SRQ reverse indexes. */
export interface EvaluatedWorkflowsResult {
  readonly workflows: readonly EvaluatedWorkflowNode[]
  readonly findings: readonly AlignmentFinding[]
  readonly workflowsBySrq: ReadonlyMap<string, readonly EvaluatedWorkflowNode[]>
  readonly workflowsByUc: ReadonlyMap<string, readonly EvaluatedWorkflowNode[]>
  /** Permitted cross-project workflows grouped by target project ID (declared in `manifest.dependencies`). */
  readonly crossProjectByTarget: ReadonlyMap<string, CrossProjectWorkflowIndex>
}

/**
 * Evaluate all workflow files declared in `manifest.paths.workflows`.
 *
 * Returns empty results with zero I/O when `manifest.paths.workflows` is empty, and without a finding
 * per file when the project folder does not exist (the report marks that project as missing).
 */
export function evaluateSystemWorkflows(input: EvaluateWorkflowsInput): EvaluatedWorkflowsResult {
  const { manifest, definedSpecIds, workspaceSpecOwners } = input
  const workflowFiles = manifest.paths.workflows
  if (!workflowFiles || workflowFiles.length === 0 || !existsSync(manifest.rootDir)) {
    return {
      workflows: [],
      findings: [],
      workflowsBySrq: new Map(),
      workflowsByUc: new Map(),
      crossProjectByTarget: new Map(),
    }
  }

  const findings: AlignmentFinding[] = []
  const parsedSections: Array<{
    readonly section: ParsedWorkflowSection
    readonly docRel: string
    readonly designAbs: string
    readonly designRel: string
  }> = []
  const seenGlobalIds = new Set<string>()
  const designMomentsCache = new Map<string, ReadonlySet<string> | undefined>()
  const checkedDesignBacklink = new Set<string>()

  const getDesignMoments = (designAbs: string): ReadonlySet<string> | undefined => {
    if (!designMomentsCache.has(designAbs)) {
      designMomentsCache.set(designAbs, collectDesignMoments(designAbs))
    }
    return designMomentsCache.get(designAbs)
  }

  for (const relWorkflowPath of workflowFiles) {
    const doc = parseWorkflowFile(manifest.rootDir, relWorkflowPath)
    findings.push(...doc.findings)
    if (!doc.exists) continue

    const designRef = resolveDesignDocForWorkflow(manifest.rootDir, doc.file, manifest.paths.design)
    let hasUiSection = false

    for (const section of doc.sections) {
      if (seenGlobalIds.has(section.id)) {
        findings.push({
          severity: "warning",
          kind: "duplicate-id",
          nodeId: section.id,
          path: doc.file,
          message: `${doc.file}:${section.startLine}: duplicate workflow ID ${section.id} across project workflow files`,
        })
        continue
      }
      seenGlobalIds.add(section.id)
      if (section.kind === "ui") hasUiSection = true
      parsedSections.push({
        section,
        docRel: doc.file,
        designAbs: designRef.absPath,
        designRel: designRef.relPath,
      })
    }

    if (!input.lightweight && hasUiSection && existsSync(designRef.absPath)) {
      const linkKey = `${designRef.absPath}|${doc.file}`
      if (!checkedDesignBacklink.has(linkKey)) {
        checkedDesignBacklink.add(linkKey)
        if (!designLinksToWorkflowFile(designRef.absPath, doc.file)) {
          findings.push({
            severity: "warning",
            kind: "workflow-contract",
            path: designRef.relPath,
            message: `${designRef.relPath}: sibling DESIGN.md does not link to ${workflowBasename(doc.file)}`,
          })
        }
      }
    }
  }

  const needsMapContext =
    !input.lightweight &&
    parsedSections.some(({ section }) => section.connections.length > 0 || section.mapView !== undefined)
  const mapContext = needsMapContext
    ? (input.mapContext ?? createWorkflowMapContext(input.connectionData))
    : undefined

  const knownSteps = input.workspaceWorkflowSteps ?? indexWorkflowSteps(parsedSections.map(({ section }) => section))
  const declaredDependencyTargets = new Set(manifest.dependencies.map((dep) => dep.target))
  const evaluated: EvaluatedWorkflowNode[] = []
  const workflowsBySrq = new Map<string, EvaluatedWorkflowNode[]>()
  const workflowsByUc = new Map<string, EvaluatedWorkflowNode[]>()
  const crossProjectAccum = new Map<
    string,
    { readonly workflowsBySrq: Map<string, EvaluatedWorkflowNode[]>; readonly workflowsByUc: Map<string, EvaluatedWorkflowNode[]> }
  >()

  for (const { section, docRel, designAbs } of parsedSections) {
    const startFindingsCount = findings.length
    const permittedCrossTraces: Array<{ readonly reqId: string; readonly targetProject: string }> = []

    if (manifest.prefix && section.prefix !== manifest.prefix) {
      findings.push({
        severity: "warning",
        kind: "workflow-contract",
        nodeId: section.id,
        path: docRel,
        message: `${section.id}: workflow prefix "${section.prefix}" does not match project prefix "${manifest.prefix}"`,
      })
    }

    for (const reqId of section.tracesTo) {
      if (definedSpecIds.has(reqId)) continue
      if (workspaceSpecOwners !== undefined) {
        const ownerProject = workspaceSpecOwners.get(reqId)
        if (ownerProject && ownerProject !== manifest.id) {
          if (declaredDependencyTargets.has(ownerProject)) {
            permittedCrossTraces.push({ reqId, targetProject: ownerProject })
          } else {
            findings.push({
              severity: "warning",
              kind: "undeclared-workflow-dependency",
              nodeId: section.id,
              path: docRel,
              message: `${section.id}: Traces to "${reqId}" owned by "${ownerProject}", which is not declared in "${manifest.id}" dependencies (add { "target": "${ownerProject}" } to dependencies or remove the trace)`,
            })
          }
          continue
        }
        findings.push({
          severity: "warning",
          kind: "unknown-workflow-trace",
          nodeId: section.id,
          path: docRel,
          message: `${section.id}: Traces to unknown requirement ID "${reqId}" not found in workspace .specify/`,
        })
        continue
      }
      findings.push({
        severity: "warning",
        kind: "unknown-workflow-trace",
        nodeId: section.id,
        path: docRel,
        message: `${section.id}: Traces to unknown requirement ID "${reqId}" not found in project .specify/`,
      })
    }

    findings.push(...checkWorkflowSteps(section, docRel, knownSteps))

    if (!input.lightweight && section.kind === "ui") {
      const designMoments = getDesignMoments(designAbs)
      if (designMoments !== undefined) {
        const known = [...designMoments].sort().join(", ")
        for (const moment of section.moments) {
          if (!designMoments.has(moment)) {
            findings.push({
              severity: "warning",
              kind: "workflow-contract",
              nodeId: section.id,
              path: docRel,
              message: `${section.id}: Breadboard cites unknown Moment "${moment}" not in DESIGN.md (known: ${known})`,
            })
          }
        }
      }
    }

    const proofs = input.lightweight
      ? []
      : validateWorkflowProofs(manifest.rootDir, section, findings)
    const mapResult = mapContext
      ? evaluateWorkflowMapLinks(section, mapContext, findings)
      : {}

    const hadParserFinding = findings
      .slice(0, startFindingsCount)
      .some((f) => f.nodeId === section.id)
    const hadNewFinding = findings
      .slice(startFindingsCount)
      .some((f) => f.nodeId === section.id)

    const node: EvaluatedWorkflowNode = {
      id: section.id,
      project: manifest.id,
      prefix: section.prefix,
      title: section.title,
      kind: section.kind,
      file: section.file,
      startLine: section.startLine,
      endLine: section.endLine,
      workflowHash: section.workflowHash,
      tracesTo: section.tracesTo,
      actorSurfaces: section.actorSurfaces,
      trigger: section.trigger,
      interactionBudget: section.interactionBudget,
      successCriterion: section.successCriterion,
      proofs,
      connections: section.connections,
      ...(mapResult.connectionStates ? { connectionStates: mapResult.connectionStates } : {}),
      ...(section.mapView ? { mapView: section.mapView } : {}),
      ...(mapResult.mapViewStatus ? { mapViewStatus: mapResult.mapViewStatus } : {}),
      steps: section.steps,
      moments: section.moments,
      recoveryBranches: section.recoveryBranches,
      hasStatechart: section.hasStatechart,
      valid: !hadParserFinding && !hadNewFinding,
    }
    evaluated.push(node)

    for (const reqId of section.tracesTo) {
      if (!definedSpecIds.has(reqId)) continue
      if (reqId.startsWith("SRQ-")) {
        const list = workflowsBySrq.get(reqId) ?? []
        list.push(node)
        workflowsBySrq.set(reqId, list)
      } else if (reqId.startsWith("UC-")) {
        const list = workflowsByUc.get(reqId) ?? []
        list.push(node)
        workflowsByUc.set(reqId, list)
      }
    }

    for (const { reqId, targetProject } of permittedCrossTraces) {
      if (!reqId.startsWith("SRQ-") && !reqId.startsWith("UC-")) continue
      let targetBucket = crossProjectAccum.get(targetProject)
      if (!targetBucket) {
        targetBucket = { workflowsBySrq: new Map(), workflowsByUc: new Map() }
        crossProjectAccum.set(targetProject, targetBucket)
      }
      const targetMap = reqId.startsWith("SRQ-") ? targetBucket.workflowsBySrq : targetBucket.workflowsByUc
      const list = targetMap.get(reqId) ?? []
      if (!list.some((existing) => existing.id === node.id)) list.push(node)
      targetMap.set(reqId, list)
    }
  }

  return {
    workflows: evaluated,
    findings,
    workflowsBySrq,
    workflowsByUc,
    crossProjectByTarget: crossProjectAccum,
  }
}
