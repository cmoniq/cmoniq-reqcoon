import type {
  HumanReviewRecord,
  ReqoncileAuditRecord,
  TestResultFile,
} from "../core/types.js"
import type { RecordCollection } from "./offline/outbox.js"

/** Legacy/offline reconciliation task entry cached in the `tasks` collection. */
export interface ReqoncileTaskEntry {
  readonly id: string
  readonly srqId?: string
  readonly kind: string
  readonly status: string
  readonly scheduledAt: string
  readonly summary: string
  readonly runUrl?: string
}

/** Envelope stored in the `audits` collection (keyed by `<systemId>::<srq>`). */
export interface StoredAuditRecord {
  readonly systemId: string
  readonly audit: ReqoncileAuditRecord
}

/** Envelope stored in the `tasks` collection (keyed by `<systemId>::<taskId>`). */
export interface StoredTaskRecord {
  readonly systemId: string
  readonly task: ReqoncileTaskEntry
}

/** Envelope stored in the `reviews` collection (keyed by `<systemId>::<srq>`). */
export interface StoredReviewRecord {
  readonly systemId: string
  readonly review: HumanReviewRecord
}

/** Envelope stored in the `test-results` collection (keyed by `<systemId>`). */
export interface StoredTestResultRecord {
  readonly systemId: string
  readonly result: TestResultFile
}

export interface SyncOutcome {
  readonly collection: RecordCollection
  readonly recordId: string
  readonly state: "written" | "parked" | "pending" | "rejected"
  readonly reason?: string
}

export interface SyncReport {
  readonly serviceUrl?: string
  readonly reachable: boolean
  readonly pulled: readonly { readonly collection: RecordCollection; readonly count: number }[]
  readonly outcomes: readonly SyncOutcome[]
  readonly pending: number
  readonly parked: number
  readonly rejected: number
}

export interface CacheStatusReport {
  readonly cacheRoot: string
  readonly snapshotDir: string
  readonly outboxDir: string
  readonly serviceUrl?: string
  readonly pending: number
  readonly parked: number
  readonly rejected: number
  readonly collections: Readonly<
    Record<
      RecordCollection,
      {
        readonly snapshotDocs: number
        readonly snapshotAgeSeconds?: number
        readonly pendingOutbox: number
      }
    >
  >
}

export interface CachedStoreOptions {
  readonly workspaceRoot: string
  readonly cacheRoot?: string
  readonly serviceUrl?: string
  readonly serviceToken?: string
  readonly timeoutMs?: number
  readonly env?: NodeJS.ProcessEnv
  readonly now?: () => Date
}

export function auditRecordId(systemId: string, srq: string): string {
  return `${systemId}::${srq}`
}

export function taskRecordId(systemId: string, taskId: string): string {
  return `${systemId}::${taskId}`
}

export function reviewRecordId(systemId: string, srq: string): string {
  return `${systemId}::${srq}`
}
