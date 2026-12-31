/**
 * The alignment of one requirement.
 *
 * The judgement of one requirement is one thing, and it needs the hashes of the files it
 * links to, the semantic audit of the service and the review of a human. It lives in a
 * module of its own, so that the report of a project stays a report and not a judgement
 * of every requirement.
 */

import { existsSync } from "node:fs"
import { resolve } from "node:path"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { LatestVersionTestReports } from "../records/version-view.js"
import { srqStatusFromTestReport } from "./system-version.js"
import type { FileHashEntry, ParsedArtefact, ParsedSrq } from "./artefact-types.js"
import type { EvaluatedSrqNode } from "./evaluated-nodes.js"
import type { AlignmentFinding } from "./findings.js"
import type { SrqTestStatus, TestClass, TestResultFile } from "./functional-test-types.js"
import { hashReferenceFiles, hashRelativeFiles, hashSrqDefinition, hashSrqTerms } from "./hash.js"
import { hashRequirementText } from "./requirement-text.js"
import type { SrqLinkIndexEntry } from "./link-index.js"
import type { SystemManifest } from "./manifest-types.js"
import { UNBUILT_DOC_STATES, VALID_DOC_STATES } from "./parser.js"
import { agenticAuditSummaryFrom } from "./audit-freshness.js"
import { getRecordsLookupIndex } from "./records-index.js"
import { auditState, type AuditChanges } from "./records-state.js"
import type { RattorneyWipRequest } from "./rattorney-types.js"
import { alignmentReviewState, requirementReviewView } from "./review-states.js"
import type { AlignmentState, RequirementDocState } from "./review-types.js"
import type { EvaluatedWorkflowNode } from "./workflow-types.js"
import { combineWorkflowHashes } from "./workflows.js"

/**
 * The groups of files that changed since the last audit, as the reason names them.
 */
function changedGroups(changes: AuditChanges): string[] {
  const groups: string[] = []
  if (changes.requirement) groups.push("SRQ")
  if (changes.implementation) groups.push("IMPL")
  if (changes.tests) groups.push("TEST")
  if (changes.documentation) groups.push("DOC")
  if (changes.references) groups.push("REF")
  if (changes.workflows) groups.push("WF")
  if (changes.chain) groups.push("CHAIN")
  if (changes.testResults) groups.push("TEST_RESULT")
  return groups
}

/** What the judgement of one requirement needs to know. */
export interface SrqEvaluationInput {
  readonly manifest: SystemManifest
  readonly raw: ParsedSrq
  /** The links the manifest declares for this requirement. */
  readonly declared: SrqLinkIndexEntry
  /** The use cases of the project, so that a link to an unknown one can be named. */
  readonly ucs: ReadonlyMap<string, ParsedArtefact>
  readonly testResults?: TestResultFile
  /** Latest version-bound unit and deployment test reports for the displayed system version (SRQ-REQ-057). */
  readonly versionTestReports?: LatestVersionTestReports
  /** True when the caller explicitly selected a specific system version (suppressing unrelated local file fallback). */
  readonly explicitVersionSelected?: boolean
  readonly records?: WorkspaceRecords
  /** Accepted current hashes for upstream chain nodes (`VIS`, `PRQ`, `EPI`, `UC`) above this SRQ (SRQ-REQ-006). */
  readonly chainNodeHashes?: ReadonlyMap<string, readonly string[]>
  /** Workflows (`WF-*`) tracing to this SRQ (SRQ-REQ-097). */
  readonly workflows?: readonly EvaluatedWorkflowNode[]
  /** Optional per-project file hash cache avoiding repeated disk reads across linked SRQs. */
  readonly fileHashCache?: Map<string, FileHashEntry>
  /** When true, skip content SHA-256 reads on unaudited/unreviewed SRQs while keeping identical verdicts. */
  readonly lightweight?: boolean
  readonly wipRequests: readonly RattorneyWipRequest[]
}

function checkRelativeFilesExist(
  rootDir: string,
  paths: readonly string[],
  hashCache?: Map<string, FileHashEntry>,
): { readonly entries: FileHashEntry[]; readonly combinedHash: string } {
  const entries = paths.map((p) => {
    const cached = hashCache?.get(p)
    if (cached) return cached
    return { path: p, exists: existsSync(resolve(rootDir, p)) }
  })
  return { entries, combinedHash: "" }
}

/** The judgement of one requirement, with the findings it produced. */
export interface SrqEvaluation {
  readonly node: EvaluatedSrqNode
  readonly findings: readonly AlignmentFinding[]
  /** The code files this requirement claims. */
  readonly claimedImplPaths: readonly string[]
}

/**
 * Judge one requirement against the files it links to.
 *
 * The judgement never throws on a broken link or a stale hash: it reports every finding
 * truthfully and states the state the evidence supports.
 */
export function evaluateSrq(input: SrqEvaluationInput): SrqEvaluation {
  const { manifest, raw, declared, ucs, testResults, versionTestReports, explicitVersionSelected, records, chainNodeHashes, workflows = [], fileHashCache, lightweight, wipRequests } = input
  const findings: AlignmentFinding[] = []

  if (!VALID_DOC_STATES.has(raw.docState as RequirementDocState)) {
    findings.push({ severity: "warning", kind: "invalid-state", nodeId: raw.id, path: raw.file, message: `${raw.id}: unknown state "${raw.docState}"` })
  }
  if (!raw.verification.trim()) {
    findings.push({ severity: "warning", kind: "empty-verification", nodeId: raw.id, path: raw.file, message: `${raw.id}: empty verification clause` })
  }
  if (raw.serves.length === 0) {
    findings.push({ severity: "warning", kind: "orphan-srq", nodeId: raw.id, path: raw.file, message: `${raw.id}: serves no use case` })
  }
  for (const ucId of raw.serves) {
    if (!ucs.has(ucId)) {
      findings.push({ severity: "warning", kind: "unknown-uc", nodeId: raw.id, path: raw.file, message: `${raw.id}: serves unknown use case ${ucId}` })
    }
  }

  // Exclude the defining system-requirements file from linked docs: row text and `## Terms`
  // are already hashed per SRQ via `srqHash` (SRQ-REQ-006).
  const docPaths = declared.docs.filter((docPath) => docPath !== raw.file)

  const recordsIndex = records?.available ? getRecordsLookupIndex(records) : undefined
  const needsContentHashes =
    !lightweight ||
    Boolean(
      recordsIndex &&
        (recordsIndex.auditsCoveringSrq(manifest.id, raw.id).length > 0 ||
          recordsIndex.alignmentReviewsBySrq.has(raw.id)),
    )
  const srqHash = hashSrqDefinition(raw)
  const implHashed = needsContentHashes
    ? hashRelativeFiles(manifest.rootDir, declared.impl, fileHashCache)
    : checkRelativeFilesExist(manifest.rootDir, declared.impl, fileHashCache)
  const testHashed = needsContentHashes
    ? hashRelativeFiles(manifest.rootDir, declared.tests, fileHashCache)
    : checkRelativeFilesExist(manifest.rootDir, declared.tests, fileHashCache)
  // The linked test artefacts carry their class: the report says which proof is the
  // code proof and which one needs the running board.
  const classedTestEntries = testHashed.entries.map((e) => {
    const cls = declared.testClasses.get(e.path)
    return cls ? { ...e, class: cls } : e
  })
  const docHashed = needsContentHashes
    ? hashRelativeFiles(manifest.rootDir, docPaths, fileHashCache)
    : checkRelativeFilesExist(manifest.rootDir, docPaths, fileHashCache)
  const referenceHashed =
    raw.references.length > 0
      ? hashReferenceFiles(manifest.rootDir, raw.references)
      : { entries: [] as FileHashEntry[], combinedHash: "", escaped: [] as string[] }
  const escapedReferences = new Set(referenceHashed.escaped)

  // The functional proof of this requirement. Version-bound unit and deployment test
  // reports apply when present (or when a specific system version was chosen); otherwise
  // fall back to the local test result file where a per-SRQ case wins over the whole run.
  const hasUnitLinks = declared.tests.some((p) => declared.testClasses.get(p) !== "deployment_test")
  const hasDeploymentLinks = declared.tests.some((p) => declared.testClasses.get(p) === "deployment_test")
  const hasVersionReports = Boolean(versionTestReports?.unit || versionTestReports?.deployment)
  let testStatus: SrqTestStatus = "unknown"
  let unitTestStatus: SrqTestStatus = "unknown"
  let deploymentTestStatus: SrqTestStatus = "unknown"
  let testClass: TestClass | undefined = undefined
  if (hasVersionReports || explicitVersionSelected) {
    unitTestStatus = srqStatusFromTestReport(versionTestReports?.unit, raw.id, hasUnitLinks)
    deploymentTestStatus = srqStatusFromTestReport(versionTestReports?.deployment, raw.id, hasDeploymentLinks)
    if (unitTestStatus === "failed" || deploymentTestStatus === "failed") {
      testStatus = "failed"
    } else if (unitTestStatus === "passed" || deploymentTestStatus === "passed") {
      testStatus = "passed"
    }
    if (deploymentTestStatus !== "unknown" && unitTestStatus === "unknown") {
      testClass = "deployment_test"
    } else if (unitTestStatus !== "unknown") {
      testClass = "unit_test"
    }
  } else {
    const caseResult = testResults?.cases.find((c) => c.srq === raw.id)
    if (caseResult) {
      testStatus = caseResult.status
      testClass = caseResult.class
    } else if (testResults && declared.tests.length > 0) {
      testStatus = testResults.status === "passed" ? "passed" : "failed"
      testClass = testResults.class
    }
    if (testStatus !== "unknown") {
      if (testClass === "deployment_test") deploymentTestStatus = testStatus
      else unitTestStatus = testStatus
    }
  }

  // Layer 2: the semantic audit, as the service holds it. It speaks about the files,
  // upstream chain nodes, and test results it looked at, so an audit of yesterday says
  // nothing about the code or tests of today — freshness decides whether the verdict still applies.
  const semanticAudit = auditState(
    records,
    raw.id,
    {
      systemId: manifest.id,
      srqHash,
      wording: raw.requirement,
      termsHash: hashSrqTerms(raw.terms),
      impl: implHashed.entries,
      tests: testHashed.entries,
      docs: docHashed.entries,
      references: referenceHashed.entries,
      ...(workflows.length > 0
        ? { workflows: workflows.map((wf) => ({ id: wf.id, workflowHash: wf.workflowHash })) }
        : {}),
      ...(chainNodeHashes ? { chainNodeHashes } : {}),
      ...(testResults
        ? {
            localTestResult: {
              status: testStatus,
              ...(testResults.generatedAt ? { generatedAt: testResults.generatedAt } : {}),
            },
          }
        : {}),
    },
    manifest.id,
  )
  const agenticState = agenticAuditSummaryFrom(semanticAudit)
  const layer2Aligned = semanticAudit?.matchesCurrentHashes === true && semanticAudit.verdict === "aligned"
  const layer2Drifted = semanticAudit?.matchesCurrentHashes === true && semanticAudit.verdict === "drifted"

  const claimedImplPaths: string[] = []
  for (const f of implHashed.entries) {
    claimedImplPaths.push(f.path)
    if (!f.exists) {
      findings.push({ severity: "incident", kind: "broken-link", nodeId: raw.id, path: f.path, message: `${raw.id}: linked IMPL missing: ${f.path}` })
    }
  }
  for (const f of [...testHashed.entries, ...docHashed.entries]) {
    if (!f.exists) {
      findings.push({ severity: "incident", kind: "broken-link", nodeId: raw.id, path: f.path, message: `${raw.id}: linked TEST/DOC missing: ${f.path}` })
    }
  }
  for (const f of referenceHashed.entries) {
    if (!f.exists) {
      const reason = escapedReferences.has(f.path)
        ? `normative reference escapes project root: ${f.path}`
        : `normative reference missing or unreadable: ${f.path}`
      findings.push({ severity: "incident", kind: "broken-link", nodeId: raw.id, path: f.path, message: `${raw.id}: ${reason}` })
    }
  }

  // The two reviews of this requirement, as the service holds them. The service is the
  // only place a review lives; without it the state is "unavailable", never "unreviewed"
  // — a service that cannot answer must not look like an empty one.
  const alignmentReview = alignmentReviewState(
    records,
    raw.id,
    {
      srqHash,
      implHash: implHashed.combinedHash,
      testHash: testHashed.combinedHash,
      docHash: docHashed.combinedHash,
    },
    semanticAudit,
    manifest.id,
  )
  const requirementReview = requirementReviewView(records, raw.id, srqHash, manifest.id)

  // The provenance of the requirement: an AI drafted it and no current human requirement
  // review has accepted it yet (SRQ-REQ-015). Metadata, not an alignment state — the
  // requirement still gets a truthful state below.
  const isAiAuthored = raw.docState === "ai-generated" || raw.draftState === "ai-generated"
  const isAiDraft =
    isAiAuthored && !(requirementReview.human === "accepted" && !requirementReview.stale)

  const staleReasons: string[] = []
  let unalignedChangeIncident = false
  const hasBroken = [
    ...implHashed.entries,
    ...testHashed.entries,
    ...docHashed.entries,
    ...referenceHashed.entries,
  ].some((e) => !e.exists)

  let alignmentState: AlignmentState
  if (testStatus === "failed") {
    // A red functional test is the executable proof that the behaviour is not there.
    // The requirement can therefore never be reported as aligned.
    alignmentState = "drifted"
    if (semanticAudit && !semanticAudit.matchesCurrentHashes) {
      const changed = changedGroups(semanticAudit.changes)
      staleReasons.push(`semantic audit outdated (${changed.join(", ") || "files changed"})`)
    }
    findings.push({
      severity: "incident",
      kind: "test-failed",
      nodeId: raw.id,
      message: `${raw.id}: functional test failed — ${testResults?.command ?? "the configured test command"}`,
    })
  } else if (raw.docState === "violated" || hasBroken || layer2Drifted) {
    alignmentState = "drifted"
    // Layer 2 drift is a statement about the files of today, so it is an incident of its
    // own — the deterministic checks above keep their precedence over it.
    if (layer2Drifted) {
      const auditLabel = semanticAudit?.kind === "session-audit" ? "session-audit" : "reqoncile"
      findings.push({ severity: "incident", kind: "drifted", nodeId: raw.id, message: `${raw.id}: semantic audit (${auditLabel}) reported drift (${semanticAudit?.reasoning || "no details"})` })
    }
  } else if (UNBUILT_DOC_STATES.has(raw.docState)) {
    alignmentState = "unimplemented"
  } else if (raw.docState === "declined") {
    alignmentState = "aligned"
  } else {
    // The baseline of the agentic state is the semantic audit — never the review of a
    // human. A review is the decision of the developer; it says nothing about the files
    // of today.
    if (!semanticAudit) {
      // Nothing audited this requirement: the engine says so instead of pretending
      // that it is aligned.
      staleReasons.push("never audited")
    } else {
      const changes = semanticAudit.changes
      if (changes.implementationAlone) {
        unalignedChangeIncident = true
        findings.push({
          severity: "incident",
          kind: "unaligned-change",
          nodeId: raw.id,
          message: `${raw.id}: IMPL changed since the last audit without updating SRQ or DOC`,
        })
      }

      // An outdated audit is not a verdict about the files of today: it only says that
      // something changed since it was made.
      if (!semanticAudit.matchesCurrentHashes) {
        const changed = changedGroups(changes)
        staleReasons.push(`semantic audit outdated (${changed.join(", ") || "files changed"})`)
      }
    }

    if (layer2Aligned) {
      // The semantic verdict of `reqoncile` is about the files of today and settles the
      // requirement; the human review stays what it is — unreviewed.
      alignmentState = "aligned"
    } else if (staleReasons.length > 0) {
      alignmentState = "stale"
      findings.push({ severity: "info", kind: "stale", nodeId: raw.id, message: `${raw.id}: stale (${staleReasons.join(", ")})` })
    } else {
      alignmentState = "aligned"
    }
  }

  // The requests that are working on this requirement right now.
  const srqWip = wipRequests.filter((r) => r.srqs.includes(raw.id))

  return {
    node: {
      id: raw.id,
      requirement: raw.requirement,
      verification: raw.verification,
      serves: raw.serves,
      docState: raw.docState,
      draftState: raw.draftState,
      ...(raw.aiReason ? { aiReason: raw.aiReason } : {}),
      alignmentState,
      isAiDraft,
      requirementReview,
      alignmentReview,
      staleReasons,
      unalignedChangeIncident,
      testStatus,
      unitTestStatus,
      deploymentTestStatus,
      ...(testClass ? { testClass } : {}),
      area: raw.area,
      file: raw.file,
      srqHash,
      textHash: hashRequirementText(raw.id, raw.requirement),
      implHash: implHashed.combinedHash,
      testHash: testHashed.combinedHash,
      docHash: docHashed.combinedHash,
      referenceHash: referenceHashed.combinedHash,
      ...(workflows.length > 0 ? { workflowHash: combineWorkflowHashes(workflows) } : {}),
      impl: implHashed.entries,
      tests: classedTestEntries,
      docs: docHashed.entries,
      references: referenceHashed.entries,
      ...(workflows.length > 0 ? { workflows: workflows.map((wf) => wf.id) } : {}),
      ...(semanticAudit ? { semanticAudit } : {}),
      agenticState,
      ...(srqWip.length ? { activeRequests: srqWip } : {}),
    },
    findings,
    claimedImplPaths,
  }
}
