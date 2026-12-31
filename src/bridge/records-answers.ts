import type { ToolUiLink } from "@cmoniq/cmoniq-config"
import { projectState, type RecordsProjectState } from "./records-project.js"
import type { BridgeOptions } from "./bridge-options.js"

/**
 * The answers of the read-only bridge — their shapes and the rules behind them.
 *
 * The answers come from the records of the service: the version of a project, its
 * snapshot, its audits and its reviews. This module holds the shapes of the answers and
 * the helpers that read them; the five operations live in `readonly-bridge.ts`.
 *
 * Every answer says four things about the state it describes: the version of the
 * project, the time of that version, what is outdated and what is missing. A service
 * that cannot be read leaves the answer unavailable: never empty, never "nothing is
 * wrong".
 */

/**
 * The filters the gap list understands.
 *
 * Every filter is a question about the records: what the audits say and whether they
 * still speak about the snapshot of the version. The filters of the old calculation are
 * gone: the records do not know them.
 *
 * The review of a human is not a filter of the state — it has its own: a review that does
 * not fit the snapshot any more is asked for apart from the state of the machine.
 */
export type GapFilter = "all" | "drifted" | "not-audited" | "outdated" | "review-outdated"

/** The state of a requirement, as the audits of the records hold it. */
export type GapState = "aligned" | "drifted" | "not-audited" | "outdated"

/** What every answer of the bridge says about the state of its project. */
export interface RecordsState {
  /** Whether the records could be read at all. */
  readonly available: boolean
  /** Why they could not be read. */
  readonly reason?: string
  /** The version of the project, as the service holds it. */
  readonly systemVersion?: {
    readonly id: string
    readonly name?: string
    readonly commits: readonly { readonly repository: string; readonly commit: string }[]
    /** The time of the newest record of the version. */
    readonly time?: string
  }
  /** True when the service holds no version of the project. */
  readonly versionUnknown: boolean
  /** What is outdated: the audits and the reviews that do not speak about the snapshot. */
  readonly outdated: readonly string[]
  /** What is missing for the version — never shown as good. */
  readonly missing: readonly string[]
}

export interface ProjectSummaryEntry {
  readonly id: string
  /** The name of the project, when the service holds one. */
  readonly name?: string
  /** The state of the project, as the records hold it. */
  readonly state: RecordsState
  /** The number of the requirements of the snapshot. */
  readonly requirements: number
  /** The requirements an audit says are aligned. */
  readonly aligned: number
  /** The requirements an audit says are drifted. */
  readonly drifted: number
  /** The requirements no audit speaks about. */
  readonly notAudited: number
  /** The requirements whose audit does not speak about the snapshot of the version. */
  readonly outdated: number
  /** The requirements whose review does not speak about the snapshot of the version. */
  readonly reviewOutdated: number
  /** The test reports of the version. */
  readonly testReports: number
  /** The release notes of the version. */
  readonly releaseNotes: number
}

export interface ProjectSummaryResult {
  readonly readOnly: true
  readonly allowlist: readonly string[]
  readonly projects: readonly ProjectSummaryEntry[]
}

export interface GapEntry {
  readonly id: string
  /** The state of the requirement, as the audits of the records hold it. */
  readonly state: GapState
  /** The wording of the requirement. */
  readonly requirement: string
  /** What the audit found. */
  readonly evidence?: string
  /** When the audit ran. */
  readonly auditedAt?: string
  /** Whether the audit speaks about the snapshot of the version. */
  readonly outdated: boolean
  /** What a human decided about the requirement. */
  readonly humanReviewStatus: "unavailable" | "unreviewed" | "fulfilled" | "violated"
  /** Whether the review of the human speaks about the snapshot of the version. */
  readonly humanReviewOutdated: boolean
  /** Direct loopback UI link when `reqcoon` is registered in `cmoniq-tools.json`. */
  readonly uiLink?: ToolUiLink
}

export interface ListGapsResult {
  readonly readOnly: true
  readonly project: string
  readonly filter: GapFilter
  readonly totalGaps: number
  readonly returned: number
  readonly gaps: readonly GapEntry[]
  /** The state of the project, as the records hold it. */
  readonly state: RecordsState
}

/** One difference that an audit found. */
export interface DriftDifference {
  readonly project: string
  /** The requirement the difference belongs to. */
  readonly requirement: string
  /** What shows that the difference is there. */
  readonly evidence: string
  /** The nodes that may have to change. */
  readonly nodes: readonly string[]
  readonly auditedAt: string
  /** Whether the audit speaks about the snapshot of the version. */
  readonly outdated: boolean
  /** Direct loopback UI link to the drifted requirement when `reqcoon` is registered. */
  readonly uiLink?: ToolUiLink
}

export interface DriftProjectEntry {
  readonly id: string
  /** The state of the project, as the records hold it. */
  readonly state: RecordsState
  readonly requirements: number
  readonly aligned: number
  readonly drifted: number
  readonly notAudited: number
  /** The requirements whose audit does not speak about the snapshot of the version. */
  readonly outdated: number
  /** The requirements whose review does not speak about the snapshot of the version. */
  readonly reviewOutdated: number
  /** The differences of the audits of the project. */
  readonly differences: number
}

export type DriftOverallState = "aligned" | "drifted" | "outdated" | "not-audited" | "unknown"

export interface CheckDriftResult {
  readonly readOnly: true
  /** The state of everything that was checked. */
  readonly overallState: DriftOverallState
  readonly totalIncidents: number
  readonly projects: readonly DriftProjectEntry[]
  readonly differences: readonly DriftDifference[]
  readonly summaryText: string
}

/** Roll up project audit counts into one overall state; empty, unaudited, or unknown versions never read as aligned. */
export function overallDriftState(entries: readonly DriftProjectEntry[]): DriftOverallState {
  if (entries.length === 0) return "unknown"
  if (entries.some((entry) => !entry.state.available)) return "unknown"
  if (entries.some((entry) => entry.drifted > 0)) return "drifted"
  if (entries.some((entry) => entry.outdated > 0)) return "outdated"
  if (entries.some((entry) => entry.notAudited > 0)) return "not-audited"
  if (entries.some((entry) => entry.state.versionUnknown)) return "unknown"
  return "aligned"
}

/** One hit of a search in the records. */
export interface RecordsSearchHit {
  readonly id: string
  readonly project: string
  /** The wording of the requirement. */
  readonly requirement: string
  /** The hash of the id and the wording alone, as the snapshot holds the wording (SRQ-REQ-088). */
  readonly textHash: string
  /** The state of the requirement, as the records hold it. */
  readonly state: GapState
  /** Whether the audit speaks about the snapshot of the version. */
  readonly outdated: boolean
}

export interface RecordsSearchResult {
  readonly readOnly: true
  readonly project?: string
  readonly query?: string
  readonly total: number
  readonly returned: number
  readonly results: readonly RecordsSearchHit[]
}

/** One requirement that was asked for. */
export interface RecordsShowEntry {
  readonly id: string
  readonly project: string
  readonly requirement: string
  /** The hash of the id and the wording alone, as the snapshot holds the wording (SRQ-REQ-088). */
  readonly textHash: string
  /** The files the requirement claims (workflow entries carry owning `project` identity). */
  readonly files: readonly {
    readonly path: string
    readonly kind: string
    readonly hash: string
    readonly project?: string
  }[]
  /** The state of the requirement, as the audits of the records hold it. */
  readonly state: GapState | "aligned"
  readonly outdated: boolean
  readonly humanReviewStatus: "unavailable" | "unreviewed" | "fulfilled" | "violated"
  /** Whether the review of the human speaks about the snapshot of the version. */
  readonly humanReviewOutdated: boolean
  /** What the audit found. */
  readonly evidence?: string
  /** The differences of the audit. */
  readonly differences: readonly { readonly evidence: string; readonly nodes: readonly string[] }[]
  /** Direct loopback UI link when `reqcoon` is registered in `cmoniq-tools.json`. */
  readonly uiLink?: ToolUiLink
}

/** One committed workflow returned by `reqcoon_show` from the snapshot (SRQ-REQ-097). */
export interface RecordsWorkflowShowEntry {
  readonly id: string
  readonly project: string
  readonly text: string
  readonly hash: string
  readonly links: readonly string[]
  readonly uiLink?: ToolUiLink
}

export interface RecordsShowResult {
  readonly readOnly: true
  readonly ids: readonly string[]
  readonly requirements: readonly RecordsShowEntry[]
  /** Committed workflow nodes matching requested `WF-*` IDs, when present in the snapshot. */
  readonly workflows?: readonly RecordsWorkflowShowEntry[]
  /** The ids that no allowed project holds — the same answer as `reqcoon show` gives. */
  readonly notFound: readonly string[]
  /** The state of the projects that were asked about, as the records hold it. */
  readonly states: readonly { readonly project: string; readonly state: RecordsState }[]
}
/** The states of the projects that the bridge may read. */
export function projectsOf(
  options: BridgeOptions,
  allowed: ReadonlySet<string>,
  project?: string,
  target: ReadonlySet<string> = allowed,
): readonly RecordsProjectState[] {
  const wanted = project ? [project] : [...target]
  return wanted
    .filter((id) => allowed.has(id))
    .map((id) => projectState(options.records, id))
}

/** The state of a project, as every answer of the bridge names it. */
export function stateOf(state: RecordsProjectState): RecordsState {
  return {
    available: state.available,
    ...(state.reason ? { reason: state.reason } : {}),
    ...(state.version
      ? {
          systemVersion: {
            id: state.version.id,
            ...(state.version.name ? { name: state.version.name } : {}),
            commits: state.version.commits.map((commit) => ({
              repository: commit.repository,
              commit: commit.commit,
            })),
            ...(state.version.time ? { time: state.version.time } : {}),
          },
        }
      : {}),
    versionUnknown: !state.version,
    outdated: state.outdatedAudits,
    missing: state.missing,
  }
}

/**
 * The counts of the requirements of a project.
 *
 * The state of a requirement decides the count: an audit that does not speak about the
 * snapshot any more is not aligned, it is outdated. A count that calls it aligned would
 * say that nobody has to look at it again.
 *
 * The review of a human is counted apart: it never moves a requirement out of the count
 * of the aligned, because the machine and the human answer two different questions.
 */
export function countOf(state: RecordsProjectState): {
  total: number
  aligned: number
  drifted: number
  notAudited: number
  outdated: number
  reviewOutdated: number
} {
  let aligned = 0
  let drifted = 0
  let notAudited = 0
  let outdated = 0
  let reviewOutdated = 0
  for (const requirement of state.requirements) {
    switch (gapState(requirement)) {
      case "aligned":
        aligned++
        break
      case "drifted":
        drifted++
        break
      case "outdated":
        outdated++
        break
      case "not-audited":
        notAudited++
        break
    }
    if (requirement.review?.outdated) reviewOutdated++
  }
  return { total: state.requirements.length, aligned, drifted, notAudited, outdated, reviewOutdated }
}

/**
 * The state of a requirement, as the audits of the records hold it.
 *
 * The review of a human is not part of it: the machine says what it can prove, the human
 * says what he decided, and neither of them speaks for the other.
 */
export function gapState(requirement: RecordsProjectState["requirements"][number]): GapState {
  const audit = requirement.audit
  if (!audit) return "not-audited"
  if (audit.verdict === "drifted") return "drifted"
  if (audit.outdated) return "outdated"
  return "aligned"
}

/**
 * Whether a requirement matches a filter of the gap list.
 *
 * The filter "all" asks for every requirement that needs attention: the ones the machine
 * cannot call aligned, and the ones whose review of a human does not fit the snapshot any
 * more.
 */
export function matchesGapFilter(
  requirement: RecordsProjectState["requirements"][number],
  state: GapState,
  filter: GapFilter,
): boolean {
  switch (filter) {
    case "drifted":
      return state === "drifted"
    case "not-audited":
      return state === "not-audited"
    case "outdated":
      return state === "outdated"
    case "review-outdated":
      return requirement.review?.outdated === true
    case "all":
      return state !== "aligned" || requirement.review?.outdated === true
  }
}

/** What a human decided about a requirement. */
export function reviewStatus(
  requirement: RecordsProjectState["requirements"][number],
): "unavailable" | "unreviewed" | "fulfilled" | "violated" {
  if (!requirement.review) return "unreviewed"
  return requirement.review.status
}

/** Whether a requirement matches the query of a search. */
export function matchesQuery(id: string, text: string, query: string): boolean {
  if (query === "") return true
  return id.toLowerCase().includes(query) || text.toLowerCase().includes(query)
}

/**
 * Whether a requirement claims a file of a path or of a kind.
 *
 * The snapshot knows the files that the requirements claim and the kind of every one of
 * them — the search of the bridge asks the snapshot and not the checkout.
 */
export function claimsFile(
  requirement: RecordsProjectState["requirements"][number],
  path: string | undefined,
  kind: string | undefined,
): boolean {
  if (path === undefined && kind === undefined) return true
  const needle = path?.replace(/\\/g, "/").replace(/^\.\//, "")
  return requirement.files.some((file) => {
    if (needle !== undefined) {
      const candidate = file.path.replace(/\\/g, "/").replace(/^\.\//, "")
      const matches = candidate.includes(needle) || needle.endsWith(`/${candidate}`)
      if (!matches) return false
    }
    if (kind !== undefined && file.kind !== kind) return false
    return true
  })
}