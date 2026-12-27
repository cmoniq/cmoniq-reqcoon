import { RecordsClient } from "./client.js"
import { oldReviewRecord, planReviewImport } from "./review-import.js"
import type { OldHumanReview } from "./review-import.js"
import { readWorkspaceRecords } from "./workspace-records.js"
import type { SwitchComparison, SwitchPlanEntry, SwitchWorld } from "./switch.js"
import type { RecordsRecord } from "./model.js"

/**
 * The world of the switch when it runs against the real service.
 *
 * The world reads the old reviews from the files of the old system, writes them into
 * the service as human-alignment-reviews, and hands the queued records of the
 * checkouts over. How the old system is stopped is left to the caller: the switch only
 * says when it has to happen.
 */

/** One queued record of a checkout that waits for the service. */
export interface QueuedSwitchRecord {
  /** The id of the queued record. */
  readonly id: string
  /** The record as it waits. */
  readonly record: RecordsRecord
}

/** The settings of the world of the real switch. */
interface ServiceSwitchWorldOptions {
  /** Where the service listens. */
  readonly endpoint: string
  /** The access of the client that writes — the developer. */
  readonly access: string
  /** The old reviews of the old system. */
  readonly reviews: readonly OldHumanReview[]
  /** The queued records of the checkouts. */
  readonly queued: readonly QueuedSwitchRecord[]
  /** The old system stops accepting a new review. */
  readonly freezeOldWrites: () => Promise<void>
  /** The old system accepts a new review again. */
  readonly restoreOldWrites: () => Promise<void>
  /** Whether the old system would accept a new review right now. */
  readonly oldWritesAllowed?: () => boolean
}

/**
 * The key of an old review.
 *
 * The key names the review in the report of the switch: the system, the requirement and
 * the moment of the review. Two reviews of the same requirement at the same moment are
 * the same review.
 */
function oldReviewKey(review: OldHumanReview): string {
  return `${review.system}/${review.srq}/${review.reviewedAt}`
}

/**
 * Build the world of the real switch.
 *
 * The comparison never writes: it says which reviews the service does not hold, which
 * reviews conflict, and which records are already there. The import writes one review
 * at a time, and a record that the service refuses stops the switch.
 */
export function serviceSwitchWorld(options: ServiceSwitchWorldOptions): SwitchWorld {
  const client = new RecordsClient({ endpoint: options.endpoint, access: options.access })
  const reviewsByKey = new Map<string, OldHumanReview>()
  for (const review of options.reviews) {
    reviewsByKey.set(oldReviewKey(review), review)
  }
  const queuedById = new Map<string, QueuedSwitchRecord>()
  for (const queued of options.queued) {
    queuedById.set(queued.record.id, queued)
  }

  /** Write one record and refuse the ones that only wait in the local outbox. */
  const put = async (record: RecordsRecord): Promise<void> => {
    const result = await client.putRecord(record)
    if (result.outcome === "queued") {
      throw new Error(`the record ${record.id} waits in the local outbox - the service is away`)
    }
  }

  return {
    compare: async (): Promise<SwitchComparison> => {
      const records = await readWorkspaceRecords({
        endpoint: options.endpoint,
        access: options.access,
      })
      const plan = planReviewImport(options.reviews, records)
      const entries: SwitchPlanEntry[] = []
      const conflicts: { reviewId: string; reason: string }[] = []
      for (const entry of plan.entries) {
        const reviewId = oldReviewKey(entry.review)
        if (entry.state === "conflict") {
          conflicts.push({ reviewId, reason: entry.reason ?? "a conflict needs a decision" })
          continue
        }
        if (entry.state === "unchanged") continue
        entries.push({ reviewId, recordId: oldReviewRecord(entry.review).id })
      }
      const serviceRecordIds = [
        ...records.systemVersions.map((record) => record.id),
        ...records.alignmentReviews.map((record) => record.id),
        ...records.requirementReviews.map((record) => record.id),
        ...records.auditReports.map((record) => record.id),
        ...(records.sessionAudits ?? []).map((record) => record.id),
        ...records.testReports.map((record) => record.id),
        ...records.releaseNotes.map((record) => record.id),
      ]
      return {
        entries,
        conflicts,
        serviceRecordIds,
        queuedIds: options.queued.map((queued) => queued.record.id),
      }
    },
    importReview: async (reviewId: string): Promise<void> => {
      const review = reviewsByKey.get(reviewId)
      if (!review) throw new Error(`the switch knows no review ${reviewId}`)
      await put(oldReviewRecord(review))
    },
    deliverQueued: async (recordId: string): Promise<void> => {
      const queued = queuedById.get(recordId)
      if (!queued) throw new Error(`the switch knows no queued record ${recordId}`)
      await put(queued.record)
    },
    freezeOldWrites: async (): Promise<void> => {
      await options.freezeOldWrites()
    },
    restoreOldWrites: async (): Promise<void> => {
      await options.restoreOldWrites()
    },
    oldWritesAllowed: (): boolean => options.oldWritesAllowed?.() ?? false,
  }
}
