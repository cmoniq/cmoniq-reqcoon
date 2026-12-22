import { canonicalJson } from "../core/elements.js"
import { sortCommits } from "./model.js"
import type { RecordsMerge, RecordsSystemVersionRecord } from "./model.js"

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

  const storedSnapshot = canonicalJson(stored.snapshot ?? null)
  const incomingSnapshot = canonicalJson(incoming.snapshot ?? null)
  if (storedSnapshot !== incomingSnapshot) {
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
