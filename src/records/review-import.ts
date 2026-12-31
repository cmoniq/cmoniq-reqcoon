import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { basename, join, resolve } from "node:path"
import type { HumanReviewRecord } from "../core/types.js"
import { RecordsClient } from "./client.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "./model.js"
import type { RecordsHumanAlignmentReviewRecord } from "./review-model.js"
import type { WorkspaceRecords } from "./workspace-records.js"

/**
 * The import of the old human reviews into the service of the records.
 *
 * The old reviews lived in files: `.reqcoon/reviews/<system>.json`, the same in the
 * writable state of a board, and the copies of `reqcoon_baselines`. The service of the
 * records is the only place a review lives now, so the old reviews are compared with the
 * records of the service first and imported afterwards.
 *
 * Every old review is imported as an alignment review: it was the decision about the
 * fulfilment of a requirement, and that is what it is today.
 *
 * Three rules of the import:
 *
 * - **Nothing else is imported.** The old attestations and the old audit files are not
 *   reviews; they are never read here and never turned into a report.
 * - **A review keeps its date, its hashes and its reviewer.** The import copies the
 *   content of the old review, so the service holds the same fact and not a new one.
 * - **The import may be repeated.** The id of a record is the hash of its content, so a
 *   second run stores nothing and changes nothing. A conflict — two different reviews of
 *   the same requirement — stops the import: The developer decides which one is right.
 */

/** One old human review, as it was read from a file. */
export interface OldHumanReview {
  /** The system the reviewed requirement belongs to. */
  readonly system: string
  /** The requirement that was reviewed. */
  readonly srq: string
  /** What the human decided. */
  readonly status: "fulfilled" | "violated"
  /** When. */
  readonly reviewedAt: string
  /** Who. */
  readonly reviewer: string
  /** The note of the human. */
  readonly note?: string
  /** The hash of the requirement the human looked at. */
  readonly srqHash: string
  /** The hash of the implementation the human looked at. */
  readonly implHash: string
  /** The hash of the test the human looked at. */
  readonly testHash: string
  /** The hash of the document the human looked at. */
  readonly docHash: string
  /** The file the review was read from — for the report of the import. */
  readonly source: string
}

/** What the import does with one old review. */
export type ReviewImportState =
  /** The service does not hold it: it is imported. */
  | "new"
  /** The service holds exactly this review: nothing is written. */
  | "unchanged"
  /** Two different reviews of the same requirement: The developer decides. */
  | "conflict"

/** One old review and what the import does with it. */
export interface ReviewImportEntry {
  readonly review: OldHumanReview
  readonly state: ReviewImportState
  /** Why the entry is what it is. */
  readonly reason?: string
}

/** The comparison of the old reviews with the records of the service. */
export interface ReviewImportPlan {
  readonly entries: readonly ReviewImportEntry[]
  /** The reviews that are imported. */
  readonly newCount: number
  /** The reviews the service already holds. */
  readonly unchangedCount: number
  /** The reviews that need a decision. */
  readonly conflictCount: number
}

/**
 * Read the old human reviews of the given directories.
 *
 * Every `.json` file below a directory is read, and the files that hold reviews are
 * used. A file that holds something else — an old attestation, an old audit — is not a
 * review and is left alone. A file that cannot be parsed holds no readable review, so
 * the count of the reviews is smaller than the count of the files.
 */
export function readOldHumanReviews(directories: readonly string[]): OldHumanReview[] {
  const reviews: OldHumanReview[] = []
  for (const directory of directories) {
    for (const file of jsonFilesIn(directory)) {
      reviews.push(...reviewsInFile(file))
    }
  }
  return reviews
}

/** Every `.json` file below a directory, in a stable order. */
function jsonFilesIn(directory: string): readonly string[] {
  const root = resolve(directory)
  if (!existsSync(root)) return []
  const files: string[] = []
  const walk = (dir: string): void => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(path)
        continue
      }
      if (!entry.isFile()) continue
      if (!entry.name.toLowerCase().endsWith(".json")) continue
      files.push(path)
    }
  }
  try {
    if (statSync(root).isFile()) return root.toLowerCase().endsWith(".json") ? [root] : []
  } catch {
    return []
  }
  walk(root)
  return files
}

/**
 * The reviews of one file.
 *
 * A file holds reviews when it carries a `reviews` object. Everything else is not a
 * review file: the old attestations and the old audits are left alone.
 */
function reviewsInFile(file: string): OldHumanReview[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return []
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return []
  const record = parsed as Record<string, unknown>
  const reviews = record.reviews
  if (!reviews || typeof reviews !== "object" || Array.isArray(reviews)) return []
  const system = typeof record.system === "string" && record.system.trim() !== "" ? record.system : undefined
  const fallbackSystem = system ?? basename(file).replace(/\.json$/i, "")
  const out: OldHumanReview[] = []
  for (const [srq, value] of Object.entries(reviews as Record<string, unknown>)) {
    const review = toOldHumanReview(fallbackSystem, srq, value, file)
    if (review) out.push(review)
  }
  return out
}

/** One entry of a review file, when it is a review. */
function toOldHumanReview(
  system: string,
  srq: string,
  value: unknown,
  source: string,
): OldHumanReview | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  const record = value as Partial<HumanReviewRecord>
  const status = record.status
  if (status !== "fulfilled" && status !== "violated") return undefined
  const reviewedAt = typeof record.reviewedAt === "string" ? record.reviewedAt : undefined
  if (!reviewedAt) return undefined
  const reviewer = typeof record.reviewer === "string" && record.reviewer.trim() !== "" ? record.reviewer : undefined
  if (!reviewer) return undefined
  const hash = (value: unknown): string => (typeof value === "string" ? value : "")
  return {
    system,
    srq,
    status,
    reviewedAt,
    reviewer,
    ...(typeof record.note === "string" ? { note: record.note } : {}),
    srqHash: hash(record.srqHash),
    implHash: hash(record.implHash),
    testHash: hash(record.testHash),
    docHash: hash(record.docHash),
    source,
  }
}

/**
 * Compare the old reviews with the records of the service.
 *
 * The comparison never writes anything: it says what the import would do. Two old
 * reviews of the same requirement with different content are a conflict between the old
 * files, and a conflict with a review the service already holds is a conflict with the
 * new system. Both stop the import, and the developer decides.
 */
export function planReviewImport(
  reviews: readonly OldHumanReview[],
  records: WorkspaceRecords,
): ReviewImportPlan {
  const entries: ReviewImportEntry[] = []
  const byRequirement = new Map<string, OldHumanReview[]>()
  for (const review of reviews) {
    const key = `${review.system}/${review.srq}`
    const list = byRequirement.get(key) ?? []
    list.push(review)
    byRequirement.set(key, list)
  }

  for (const [, list] of byRequirement) {
    const first = list[0]
    const differing = list.find((review) => !sameReview(first, review))
    if (differing) {
      // The old files disagree about this requirement: the import does not decide.
      for (const review of list) {
        entries.push({
          review,
          state: "conflict",
          reason: `the old files hold different reviews of ${review.system}/${review.srq}`,
        })
      }
      continue
    }
    const entry = planOne(first, records)
    entries.push(entry)
  }

  return {
    entries,
    newCount: entries.filter((e) => e.state === "new").length,
    unchangedCount: entries.filter((e) => e.state === "unchanged").length,
    conflictCount: entries.filter((e) => e.state === "conflict").length,
  }
}

/** What the import does with one old review, against the records of the service. */
function planOne(review: OldHumanReview, records: WorkspaceRecords): ReviewImportEntry {
  if (!records.available) {
    return {
      review,
      state: "conflict",
      reason: `the records of the service cannot be read: ${records.reason ?? "unknown reason"}`,
    }
  }
  const stored = records.alignmentReviews.find((record) => sameStoredReview(record, review))
  if (stored) {
    return { review, state: "unchanged", reason: "the service holds this review" }
  }
  const other = records.alignmentReviews.find(
    (record) => record.system === review.system && record.srq === review.srq,
  )
  if (other) {
    return {
      review,
      state: "conflict",
      reason: `the service holds another review of ${review.system}/${review.srq} (${other.reviewedAt})`,
    }
  }
  return { review, state: "new" }
}

/** Whether two old reviews say the same thing. */
function sameReview(a: OldHumanReview, b: OldHumanReview): boolean {
  return (
    a.system === b.system &&
    a.srq === b.srq &&
    a.status === b.status &&
    a.reviewedAt === b.reviewedAt &&
    a.reviewer === b.reviewer &&
    (a.note ?? "") === (b.note ?? "") &&
    a.srqHash === b.srqHash &&
    a.implHash === b.implHash &&
    a.testHash === b.testHash &&
    a.docHash === b.docHash
  )
}

/** Whether a stored record says what the old review says. */
function sameStoredReview(record: RecordsHumanAlignmentReviewRecord, review: OldHumanReview): boolean {
  return (
    record.system === review.system &&
    record.srq === review.srq &&
    record.status === review.status &&
    record.reviewedAt === review.reviewedAt &&
    record.reviewer === review.reviewer &&
    (record.note ?? "") === (review.note ?? "") &&
    record.srqHash === review.srqHash &&
    record.implHash === review.implHash &&
    record.testHash === review.testHash &&
    record.docHash === review.docHash
  )
}

/**
 * The record of an old review — the content the service stores.
 *
 * Every old review is an alignment review: the decision about the fulfilment of a
 * requirement, with the four hashes the human looked at.
 */
export function oldReviewRecord(review: OldHumanReview): RecordsHumanAlignmentReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-alignment-review" as const,
    system: review.system,
    srq: review.srq,
    status: review.status,
    reviewedAt: review.reviewedAt,
    reviewer: review.reviewer,
    ...(review.note ? { note: review.note } : {}),
    srqHash: review.srqHash,
    implHash: review.implHash,
    testHash: review.testHash,
    docHash: review.docHash,
  }
  return { id: expectedRecordId(content), ...content }
}

/** What the import did. */
export interface ReviewImportResult {
  /** The reviews that were written. */
  readonly imported: readonly OldHumanReview[]
  /** The reviews the service already held. */
  readonly unchanged: number
  /** The reviews that wait in the local outbox — the service could not be reached. */
  readonly queued: number
  /** The conflict the import stopped at — nothing behind it was imported. */
  readonly stoppedAt?: { readonly review: OldHumanReview; readonly reason: string }
}

/** The settings of the import. */
export interface ReviewImportOptions {
  /** Where the service listens. */
  readonly endpoint: string
  /** The access of the client that writes — the developer. */
  readonly access: string
  /** How long a call may take. */
  readonly timeoutMs?: number
  /** The fetch to use — the test uses its own. */
  readonly fetchImpl?: typeof fetch
}

/**
 * Write the new reviews of the plan into the service.
 *
 * The import goes through the plan in order and stops at the first conflict: the reviews
 * behind a conflict are not imported, and the conflict is named in the result. A run that
 * is repeated writes nothing the second time — the id of a record is the hash of its
 * content.
 */
export async function importHumanReviews(
  plan: ReviewImportPlan,
  options: ReviewImportOptions,
): Promise<ReviewImportResult> {
  const client = new RecordsClient({
    endpoint: options.endpoint,
    access: options.access,
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  })
  const imported: OldHumanReview[] = []
  let unchanged = 0
  let queued = 0
  for (const entry of plan.entries) {
    if (entry.state === "conflict") {
      return {
        imported,
        unchanged,
        queued,
        stoppedAt: { review: entry.review, reason: entry.reason ?? "a conflict needs a decision" },
      }
    }
    if (entry.state === "unchanged") {
      unchanged++
      continue
    }
    const result = await client.putRecord(oldReviewRecord(entry.review))
    if (result.outcome === "unchanged") {
      unchanged++
      continue
    }
    if (result.outcome === "queued") {
      queued++
      continue
    }
    imported.push(entry.review)
  }
  return { imported, unchanged, queued }
}
