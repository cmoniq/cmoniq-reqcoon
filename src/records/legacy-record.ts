import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "./model.js"
import type { RecordsRecord } from "./model.js"

/**
 * The records of the names the service knew before the reviews were separated.
 *
 * A client that wrote a review before the two human reviews were separated has it in its
 * outbox under the old name. The record is still true — it was an alignment review then
 * and it is one now — so it is mapped to the new name instead of being lost.
 */

/** The kind of the review of the old name. */
export const LEGACY_HUMAN_REVIEW_KIND = "human-review" as const

/** The review of the old name, as it waits in the outbox of a client. */
export interface LegacyHumanReviewRecord {
  readonly schemaVersion: number
  readonly kind: typeof LEGACY_HUMAN_REVIEW_KIND
  readonly id: string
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
}

/**
 * Map a record of an old name to the name the service knows now.
 *
 * The old review was an alignment review — the decision about the fulfilment of a
 * requirement — so it becomes one. The id is taken over the content again, because the
 * kind is part of the id: a record that kept its old id would be a record the service
 * cannot find. A record of a name the service knows is returned as it is, so that the
 * mapping may run as often as the outbox is read.
 */
export function mapLegacyRecord(
  record: RecordsRecord | LegacyHumanReviewRecord,
): RecordsRecord {
  if (record.kind !== LEGACY_HUMAN_REVIEW_KIND) return record
  const content = {
    schemaVersion: record.schemaVersion,
    kind: "human-alignment-review" as const,
    system: record.system,
    srq: record.srq,
    status: record.status,
    reviewedAt: record.reviewedAt,
    reviewer: record.reviewer,
    ...(record.note !== undefined ? { note: record.note } : {}),
    srqHash: record.srqHash,
    implHash: record.implHash,
    testHash: record.testHash,
    docHash: record.docHash,
  }
  return { id: expectedRecordId(content), ...content }
}
