import { resolveCommitSha, GitReadError } from "../records/git.js"
import type { RecordsSystemCommit, RecordsSystemVersionRecord } from "../records/model.js"
import { allSemanticAudits, type WorkspaceRecords } from "../records/workspace-records.js"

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
 * The version of a system, as the service of the records holds it.
 *
 * The version of the checkout wins: a workspace that sits at one of the commits of a
 * version shows that version, because it is the one that speaks about the files of
 * today. Without such a version the newest version of the service is shown.
 */
export function systemVersionFor(
  records: WorkspaceRecords | undefined,
  systemId: string,
  checkoutRoot?: string,
): SystemVersionView | undefined {
  if (!records?.available) return undefined
  const versions = records.systemVersions.filter((version) => version.system === systemId)
  if (versions.length === 0) return undefined
  const version = versionOfCheckout(versions, checkoutRoot) ?? latestSystemVersion(records, versions)
  if (!version) return undefined
  const nodes = version.snapshot?.nodes ?? []
  const matchesCheckout = checkoutMatches(version, checkoutRoot)
  return {
    id: version.id,
    ...(version.name ? { name: version.name } : {}),
    commits: version.commits,
    requirementCount: nodes.filter((node) => node.kind === "requirement").length,
    ...(matchesCheckout !== undefined ? { matchesCheckout } : {}),
  }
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
