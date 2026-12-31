/**
 * The strictly read-only bridge of reqcoon.
 *
 * The bridge answers from the records of the service of reqcoon and from nowhere else: a
 * project that is not on the allowlist never gets into an answer.
 */
import { hashRequirementText, wordingOfSnapshotText } from "../core/requirement-text.js"
import { projectState } from "./records-project.js"
import { resolveBridgeStatesWithWorkflows } from "./records-workflows.js"
import { buildReqcoonNodeUiLink } from "./tool-ui-link.js"
import type { BridgeOptions } from "./bridge-options.js"
import {
  fileKindOf,
  gapsLimitOf,
  GAP_FILTERS,
  searchLimitOf,
  showFileKindOf,
  type FileKind,
  type ShowFileKind,
} from "./bridge-arguments.js"
import {
  assertProjectAllowed,
  BridgeAccessError,
  resolveAllowedProjectSet,
} from "./bridge-access.js"
import { noIdsRefusal, unknownFilterRefusal } from "./bridge-refusals.js"
import {
  claimsFile,
  countOf,
  gapState,
  matchesGapFilter,
  matchesQuery,
  overallDriftState,
  projectsOf,
  reviewStatus,
  stateOf,
  type CheckDriftResult,
  type DriftDifference,
  type DriftProjectEntry,
  type GapEntry,
  type GapFilter,
  type GapState,
  type ListGapsResult,
  type ProjectSummaryEntry,
  type ProjectSummaryResult,
  type RecordsSearchHit,
  type RecordsSearchResult,
  type RecordsShowEntry,
  type RecordsShowResult,
  type RecordsState,
  type RecordsWorkflowShowEntry,
} from "./records-answers.js"

export {
  assertProjectAllowed,
  BridgeAccessError,
  DEFAULT_PERSONAL_PROJECT_ALLOWLIST,
  resolveAllowedProjectSet,
  type BridgeErrorCode,
} from "./bridge-access.js"
export type { BridgeOptions } from "./bridge-options.js"
export {
  FILE_KINDS,
  FILE_KINDS_WITH_ALL,
  GAP_FILTERS,
  LIMIT_DEFAULT_GAPS,
  LIMIT_DEFAULT_SEARCH,
  LIMIT_MAXIMUM_GAPS,
  LIMIT_MAXIMUM_SEARCH,
  LIMIT_MINIMUM,
  type FileKind,
  type ShowFileKind,
} from "./bridge-arguments.js"
export type {
  CheckDriftResult,
  DriftDifference,
  DriftProjectEntry,
  GapEntry,
  GapFilter,
  GapState,
  ListGapsResult,
  ProjectSummaryEntry,
  ProjectSummaryResult,
  RecordsSearchHit,
  RecordsSearchResult,
  RecordsShowEntry,
  RecordsShowResult,
  RecordsState,
} from "./records-answers.js"

/**
 * Read-only operation 1: summarize the allowed projects.
 *
 * The summary names the version of every project, the time of that version, what is
 * outdated and what is missing; a project without a version is named as unknown.
 */
export function reqcoonProjectSummary(options: BridgeOptions, project?: string): ProjectSummaryResult {
  const allowedSet = resolveAllowedProjectSet(options.allowProjects)
  if (project !== undefined) {
    assertProjectAllowed(project, allowedSet)
  }

  const projects = projectsOf(options, allowedSet, project)
  return {
    readOnly: true,
    allowlist: [...allowedSet],
    projects: projects.map((state) => {
      const counts = countOf(state)
      const name = state.version?.name
      return {
        id: state.project,
        ...(name !== undefined ? { name } : {}),
        state: stateOf(state),
        requirements: counts.total,
        aligned: counts.aligned,
        drifted: counts.drifted,
        notAudited: counts.notAudited,
        outdated: counts.outdated,
        reviewOutdated: counts.reviewOutdated,
        testReports: state.testReports.length,
        releaseNotes: state.releaseNotes.length,
      }
    }),
  }
}

/**
 * Read-only operation 2: list the requirements that are not known to be aligned.
 *
 * A requirement is a gap when an audit says that it drifted, when no audit speaks about
 * it, or when the audit or the review of a human does not fit the snapshot any more.
 */
export function reqcoonListGaps(
  options: BridgeOptions,
  params: { readonly project: string; readonly filter?: GapFilter; readonly limit?: number },
): ListGapsResult {
  const allowedSet = resolveAllowedProjectSet(options.allowProjects)
  assertProjectAllowed(params.project, allowedSet)

  const filter: GapFilter = params.filter ?? "all"
  if (!GAP_FILTERS.includes(filter)) {
    throw new BridgeAccessError("INVALID_ARGUMENT", unknownFilterRefusal(String(filter), GAP_FILTERS))
  }

  const limit = gapsLimitOf(params.limit)

  const state = projectState(options.records, params.project)
  const matched = state.requirements
    .map((requirement) => ({ requirement, state: gapState(requirement) }))
    .filter((entry) => matchesGapFilter(entry.requirement, entry.state, filter))
  const sliced = matched.slice(0, limit)

  return {
    readOnly: true,
    project: params.project,
    filter,
    totalGaps: matched.length,
    returned: sliced.length,
    gaps: sliced.map((entry) => {
      const uiLink = buildReqcoonNodeUiLink(params.project, entry.requirement.id, "requirement-gap", options.env)
      return {
        id: entry.requirement.id,
        state: entry.state,
        requirement: entry.requirement.text,
        ...(entry.requirement.audit ? { evidence: entry.requirement.audit.evidence } : {}),
        ...(entry.requirement.audit ? { auditedAt: entry.requirement.audit.auditedAt } : {}),
        outdated: entry.requirement.audit?.outdated ?? false,
        humanReviewStatus: reviewStatus(entry.requirement),
        humanReviewOutdated: entry.requirement.review?.outdated ?? false,
        ...(uiLink ? { uiLink } : {}),
      }
    }),
    state: stateOf(state),
  }
}

/**
 * Read-only operation 3: the differences of the allowed projects.
 *
 * Every difference names the project, the requirement, the evidence and the time of the
 * audit that found it — and whether that audit still speaks about the snapshot.
 */
export function reqcoonCheckDrift(options: BridgeOptions, projects?: readonly string[]): CheckDriftResult {
  const allowedSet = resolveAllowedProjectSet(options.allowProjects)
  let projectHandbook: ReadonlySet<string> = allowedSet

  if (projects !== undefined && projects.length > 0) {
    for (const p of projects) {
      assertProjectAllowed(p, allowedSet)
    }
    projectHandbook = new Set(projects)
  }

  const states = projectsOf(options, allowedSet, undefined, projectHandbook)
  const entries: DriftProjectEntry[] = []
  const differences: DriftDifference[] = []
  let notAudited = 0
  let reviewOutdated = 0

  for (const state of states) {
    const counts = countOf(state)
    notAudited += counts.notAudited
    reviewOutdated += counts.reviewOutdated
    const own: DriftDifference[] = []
    for (const requirement of state.requirements) {
      const audit = requirement.audit
      if (!audit) continue
      for (const difference of audit.differences) {
        const uiLink = buildReqcoonNodeUiLink(state.project, requirement.id, "requirement-drift", options.env)
        own.push({
          project: state.project,
          requirement: requirement.id,
          evidence: difference.evidence,
          nodes: [...difference.nodes],
          auditedAt: audit.auditedAt,
          outdated: audit.outdated,
          ...(uiLink ? { uiLink } : {}),
        })
      }
    }
    differences.push(...own)
    entries.push({
      id: state.project,
      state: stateOf(state),
      requirements: counts.total,
      aligned: counts.aligned,
      drifted: counts.drifted,
      notAudited: counts.notAudited,
      outdated: counts.outdated,
      reviewOutdated: counts.reviewOutdated,
      differences: own.length,
    })
  }

  const overallState = overallDriftState(entries)
  const lines: string[] = [
    `Reqcoon Drift Digest (${entries.length} personal project(s)): overall=${overallState}, differences=${differences.length}` +
      (notAudited > 0 ? `, not audited=${notAudited}` : "") +
      "." +
      (reviewOutdated > 0 ? ` Reviews to refresh: ${reviewOutdated}.` : ""),
  ]
  for (const entry of entries) {
    if (entry.differences === 0 && entry.drifted === 0 && entry.outdated === 0 && entry.notAudited === 0 && entry.reviewOutdated === 0) {
      continue
    }
    lines.push(
      `- ${entry.id}: drifted=${entry.drifted}, differences=${entry.differences}, not audited=${entry.notAudited}` +
        (entry.outdated > 0 ? `, outdated=${entry.outdated}` : "") +
        (entry.reviewOutdated > 0 ? `, review outdated=${entry.reviewOutdated}` : ""),
    )
  }
  if (differences.length === 0) {
    lines.push(
      notAudited > 0
        ? `No differences in existing audits; ${notAudited} requirement(s) are not audited.`
        : "No differences in the audits of the checked projects.",
    )
  }

  return {
    readOnly: true,
    overallState,
    totalIncidents: differences.length,
    projects: entries,
    differences,
    summaryText: lines.join("\n"),
  }
}

/**
 * Read-only operation 4: search the requirements of the allowed projects.
 *
 * The search runs in the text of the snapshot of the service — never in the files of the
 * checkout, and never in a project that is not allowed.
 */
export function reqcoonSearch(
  options: BridgeOptions,
  params: {
    readonly project?: string
    readonly query?: string
    /** The path of a file that the requirement claims. */
    readonly path?: string
    /** The kind of a file that the requirement claims. */
    readonly kind?: FileKind
    readonly limit?: number
  } = {},
): RecordsSearchResult {
  const allowed = resolveAllowedProjectSet(options.allowProjects)
  if (params.project !== undefined) assertProjectAllowed(params.project, allowed)
  const limit = searchLimitOf(params.limit)
  const kind = params.kind === undefined ? undefined : fileKindOf(params.kind)
  const query = params.query?.toLowerCase() ?? ""

  const hits: RecordsSearchHit[] = []
  let total = 0
  const { states, filesFor } = resolveBridgeStatesWithWorkflows(projectsOf(options, allowed), params.project)
  for (const state of states) {
    for (const requirement of state.requirements) {
      if (!matchesQuery(requirement.id, requirement.text, query)) continue
      if (!claimsFile({ ...requirement, files: filesFor(state.project, requirement) }, params.path, kind)) continue
      total++
      if (hits.length < limit) {
        hits.push({
          id: requirement.id,
          project: state.project,
          requirement: requirement.text,
          textHash: textHashOf(requirement),
          state: gapState(requirement),
          outdated: requirement.audit?.outdated ?? false,
        })
      }
    }
  }

  return {
    readOnly: true,
    ...(params.project !== undefined ? { project: params.project } : {}),
    ...(params.query !== undefined ? { query: params.query } : {}),
    total,
    returned: hits.length,
    results: hits,
  }
}

/**
 * Read-only operation 5: show the requirements that were asked for.
 *
 * A requirement of a project that is not allowed is not found: the answer says that it
 * is not known, and it never shows the text of a foreign requirement.
 */
export function reqcoonShow(
  options: BridgeOptions,
  params: {
    readonly ids: readonly string[]
    readonly project?: string
    /** Which files of the requirement are shown. */
    readonly files?: ShowFileKind
  },
): RecordsShowResult {
  const allowed = resolveAllowedProjectSet(options.allowProjects)
  if (params.project !== undefined) assertProjectAllowed(params.project, allowed)
  if (!Array.isArray(params.ids) || params.ids.length === 0) {
    throw new BridgeAccessError("INVALID_ARGUMENT", noIdsRefusal())
  }

  const wanted = new Set(params.ids)
  const found = new Set<string>()
  const kind = showFileKindOf(params.files)
  const { states, filesFor } = resolveBridgeStatesWithWorkflows(projectsOf(options, allowed), params.project)
  const requirements: RecordsShowEntry[] = []
  const workflows: RecordsWorkflowShowEntry[] = []
  const stateList: { readonly project: string; readonly state: RecordsState }[] = []

  for (const state of states) {
    stateList.push({ project: state.project, state: stateOf(state) })
    for (const requirement of state.requirements) {
      if (!wanted.has(requirement.id)) continue
      found.add(requirement.id)
      const uiLink = buildReqcoonNodeUiLink(state.project, requirement.id, "requirement-review", options.env)
      requirements.push({
        id: requirement.id,
        project: state.project,
        requirement: requirement.text,
        textHash: textHashOf(requirement),
        files: filesFor(state.project, requirement).filter((file) => kind === "all" || file.kind === kind),
        state: gapState(requirement),
        outdated: requirement.audit?.outdated ?? false,
        humanReviewStatus: reviewStatus(requirement),
        humanReviewOutdated: requirement.review?.outdated ?? false,
        ...(requirement.audit ? { evidence: requirement.audit.evidence } : {}),
        differences: (requirement.audit?.differences ?? []).map((difference) => ({
          evidence: difference.evidence,
          nodes: [...difference.nodes],
        })),
        ...(uiLink ? { uiLink } : {}),
      })
    }
    for (const workflow of state.workflows ?? []) {
      if (!wanted.has(workflow.id)) continue
      found.add(workflow.id)
      const uiLink = buildReqcoonNodeUiLink(state.project, workflow.id, "requirement-review", options.env)
      workflows.push({ id: workflow.id, project: state.project, text: workflow.text, hash: workflow.hash, links: workflow.links, ...(uiLink ? { uiLink } : {}) })
    }
  }

  return {
    readOnly: true,
    ids: [...params.ids],
    requirements,
    ...(workflows.length > 0 ? { workflows } : {}),
    notFound: [...wanted].filter((id) => !found.has(id)),
    states: stateList,
  }
}

/** The text hash of a requirement of the records: its id and the wording its snapshot holds. */
function textHashOf(requirement: { readonly id: string; readonly text: string }): string {
  return hashRequirementText(requirement.id, wordingOfSnapshotText(requirement.text))
}
