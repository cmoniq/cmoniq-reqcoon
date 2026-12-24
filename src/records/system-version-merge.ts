import { canonicalJson } from "../core/elements.js"
import { sortCommits } from "./model.js"
import type {
  RecordsMerge,
  RecordsSnapshot,
  RecordsSnapshotNode,
  RecordsSystemVersionRecord,
} from "./model.js"

/** Strip optional `termsHash` so nodes can be compared on their immutable core fields. */
function nodeWithoutTermsHash(node: RecordsSnapshotNode): Omit<RecordsSnapshotNode, "termsHash"> {
  const { termsHash: _termsHash, ...rest } = node
  return rest
}

/**
 * Whether an incoming snapshot is compatible with an already-stored snapshot for the same
 * commits.
 *
 * Snapshots stay fixed after first write, except that an optional `termsHash` present on
 * only one side is tolerated so re-sending an already stored pre-`termsHash` system
 * version with `termsHash` (or an older client re-sending without it) never causes a
 * conflict or breaks a landing. Two different non-empty `termsHash` values for the same
 * node are still refused as a conflict.
 */
export function snapshotsCompatible(
  stored: RecordsSnapshot | undefined,
  incoming: RecordsSnapshot | undefined,
): boolean {
  if (stored === undefined || incoming === undefined) return stored === incoming
  if (stored.nodes.length !== incoming.nodes.length) return false
  for (let index = 0; index < stored.nodes.length; index += 1) {
    const left = stored.nodes[index]!
    const right = incoming.nodes[index]!
    if (canonicalJson(nodeWithoutTermsHash(left)) !== canonicalJson(nodeWithoutTermsHash(right))) {
      return false
    }
    if (
      left.termsHash !== undefined &&
      right.termsHash !== undefined &&
      left.termsHash !== right.termsHash
    ) {
      return false
    }
  }
  return true
}

/**
 * Merge an incoming `system-version` record against the already-stored record.
 *
 * Commits and snapshot are fixed on first write; non-identity release metadata (`name`,
 * `releaseTag`, `packageName`, `packageVersion`, `committedAt`) may be added once and
 * never overwritten with a different value (SRQ-REQ-089).
 */
export function mergeSystemVersion(
  stored: RecordsSystemVersionRecord,
  incoming: RecordsSystemVersionRecord,
): RecordsMerge {
  const storedCommits = canonicalJson(sortCommits(stored.commits))
  const incomingCommits = canonicalJson(sortCommits(incoming.commits))
  if (storedCommits !== incomingCommits) {
    return {
      outcome: "conflict",
      reason: "the commits of the system version differ from the stored ones",
    }
  }

  if (!snapshotsCompatible(stored.snapshot, incoming.snapshot)) {
    return {
      outcome: "conflict",
      reason:
        stored.snapshot === undefined
          ? "the stored system version has no snapshot; the snapshot is fixed with the first write"
          : "the snapshot does not match the one already stored for the same commits",
    }
  }

  const checkImmutableMeta = (
    field: "name" | "releaseTag" | "packageName" | "packageVersion",
  ): string | undefined => {
    const prev = stored[field]
    const next = incoming[field]
    if (prev !== undefined && next !== undefined && prev !== next) {
      return `the ${field} of the system version was already set and may not be changed`
    }
    return undefined
  }

  for (const field of ["name", "releaseTag", "packageName", "packageVersion"] as const) {
    const conflict = checkImmutableMeta(field)
    if (conflict) return { outcome: "conflict", reason: conflict }
  }

  const nextName = stored.name ?? incoming.name
  const nextReleaseTag = stored.releaseTag ?? incoming.releaseTag
  const nextPackageName = stored.packageName ?? incoming.packageName
  const nextPackageVersion = stored.packageVersion ?? incoming.packageVersion
  const nextCommittedAt = stored.committedAt ?? incoming.committedAt

  const changed =
    nextName !== stored.name ||
    nextReleaseTag !== stored.releaseTag ||
    nextPackageName !== stored.packageName ||
    nextPackageVersion !== stored.packageVersion ||
    nextCommittedAt !== stored.committedAt

  if (!changed) return { outcome: "unchanged", record: stored }

  return {
    outcome: "store",
    record: {
      ...stored,
      ...(nextName !== undefined ? { name: nextName } : {}),
      ...(nextReleaseTag !== undefined ? { releaseTag: nextReleaseTag } : {}),
      ...(nextPackageName !== undefined ? { packageName: nextPackageName } : {}),
      ...(nextPackageVersion !== undefined ? { packageVersion: nextPackageVersion } : {}),
      ...(nextCommittedAt !== undefined ? { committedAt: nextCommittedAt } : {}),
    },
  }
}
