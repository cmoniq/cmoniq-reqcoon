import { collectPendingAcross, collectUniqueAcross, RECORDS_COLLECTION } from "../store/offline/outbox.js"
import type { OutboxEntry } from "../store/offline/outbox.js"
import { CachedReqcoonStore } from "../store/sync.js"
import { RecordsUnavailableError } from "./errors.js"
import { mapLegacyRecord } from "./legacy-record.js"
import type { LegacyHumanReviewRecord } from "./legacy-record.js"
import type { RecordsPutOutcome } from "./client.js"
import type { RecordsRecord } from "./model.js"

/**
 * The local cache of the records of the service.
 *
 * The service of the records is the only place of the records. This cache is not a second
 * place: it is the disposable snapshot of what the service last gave us, plus the durable
 * outbox of the writes that wait for the service to return (D61, `docs/offline-mode.md`).
 *
 * The records of the service are content-addressed, so one collection holds all of them and
 * the id of a record is the hash of its content. A record that is queued twice replaces its
 * own entry instead of multiplying files.
 */

/** The settings of the local cache. */
interface OfflineCacheOptions {
  /** The workspace the cache belongs to — the checkout whose outbox carries the writes. */
  readonly workspaceRoot?: string
  /** The environment that names the cache root. */
  readonly env?: NodeJS.ProcessEnv
}

/** The local cache of the records of this checkout. */
export function offlineStore(options: OfflineCacheOptions = {}): CachedReqcoonStore {
  return new CachedReqcoonStore({
    workspaceRoot: options.workspaceRoot ?? process.cwd(),
    ...(options.env ? { env: options.env } : {}),
  })
}

/**
 * The records of the local cache: the snapshot with the queued writes on top of it.
 *
 * The queued writes win over the snapshot: a record that was written while the service was
 * away is newer than the one the service gave us before it went. A queued record of an old
 * name is mapped to the name the service knows now, so that the client never sees a kind
 * that the service would refuse.
 */
export function readCachedRecords(store: CachedReqcoonStore): readonly RecordsRecord[] {
  const records = new Map<string, RecordsRecord>()
  for (const [id, doc] of store.snapshot.readDocs<RecordsRecord>(RECORDS_COLLECTION)) {
    if (isRecord(doc.value)) records.set(id, doc.value)
  }
  for (const entry of store.outbox.list(RECORDS_COLLECTION)) {
    if (entry.state !== "pending") continue
    const record = entry.latest as RecordsRecord | LegacyHumanReviewRecord | undefined
    if (isRecord(record)) {
      const mapped = mapLegacyRecord(record)
      records.set(mapped.id, mapped)
    }
  }
  return [...records.values()]
}

/**
 * The records that wait in the durable outbox of this checkout.
 *
 * The outbox holds the writes that the service has not confirmed yet. A record that
 * waits is provisional: it is there, and it is not final — so a reader shows it as such
 * instead of as a result (SRQ-REQ-084).
 */
export function readPendingRecords(store: CachedReqcoonStore): readonly RecordsRecord[] {
  const records = new Map<string, RecordsRecord>()
  for (const { entry } of collectPendingAcross(store.listOutboxes(), RECORDS_COLLECTION)) {
    const record = entry.latest as RecordsRecord | LegacyHumanReviewRecord | undefined
    if (!isRecord(record)) continue
    const mapped = mapLegacyRecord(record)
    records.set(mapped.id, mapped)
  }
  return [...records.values()]
}

/** Keep the records the service gave us, so that they are there while it is away. */
export function cacheRecords(store: CachedReqcoonStore, records: readonly RecordsRecord[]): void {
  if (records.length === 0) return
  const docs = store.snapshot.readDocs<RecordsRecord>(RECORDS_COLLECTION)
  let changed = false
  for (const record of records) {
    if (!isRecord(record)) continue
    const mapped = mapLegacyRecord(record)
    docs.set(mapped.id, { value: mapped })
    changed = true
  }
  if (!changed) return
  store.snapshot.replaceDocs(RECORDS_COLLECTION, docs, new Date().toISOString())
}

/** A record that waits in the durable outbox of this checkout. */
interface QueuedRecord {
  /** The record as it waits. */
  readonly record: RecordsRecord
  /** The id of the record — the hash of its content. */
  readonly recordId: string
}

/**
 * Queue a record in the durable outbox of this checkout.
 *
 * The write is atomic: the record is either in the outbox or it is nowhere, so a crash
 * never leaves a half-written record behind.
 */
export function queueRecord(store: CachedReqcoonStore, record: RecordsRecord): QueuedRecord {
  const existing = store.outbox.get(RECORDS_COLLECTION, record.id)
  const now = new Date().toISOString()
  store.outbox.put({
    collection: RECORDS_COLLECTION,
    recordId: record.id,
    op: "put-immutable",
    base: "new",
    latest: record,
    state: "pending",
    seq: existing?.seq ?? store.outbox.nextSeq(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  })
  return { record, recordId: record.id }
}

/**
 * The answer of the guard of a replay: the record may go to the service, or it may not.
 *
 * The guard is asked before a queued record is delivered. It is the place where the
 * client knows more than the service does: an acceptance that was made against a text
 * that has changed since is refused here and parked as a conflict, instead of reaching
 * the service and being accepted there (SRQ-REQ-079).
 */
export type RecordsReplayGuard = (
  record: RecordsRecord,
) => Promise<{ readonly ok: true } | { readonly ok: false; readonly reason: string }>

/**
 * Replay the queued records into the service.
 *
 * The records are delivered in the order they were queued. A record that the service
 * refuses is parked with its reason — the work is not lost, and a developer decides what
 * happens to it. A record that cannot be delivered at all (the service went away again)
 * stays queued for the next try.
 *
 * A queued record of an old name is delivered under the new name and only under that one:
 * the old entry leaves the outbox with it, so the service never sees the review twice.
 *
 * A guard may hold a record back: a record it refuses is parked with the reason of the
 * refusal, exactly as a record the service refuses is parked.
 */
export async function replayQueuedRecords(
  store: CachedReqcoonStore,
  put: (record: RecordsRecord) => Promise<RecordsPutOutcome | "skipped">,
  guard?: RecordsReplayGuard,
): Promise<{ written: number; pending: number; parked: number }> {
  const outboxes = store.listOutboxes()
  let written = 0
  // The order of the parents comes before the order of the clock: a setup before its run,
  // a run before its events, and the version a benchmark names before the setup that
  // names it. The events of a run keep the order they were queued in, because the service
  // refuses an event that comes before the event it needs (SRQ-REQ-084).
  const pending = collectPendingAcross(outboxes, RECORDS_COLLECTION)
    .map((item, index) => ({ item, index }))
    .sort(
      (left, right) =>
        replayDepth(left.item.entry) - replayDepth(right.item.entry) || left.index - right.index,
    )
    .map(({ item }) => item)
  for (const { outbox, entry } of pending) {
    const record = entry.latest as RecordsRecord | LegacyHumanReviewRecord | undefined
    if (!isRecord(record)) {
      outbox.remove(RECORDS_COLLECTION, entry.recordId)
      continue
    }
    const mapped = mapLegacyRecord(record)
    if (guard) {
      const verdict = await guard(mapped)
      if (!verdict.ok) {
        outbox.put({
          ...entry,
          state: "parked",
          reason: verdict.reason,
          updatedAt: new Date().toISOString(),
        })
        continue
      }
    }
    let outcome: RecordsPutOutcome | "skipped"
    try {
      outcome = await put(mapped)
    } catch (error) {
      if (error instanceof RecordsUnavailableError) break
      outbox.put({
        ...entry,
        state: "parked",
        reason: error instanceof Error ? error.message : String(error),
        updatedAt: new Date().toISOString(),
      })
      continue
    }
    if (outcome === "skipped") continue
    if (outcome === "queued") break
    store.snapshot.putDoc(RECORDS_COLLECTION, mapped.id, mapped)
    outbox.remove(RECORDS_COLLECTION, entry.recordId)
    written++
  }
  const entries = collectUniqueAcross(outboxes, RECORDS_COLLECTION).map(({ entry }) => entry)
  return {
    written,
    pending: entries.filter((entry) => entry.state === "pending").length,
    parked: entries.filter((entry) => entry.state === "parked").length,
  }
}

/** Whether a value is a record of the service — it has a kind and an id. */
function isRecord(value: unknown): value is RecordsRecord | LegacyHumanReviewRecord {
  if (typeof value !== "object" || value === null) return false
  const candidate = value as { kind?: unknown; id?: unknown }
  return typeof candidate.kind === "string" && typeof candidate.id === "string"
}

/**
 * The depth of a queued record in the tree of its parents.
 *
 * The depth is what the replay sorts by: a record comes after the parent it names. The
 * records of one depth keep the order they were queued in — the events of a run are
 * ordered by their life, not by their id.
 */
function replayDepth(entry: OutboxEntry): number {
  const record = entry.latest as { kind?: unknown } | undefined
  switch (record?.kind) {
    case "system-version":
    case "prompt-version":
      return 0
    case "benchmark-setup":
    case "proposal":
      return 1
    case "benchmark-run":
    case "proposal-decision":
      return 2
    case "benchmark-event":
      return 3
    default:
      return 1
  }
}
