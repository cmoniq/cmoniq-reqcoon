import { readdirSync } from "node:fs"
import { join } from "node:path"
import { ensureDir, readJson, removeFile, writeJsonAtomic } from "./files.js"
import { listCheckoutKeys } from "./paths.js"

/**
 * The collection that holds the records of the service of the records.
 *
 * The records of the service are content-addressed — the id of a record is the hash of its
 * content — so one collection holds all of them and the kind of a record stays in the
 * record itself.
 */
export const RECORDS_COLLECTION = "records" as const

/** The record collections stored in Reqcoon's offline cache and outbox. */
export type RecordCollection =
  | "audits"
  | "tasks"
  | "test-results"
  | "reviews"
  | typeof RECORDS_COLLECTION

export const ALL_COLLECTIONS: readonly RecordCollection[] = [
  "audits",
  "tasks",
  "test-results",
  "reviews",
  RECORDS_COLLECTION,
]

/**
 * The collections the remote server service of the older plan knows.
 *
 * The records of the service of the records speak another protocol: they are written and
 * replayed by the client of that service, not by the remote server client of this cache.
 */
export const BOARD_COLLECTIONS: readonly RecordCollection[] = [
  "audits",
  "tasks",
  "test-results",
  "reviews",
]

/** The state of a queued write. */
export type OutboxState = "pending" | "parked" | "applied" | "rejected"

/**
 * What kind of write the entry carries:
 * - `put-immutable`: append-only records (`audits`, `tasks`, `test-results`) — idempotent replay, never conflicts.
 * - `put-if-match`: mutable records (`reviews`) — revision-checked replay; conflicts are parked.
 */
export type OutboxOp = "put-immutable" | "put-if-match"

/** A refused mutable write kept with both versions until a developer resolves it. */
export interface ParkedConflict {
  readonly recordId: string
  readonly collection: RecordCollection
  readonly base: string
  readonly boardRev?: string
  readonly boardValue?: unknown
  readonly refusedValue: unknown
  readonly reason: string
  readonly at: string
}

/** One queued write in the durable outbox. */
export interface OutboxEntry {
  readonly collection: RecordCollection
  readonly recordId: string
  readonly op: OutboxOp
  /** Board revision the write started from, or `"new"` for a new record. */
  readonly base: string
  readonly latest: unknown
  readonly state: OutboxState
  readonly reason?: string
  /** Monotonic creation order; replay follows this order. */
  readonly seq: number
  readonly createdAt: string
  readonly updatedAt: string
  readonly conflict?: ParkedConflict
}

/** Stable key of an outbox entry. */
export function outboxKey(collection: RecordCollection, recordId: string): string {
  return `${collection}/${encodeURIComponent(recordId)}`
}

/**
 * The durable half of the offline cache: one file per record, written atomically.
 *
 * Mirrors rattorney's `Outbox`: writing the same record twice while offline updates its
 * single outbox entry with the latest content without multiplying files.
 */
export class Outbox {
  constructor(
    private readonly dir: string,
    private readonly sharedDir?: string,
  ) {}

  private collectionDir(collection: RecordCollection): string {
    return join(this.sharedDir ?? this.dir, collection)
  }

  private legacyCollectionDir(collection: RecordCollection): string | undefined {
    return this.sharedDir ? join(this.dir, collection) : undefined
  }

  private file(collection: RecordCollection, recordId: string): string {
    return join(this.collectionDir(collection), `${encodeURIComponent(recordId)}.json`)
  }

  private legacyFile(collection: RecordCollection, recordId: string): string | undefined {
    const legacy = this.legacyCollectionDir(collection)
    return legacy ? join(legacy, `${encodeURIComponent(recordId)}.json`) : undefined
  }

  /** Every entry of the outbox, in replay order (`seq`). */
  list(collection?: RecordCollection): OutboxEntry[] {
    const collections = collection ? [collection] : ALL_COLLECTIONS
    const byKey = new Map<string, OutboxEntry>()
    const readDir = (dir: string, col: RecordCollection) => {
      let files: string[]
      try {
        files = readdirSync(dir)
      } catch {
        return
      }
      for (const file of files) {
        if (!file.endsWith(".json")) continue
        const entry = readJson<OutboxEntry>(join(dir, file))
        if (!entry) continue
        const key = `${col}/${entry.recordId}`
        if (!byKey.has(key)) byKey.set(key, entry)
      }
    }
    for (const col of collections) {
      readDir(this.collectionDir(col), col)
      const legacy = this.legacyCollectionDir(col)
      if (legacy) readDir(legacy, col)
    }
    return [...byKey.values()].sort((a, b) => a.seq - b.seq)
  }

  get(collection: RecordCollection, recordId: string): OutboxEntry | undefined {
    const primary = readJson<OutboxEntry>(this.file(collection, recordId))
    if (primary) return primary
    const legacy = this.legacyFile(collection, recordId)
    return legacy ? readJson<OutboxEntry>(legacy) : undefined
  }

  put(entry: OutboxEntry): void {
    ensureDir(this.collectionDir(entry.collection))
    writeJsonAtomic(this.file(entry.collection, entry.recordId), entry)
    const legacy = this.legacyFile(entry.collection, entry.recordId)
    if (legacy) removeFile(legacy)
  }

  remove(collection: RecordCollection, recordId: string): void {
    removeFile(this.file(collection, recordId))
    const legacy = this.legacyFile(collection, recordId)
    if (legacy) removeFile(legacy)
  }

  pending(): OutboxEntry[] {
    return this.list().filter((entry) => entry.state === "pending")
  }

  parked(): OutboxEntry[] {
    return this.list().filter((entry) => entry.state === "parked")
  }

  /** Durable monotonic sequence counter so replay order survives restarts. */
  nextSeq(): number {
    const seqDir = this.sharedDir ?? this.dir
    ensureDir(seqDir)
    const file = join(seqDir, "seq.json")
    const current = readJson<{ next: number }>(file)?.next ?? 1
    writeJsonAtomic(file, { next: current + 1 })
    return current
  }
}

/** One queued outbox entry paired with the checkout outbox that owns it. */
interface CheckoutOutboxItem {
  readonly outbox: Outbox
  readonly entry: OutboxEntry
}

/**
 * List every checkout outbox under `<root>/checkouts/`, starting with the current checkout.
 *
 * Ensures `reqcoon sync` and `cache-status` cover writes queued in other checkouts,
 * including worktrees deleted after offline landing.
 */
export function listCheckoutOutboxes(root: string, currentOutbox: Outbox, currentCheckoutDir: string): Outbox[] {
  const seen = new Set<string>([currentCheckoutDir])
  const all: Outbox[] = [currentOutbox]
  for (const key of listCheckoutKeys(root)) {
    const dir = join(root, "checkouts", key)
    if (seen.has(dir)) continue
    seen.add(dir)
    all.push(new Outbox(join(dir, "outbox")))
  }
  return all
}

/** Collect every unique entry across the shared outbox and all legacy checkout outboxes. */
export function collectUniqueAcross(
  outboxes: readonly Outbox[],
  collection?: RecordCollection,
  predicate?: (entry: OutboxEntry) => boolean,
): CheckoutOutboxItem[] {
  const seen = new Set<string>()
  const items: CheckoutOutboxItem[] = []
  for (const outbox of outboxes) {
    for (const entry of outbox.list(collection)) {
      if (predicate && !predicate(entry)) continue
      const key = `${entry.collection}/${entry.recordId}`
      if (seen.has(key)) continue
      seen.add(key)
      items.push({ outbox, entry })
    }
  }
  return items.sort((a, b) => a.entry.createdAt.localeCompare(b.entry.createdAt) || a.entry.seq - b.entry.seq)
}

/** Collect every pending entry across all outboxes in chronological replay order. */
export function collectPendingAcross(outboxes: readonly Outbox[], collection?: RecordCollection): CheckoutOutboxItem[] {
  return collectUniqueAcross(outboxes, collection, (entry) => entry.state === "pending")
}

/** Park a refused mutable write on its owning outbox with both versions preserved. */
export function parkOutboxConflict(
  outbox: Outbox,
  params: {
    collection: RecordCollection
    recordId: string
    op: OutboxOp
    base: string
    refusedValue: unknown
    reason: string
    boardRev?: string
    boardValue?: unknown
    at: string
  },
): void {
  const existing = outbox.get(params.collection, params.recordId)
  const base = existing?.base ?? params.base
  outbox.put({
    collection: params.collection,
    recordId: params.recordId,
    op: params.op,
    base,
    latest: params.refusedValue,
    state: "parked",
    reason: params.reason,
    seq: existing?.seq ?? outbox.nextSeq(),
    createdAt: existing?.createdAt ?? params.at,
    updatedAt: params.at,
    conflict: {
      recordId: params.recordId,
      collection: params.collection,
      base,
      ...(params.boardRev ? { boardRev: params.boardRev } : {}),
      ...(params.boardValue !== undefined ? { boardValue: params.boardValue } : {}),
      refusedValue: params.refusedValue,
      reason: params.reason,
      at: params.at,
    },
  })
}
