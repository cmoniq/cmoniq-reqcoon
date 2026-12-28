import { resolveCommitSha, GitReadError } from "../records/git.js"
import type { RecordsSystemCommit, RecordsSystemVersionRecord } from "../records/model.js"
import { formatVersionConfigurationName } from "../records/version-view.js"
import { allSemanticAudits, type WorkspaceRecords } from "../records/workspace-records.js"
import type { JudgedRelease } from "./functional-test-types.js"

export {
  buildSystemVersionBindings,
  buildSystemVersionTestResults,
  srqStatusFromTestReport,
  type SystemVersionBindings,
  type SystemVersionTestResults,
  type VersionTestKindSummary,
} from "./system-version-records.js"

/**
 * The version of a system, as the clients show it.
 *
 * The version lives in the service of the records. The clients show the version they
 * read there — the Cockpit, the command line and the agents show the same one — and
 * never a version of their own. Without the service there is no version: the clients
 * say that the version is unknown instead of naming an old one.
 */
export interface SystemVersionView {
  /** The id of the version — the hash of its content. */
  readonly id: string
  /** The name of the version, when it has one. */
  readonly name?: string
  /** Canonical release tag when stamped (SRQ-REQ-089). */
  readonly releaseTag?: string
  /** Committed package name when captured. */
  readonly packageName?: string
  /** Committed package version when captured. */
  readonly packageVersion?: string
  /** Human-readable name for the configuration of repository versions (SRQ-REQ-038). */
  readonly configurationName: string
  /** ISO-8601 UTC committer timestamp of the primary commit, when present. */
  readonly committedAt?: string
  /** The commits of the version — the exact state it describes. */
  readonly commits: readonly RecordsSystemCommit[]
  /** The requirements of the snapshot of the version. */
  readonly requirementCount: number
  /**
   * Whether the version speaks about the checkout of today.
   *
   * Undefined when it cannot be told: a system that is not a git repository has no
   * commit to compare, and "unknown" is not "outdated".
   */
  readonly matchesCheckout?: boolean
}

/** One selectable system version option for CLI and Web UI version pickers (SRQ-REQ-057). */
export interface SystemVersionOption {
  readonly id: string
  readonly name?: string
  readonly releaseTag?: string
  readonly configurationName: string
  readonly commits: readonly RecordsSystemCommit[]
  readonly committedAt?: string
}

/**
 * The latest version of a system out of a list of versions, ordered chronologically.
 *
 * Content-addressed system-version IDs (`system-version:<sha256>`) are sorted
 * lexicographically by both SQLite and CouchDB, so the last element of a list is only the
 * highest hash, not the newest commit. Versions carrying `committedAt` therefore rank
 * first by newest `committedAt`; legacy versions without `committedAt` fall back to the
 * newest attached record timestamp, preserving input order when neither carries a time.
 */
export function latestSystemVersion(
  records: WorkspaceRecords,
  versions: readonly RecordsSystemVersionRecord[],
): RecordsSystemVersionRecord | undefined {
  if (versions.length === 0) return undefined
  let best = versions[0]!
  let bestRank = versionSortRank(records, best)
  for (let i = 1; i < versions.length; i += 1) {
    const candidate = versions[i]!
    const candidateRank = versionSortRank(records, candidate)
    if (compareSortRank(candidateRank, bestRank) >= 0) {
      best = candidate
      bestRank = candidateRank
    }
  }
  return best
}

/** Two-tier chronological rank: tier 1 = explicit committedAt, tier 0 = legacy linked-record time. */
function versionSortRank(
  records: WorkspaceRecords,
  version: RecordsSystemVersionRecord,
): readonly [number, string] {
  if (version.committedAt) return [1, version.committedAt]
  let newest = ""
  for (const audit of allSemanticAudits(records)) {
    if (audit.systemVersionId === version.id && audit.auditedAt > newest) newest = audit.auditedAt
  }
  for (const report of records.testReports) {
    if (report.systemVersionId === version.id && report.ranAt > newest) newest = report.ranAt
  }
  for (const notes of records.releaseNotes) {
    if (notes.systemVersionId === version.id && notes.writtenAt > newest) newest = notes.writtenAt
  }
  return [0, newest]
}

function compareSortRank(
  left: readonly [number, string],
  right: readonly [number, string],
): number {
  if (left[0] !== right[0]) return left[0] - right[0]
  if (left[1] === right[1]) return 0
  return left[1] > right[1] ? 1 : -1
}

/**
 * List all stored system versions for one system, newest first (SRQ-REQ-057).
 */
export function availableSystemVersions(
  records: WorkspaceRecords | undefined,
  systemId: string,
): readonly SystemVersionOption[] {
  if (!records?.available) return []
  const versions = records.systemVersions.filter((version) => version.system === systemId)
  if (versions.length === 0) return []
  return [...versions]
    .sort((left, right) => {
      const cmp = compareSortRank(versionSortRank(records, right), versionSortRank(records, left))
      if (cmp !== 0) return cmp
      return left.id.localeCompare(right.id)
    })
    .map((version) => ({
      id: version.id,
      ...(version.name ? { name: version.name } : {}),
      ...(version.releaseTag ? { releaseTag: version.releaseTag } : {}),
      configurationName: formatVersionConfigurationName(version),
      commits: version.commits,
      ...(version.committedAt ? { committedAt: version.committedAt } : {}),
    }))
}

/**
 * Resolve one stored `system-version` record for `systemId`.
 *
 * When `selector` is provided (by version ID, canonical name, or release tag), returns
 * only the matching record — never silently falling back to another version. When omitted,
 * prefers the version matching `checkoutRoot` HEAD and otherwise the latest stored version.
 */
export function resolveSystemVersionRecord(
  records: WorkspaceRecords | undefined,
  systemId: string,
  selector?: string,
  checkoutRoot?: string,
): RecordsSystemVersionRecord | undefined {
  if (!records?.available) return undefined
  const versions = records.systemVersions.filter((version) => version.system === systemId)
  if (versions.length === 0) return undefined
  if (selector !== undefined) {
    const trimmed = selector.trim()
    if (!trimmed) return undefined
    return versions.find(
      (version) =>
        version.id === trimmed ||
        version.name === trimmed ||
        version.releaseTag === trimmed ||
        formatVersionConfigurationName(version) === trimmed,
    )
  }
  return versionOfCheckout(versions, checkoutRoot) ?? latestSystemVersion(records, versions)
}

/**
 * The version of a system, as the service of the records holds it.
 *
 * The version of the checkout wins unless an explicit `selectedVersion` is chosen;
 * without a checkout match the newest version of the service is shown.
 */
export function systemVersionFor(
  records: WorkspaceRecords | undefined,
  systemId: string,
  checkoutRoot?: string,
  selectedVersion?: string,
): SystemVersionView | undefined {
  const version = resolveSystemVersionRecord(records, systemId, selectedVersion, checkoutRoot)
  if (!version) return undefined
  const nodes = version.snapshot?.nodes ?? []
  const matchesCheckout = checkoutMatches(version, checkoutRoot)
  return {
    id: version.id,
    ...(version.name ? { name: version.name } : {}),
    ...(version.releaseTag ? { releaseTag: version.releaseTag } : {}),
    ...(version.packageName ? { packageName: version.packageName } : {}),
    ...(version.packageVersion ? { packageVersion: version.packageVersion } : {}),
    configurationName: formatVersionConfigurationName(version),
    ...(version.committedAt ? { committedAt: version.committedAt } : {}),
    commits: version.commits,
    requirementCount: nodes.filter((node) => node.kind === "requirement").length,
    ...(matchesCheckout !== undefined ? { matchesCheckout } : {}),
  }
}

/** Build the workspace-level configuration label across all displayed systems (SRQ-REQ-038). */
export function formatWorkspaceVersionConfigurationName(
  systems: readonly {
    readonly id: string
    readonly systemVersion?: SystemVersionView
    readonly release?: JudgedRelease
  }[],
): string | undefined {
  const labels: string[] = []
  for (const sys of systems) {
    if (sys.systemVersion) {
      labels.push(sys.systemVersion.configurationName)
    } else if (sys.release) {
      const releasePart = `${sys.release.tag}@${sys.release.revision.slice(0, 7)}`
      labels.push(sys.release.name ? `${sys.id}@${sys.release.name} (${releasePart})` : `${sys.id} (${releasePart})`)
    }
  }
  return labels.length > 0 ? labels.join(" + ") : undefined
}

/** The version of the list that speaks about the checkout. */
function versionOfCheckout(
  versions: readonly RecordsSystemVersionRecord[],
  checkoutRoot?: string,
): RecordsSystemVersionRecord | undefined {
  if (!checkoutRoot) return undefined
  for (const version of versions) {
    if (checkoutMatches(version, checkoutRoot) === true) return version
  }
  return undefined
}

/**
 * Whether the version speaks about the checkout.
 *
 * The version names the commits of its repositories. The checkout is at one of them
 * when the HEAD of the checkout is one of the commits of the version. A checkout that
 * is not a repository has no answer, and the answer is then unknown.
 */
function checkoutMatches(
  version: RecordsSystemVersionRecord,
  checkoutRoot?: string,
): boolean | undefined {
  if (!checkoutRoot) return undefined
  let head: string
  try {
    head = resolveCommitSha(checkoutRoot, "HEAD")
  } catch (error) {
    if (error instanceof GitReadError) return undefined
    throw error
  }
  return version.commits.some((commit) => commit.commit === head)
}
