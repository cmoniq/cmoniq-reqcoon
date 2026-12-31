import { existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { resolveCommitSha, GitReadError } from "../records/git.js"
import type { RecordsSystemCommit, RecordsSystemVersionRecord } from "../records/model.js"
import { formatVersionConfigurationName } from "../records/version-view.js"
import type { WorkspaceRecords } from "../records/workspace-records.js"
import type { JudgedRelease } from "./functional-test-types.js"
import { getRecordsLookupIndex } from "./records-index.js"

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
  /** The requirements of the snapshot of the version — absent when the snapshot was not read. */
  readonly requirementCount?: number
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
  const newest = getRecordsLookupIndex(records).latestTimestampByVersion.get(version.id) ?? ""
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
  const versions = getRecordsLookupIndex(records).versionsByProject.get(systemId) ?? []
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
  checkoutHeadCache?: Map<string, string | undefined>,
): RecordsSystemVersionRecord | undefined {
  if (!records?.available) return undefined
  const versions = getRecordsLookupIndex(records).versionsByProject.get(systemId) ?? []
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
  return versionOfCheckout(versions, checkoutRoot, checkoutHeadCache) ?? latestSystemVersion(records, versions)
}

/** Project one already-resolved `system-version` record into a `SystemVersionView`. */
export function systemVersionViewFromRecord(
  version: RecordsSystemVersionRecord | undefined,
  checkoutRoot?: string,
  checkoutHeadCache?: Map<string, string | undefined>,
): SystemVersionView | undefined {
  if (!version) return undefined
  const nodes = version.snapshot?.nodes
  const head = resolveCheckoutHead(checkoutRoot, checkoutHeadCache)
  const matchesCheckout =
    head !== undefined ? version.commits.some((commit) => commit.commit === head) : undefined
  return {
    id: version.id,
    ...(version.name ? { name: version.name } : {}),
    ...(version.releaseTag ? { releaseTag: version.releaseTag } : {}),
    ...(version.packageName ? { packageName: version.packageName } : {}),
    ...(version.packageVersion ? { packageVersion: version.packageVersion } : {}),
    configurationName: formatVersionConfigurationName(version),
    ...(version.committedAt ? { committedAt: version.committedAt } : {}),
    commits: version.commits,
    ...(nodes ? { requirementCount: nodes.filter((node) => node.kind === "requirement").length } : {}),
    ...(matchesCheckout !== undefined ? { matchesCheckout } : {}),
  }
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
  return systemVersionViewFromRecord(version, checkoutRoot)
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

function findNearestGitMarkerDir(startDir: string): string | null {
  let current = resolve(startDir)
  for (;;) {
    if (existsSync(join(current, ".git"))) return current
    const parent = dirname(current)
    if (parent === current) return null
    current = parent
  }
}

/** Resolve git HEAD once per git worktree within a single evaluation pass. */
function resolveCheckoutHead(
  checkoutRoot?: string,
  checkoutHeadCache?: Map<string, string | undefined>,
): string | undefined {
  if (!checkoutRoot) return undefined
  if (!existsSync(checkoutRoot)) return undefined
  const cacheKey = findNearestGitMarkerDir(checkoutRoot) ?? resolve(checkoutRoot)
  if (checkoutHeadCache?.has(cacheKey)) {
    return checkoutHeadCache.get(cacheKey)
  }
  let head: string | undefined
  try {
    head = resolveCommitSha(checkoutRoot, "HEAD")
  } catch (error) {
    if (error instanceof GitReadError) head = undefined
    else throw error
  }
  checkoutHeadCache?.set(cacheKey, head)
  return head
}

/** The version of the list that speaks about the checkout. */
function versionOfCheckout(
  versions: readonly RecordsSystemVersionRecord[],
  checkoutRoot?: string,
  checkoutHeadCache?: Map<string, string | undefined>,
): RecordsSystemVersionRecord | undefined {
  const head = resolveCheckoutHead(checkoutRoot, checkoutHeadCache)
  if (!head) return undefined
  for (const version of versions) {
    if (version.commits.some((commit) => commit.commit === head)) return version
  }
  return undefined
}
