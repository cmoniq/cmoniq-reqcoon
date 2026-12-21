import type { HumanReviewRecord, ReqoncileAuditRecord } from "../core/types.js"
import {
  ALL_COLLECTIONS,
  BOARD_COLLECTIONS,
  Outbox,
  collectPendingAcross,
  collectUniqueAcross,
  listCheckoutOutboxes,
  parkOutboxConflict,
  type OutboxEntry,
  type OutboxOp,
  type RecordCollection,
} from "./offline/outbox.js"
import { tryAcquireSyncLock } from "./offline/sync-lock.js"
import {
  defaultCacheRoot,
  REQCOON_SERVICE_TOKEN_ENV,
  REQCOON_SERVICE_URL_ENV,
  resolveCheckoutKey,
  resolveLayout,
  resolveServiceKey,
  type CacheLayout,
} from "./offline/paths.js"
import { SnapshotCache, type SnapshotDoc } from "./offline/snapshot.js"
import { ConflictError, RemoteReqcoonStore, StoreUnavailableError } from "./remote.js"
import {
  auditRecordId,
  reviewRecordId,
  taskRecordId,
  type CachedStoreOptions,
  type CacheStatusReport,
  type ReqoncileTaskEntry,
  type StoredAuditRecord,
  type StoredReviewRecord,
  type StoredTaskRecord,
  type SyncOutcome,
  type SyncReport,
} from "./types.js"

/**
 * Reqcoon's offline-capable record store: shared disposable snapshot + per-checkout durable
 * outbox + automatic sync on reconnect.
 */
export class CachedReqcoonStore {
  readonly layout: CacheLayout
  readonly snapshot: SnapshotCache
  readonly outbox: Outbox
  readonly remote?: RemoteReqcoonStore
  private readonly now: () => Date
  private autoSyncInFlight: Promise<SyncReport | undefined> | undefined

  constructor(options: CachedStoreOptions) {
    const env = options.env ?? process.env
    const serviceUrl = (options.serviceUrl ?? env[REQCOON_SERVICE_URL_ENV])?.trim() || undefined
    const serviceToken = (options.serviceToken ?? env[REQCOON_SERVICE_TOKEN_ENV])?.trim() || undefined
    const cacheRoot = options.cacheRoot ?? defaultCacheRoot(env)
    const checkoutKey = resolveCheckoutKey(options.workspaceRoot)
    const serviceKey = resolveServiceKey(serviceUrl)
    this.layout = resolveLayout({ root: cacheRoot, serviceKey, checkoutKey })
    this.snapshot = new SnapshotCache(this.layout.snapshotDir)
    this.outbox = new Outbox(this.layout.outboxDir, this.layout.sharedOutboxDir)
    this.now = options.now ?? (() => new Date())
    if (serviceUrl) {
      this.remote = new RemoteReqcoonStore({
        baseUrl: serviceUrl,
        ...(serviceToken ? { token: serviceToken } : {}),
        ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      })
    }
  }

  /** Record one Layer 2 audit: write to board if reachable, else queue durably in outbox. */
  async recordAudit(
    systemId: string,
    audit: ReqoncileAuditRecord,
  ): Promise<{ mode: "online" | "offline"; recordId: string }> {
    const id = auditRecordId(systemId, audit.srq)
    const payload: StoredAuditRecord = { systemId, audit }
    return this.writeRecord("audits", id, payload, "put-immutable")
  }

  /** Record a batch of Layer 2 audits and opportunistically drain the outbox if online. */
  async recordAudits(
    systemId: string,
    audits: readonly ReqoncileAuditRecord[],
  ): Promise<{ written: number; mode: "online" | "offline" }> {
    let mode: "online" | "offline" = "offline"
    for (const audit of audits) {
      const res = await this.recordAudit(systemId, audit)
      if (res.mode === "online") mode = "online"
    }
    if (mode === "online" && this.hasPendingWrites()) await this.tryAutoSync()
    return { written: audits.length, mode }
  }

  /** Record reconciliation tasks for one system. */
  async recordTasks(
    systemId: string,
    tasks: readonly ReqoncileTaskEntry[],
  ): Promise<{ written: number; mode: "online" | "offline" }> {
    let mode: "online" | "offline" = "offline"
    for (const task of tasks) {
      const id = taskRecordId(systemId, task.id)
      const payload: StoredTaskRecord = { systemId, task }
      const res = await this.writeRecord("tasks", id, payload, "put-immutable")
      if (res.mode === "online") mode = "online"
    }
    if (mode === "online" && this.hasPendingWrites()) await this.tryAutoSync()
    return { written: tasks.length, mode }
  }

  /** Record a mutable human review (revision-checked on replay). */
  async recordReview(
    systemId: string,
    review: HumanReviewRecord,
  ): Promise<{ mode: "online" | "offline"; recordId: string }> {
    const id = reviewRecordId(systemId, review.srq)
    const payload: StoredReviewRecord = { systemId, review }
    const res = await this.writeRecord("reviews", id, payload, "put-if-match")
    if (res.mode === "online" && this.hasPendingWrites()) await this.tryAutoSync()
    return res
  }

  private async writeRecord(
    collection: RecordCollection,
    recordId: string,
    value: unknown,
    op: OutboxOp,
  ): Promise<{ mode: "online" | "offline"; recordId: string }> {
    const knownRev = this.snapshot.readDocs(collection).get(recordId)?.rev
    if (this.remote) {
      try {
        const saved = await this.remote.putRecord(collection, recordId, value, {
          ...(op === "put-if-match" && knownRev ? { ifMatch: knownRev } : {}),
        })
        this.snapshot.putDoc(collection, recordId, saved.value, saved.rev)
        this.outbox.remove(collection, recordId)
        return { mode: "online", recordId }
      } catch (err) {
        if (err instanceof ConflictError) {
          this.parkConflict(collection, recordId, op, knownRev ?? "new", value, err)
          return { mode: "offline", recordId }
        }
        if (!(err instanceof StoreUnavailableError)) throw err
      }
    }

    const existing = this.outbox.get(collection, recordId)
    const ts = this.now().toISOString()
    const entry: OutboxEntry = {
      collection,
      recordId,
      op,
      base: existing?.base ?? knownRev ?? "new",
      latest: value,
      state: "pending",
      seq: existing?.seq ?? this.outbox.nextSeq(),
      createdAt: existing?.createdAt ?? ts,
      updatedAt: ts,
    }
    this.outbox.put(entry)
    return { mode: "offline", recordId }
  }

  private parkConflict(
    collection: RecordCollection,
    recordId: string,
    op: OutboxOp,
    base: string,
    refusedValue: unknown,
    err: ConflictError,
    targetOutbox: Outbox = this.outbox,
  ): void {
    parkOutboxConflict(targetOutbox, {
      collection, recordId, op, base, refusedValue, reason: err.message,
      boardRev: err.details.boardRev, boardValue: err.details.boardValue, at: this.now().toISOString(),
    })
  }

  /**
   * Read the effective audits of one system: snapshot overlaid with pending outbox writes.
   */
  readSystemAudits(systemId: string): {
    readonly audits: ReqoncileAuditRecord[]
    readonly pendingCount: number
    readonly snapshotAgeSeconds?: number
  } {
    const merged = new Map<string, ReqoncileAuditRecord>()
    for (const [, doc] of this.snapshot.readDocs<StoredAuditRecord>("audits")) {
      if (doc.value?.systemId === systemId && doc.value.audit) {
        merged.set(doc.value.audit.srq, doc.value.audit)
      }
    }
    let pendingCount = 0
    for (const entry of this.outbox.list("audits")) {
      if (entry.state !== "pending") continue
      const payload = entry.latest as StoredAuditRecord | undefined
      if (payload?.systemId === systemId && payload.audit) {
        merged.set(payload.audit.srq, payload.audit)
        pendingCount++
      }
    }
    const age = this.snapshot.ageSeconds("audits", this.now())
    return {
      audits: [...merged.values()],
      pendingCount,
      ...(age !== undefined ? { snapshotAgeSeconds: age } : {}),
    }
  }

  /**
   * Read the effective reconciliation tasks of one system: snapshot overlaid with pending outbox.
   */
  readSystemTasks(systemId: string): {
    readonly tasks: ReqoncileTaskEntry[]
    readonly pendingCount: number
  } {
    const merged = new Map<string, ReqoncileTaskEntry>()
    for (const [, doc] of this.snapshot.readDocs<StoredTaskRecord>("tasks")) {
      if (doc.value?.systemId === systemId && doc.value.task) {
        merged.set(doc.value.task.id, doc.value.task)
      }
    }
    let pendingCount = 0
    for (const entry of this.outbox.list("tasks")) {
      if (entry.state !== "pending") continue
      const payload = entry.latest as StoredTaskRecord | undefined
      if (payload?.systemId === systemId && payload.task) {
        merged.set(payload.task.id, payload.task)
        pendingCount++
      }
    }
    return { tasks: [...merged.values()], pendingCount }
  }

  /** Every checkout outbox under this cache root, starting with the current checkout. */
  listOutboxes(): Outbox[] {
    return listCheckoutOutboxes(this.layout.root, this.outbox, this.layout.checkoutDir)
  }

  /** Whether any shared or legacy checkout outbox holds pending writes. */
  hasPendingWrites(): boolean {
    return collectPendingAcross(this.listOutboxes()).length > 0
  }

  /** Inspect local cache and outbox state across all checkouts without touching the network. */
  status(): CacheStatusReport {
    const allOutbox = collectUniqueAcross(this.listOutboxes()).map(({ entry }) => entry)
    type CollectionStatus = { snapshotDocs: number; snapshotAgeSeconds?: number; pendingOutbox: number }
    const collections = {} as Record<RecordCollection, CollectionStatus>
    for (const col of ALL_COLLECTIONS) {
      const docs = this.snapshot.readDocs(col)
      const age = this.snapshot.ageSeconds(col, this.now())
      const pending = allOutbox.filter((e) => e.collection === col && e.state === "pending").length
      collections[col] = {
        snapshotDocs: docs.size,
        ...(age !== undefined ? { snapshotAgeSeconds: age } : {}),
        pendingOutbox: pending,
      }
    }
    return {
      cacheRoot: this.layout.root,
      snapshotDir: this.layout.snapshotDir,
      outboxDir: this.layout.sharedOutboxDir,
      ...(this.remote ? { serviceUrl: this.remote.url } : {}),
      pending: allOutbox.filter((e) => e.state === "pending").length,
      parked: allOutbox.filter((e) => e.state === "parked").length,
      rejected: allOutbox.filter((e) => e.state === "rejected").length,
      collections,
    }
  }

  /** Pull latest snapshot and replay pending entries across shared and legacy checkout outboxes. */
  async sync(options: { dryRun?: boolean } = {}): Promise<SyncReport> {
    if (this.autoSyncInFlight) await this.autoSyncInFlight
    return await this.runSync(options)
  }

  private async runSync(options: { dryRun?: boolean } = {}): Promise<SyncReport> {
    const outboxes = this.listOutboxes()
    const pendingItems = collectPendingAcross(outboxes)
    const baseCounts = () => {
      const all = collectUniqueAcross(outboxes).map(({ entry }) => entry)
      return {
        pending: all.filter((e) => e.state === "pending").length,
        parked: all.filter((e) => e.state === "parked").length,
        rejected: all.filter((e) => e.state === "rejected").length,
      }
    }
    if (options.dryRun) {
      return {
        ...(this.remote ? { serviceUrl: this.remote.url } : {}),
        reachable: this.remote ? await this.remote.isReachable() : false,
        pulled: [],
        outcomes: pendingItems.map(({ entry: e }) => ({ collection: e.collection, recordId: e.recordId, state: "pending" as const })),
        ...baseCounts(),
      }
    }
    if (!this.remote) {
      const reason = `No remote service configured (set ${REQCOON_SERVICE_URL_ENV})`
      return {
        reachable: false,
        pulled: [],
        outcomes: pendingItems.map(({ entry: e }) => ({ collection: e.collection, recordId: e.recordId, state: "pending" as const, reason })),
        ...baseCounts(),
      }
    }

    const pulled: { collection: RecordCollection; count: number }[] = []
    try {
      const pulledAt = this.now().toISOString()
      for (const col of BOARD_COLLECTIONS) {
        const records = await this.remote.listRecords(col)
        const map = new Map<string, SnapshotDoc<unknown>>()
        for (const rec of records) {
          map.set(rec.id, { value: rec.value, ...(rec.rev ? { rev: rec.rev } : {}) })
        }
        this.snapshot.replaceDocs(col, map, pulledAt)
        pulled.push({ collection: col, count: map.size })
      }
    } catch (err) {
      if (err instanceof StoreUnavailableError) {
        return {
          serviceUrl: this.remote.url,
          reachable: false,
          pulled,
          outcomes: pendingItems.map(({ entry: e }) => ({
            collection: e.collection,
            recordId: e.recordId,
            state: "pending" as const,
            reason: err.message,
          })),
          ...baseCounts(),
        }
      }
      throw err
    }

    const outcomes: SyncOutcome[] = []
    for (const { outbox, entry } of pendingItems) {
      if (!BOARD_COLLECTIONS.includes(entry.collection)) continue
      try {
        const saved = await this.remote.putRecord(entry.collection, entry.recordId, entry.latest, {
          ...(entry.op === "put-if-match" && entry.base !== "new" ? { ifMatch: entry.base } : {}),
        })
        this.snapshot.putDoc(entry.collection, entry.recordId, saved.value, saved.rev)
        outbox.remove(entry.collection, entry.recordId)
        outcomes.push({ collection: entry.collection, recordId: entry.recordId, state: "written" })
      } catch (err) {
        if (err instanceof ConflictError) {
          if (entry.op === "put-immutable") {
            outbox.remove(entry.collection, entry.recordId)
            outcomes.push({ collection: entry.collection, recordId: entry.recordId, state: "written", reason: "already present on board" })
            continue
          }
          this.parkConflict(entry.collection, entry.recordId, entry.op, entry.base, entry.latest, err, outbox)
          outcomes.push({ collection: entry.collection, recordId: entry.recordId, state: "parked", reason: err.message })
        } else if (err instanceof StoreUnavailableError) {
          outcomes.push({ collection: entry.collection, recordId: entry.recordId, state: "pending", reason: err.message })
          break
        } else {
          throw err
        }
      }
    }

    return { serviceUrl: this.remote.url, reachable: true, pulled, outcomes, ...baseCounts() }
  }

  /**
   * Single-flight, lockfile-guarded automatic sync on reconnect (matches rattorney).
   * Never throws if offline or if another active process holds `.sync.lock`.
   */
  async tryAutoSync(): Promise<SyncReport | undefined> {
    if (!this.remote) return undefined
    if (this.autoSyncInFlight) return await this.autoSyncInFlight
    const run = (async (): Promise<SyncReport | undefined> => {
      const release = tryAcquireSyncLock(this.layout.snapshotDir, this.now)
      if (!release) return undefined
      try {
        const report = await this.runSync()
        return report.reachable ? report : undefined
      } catch {
        return undefined
      } finally {
        release()
      }
    })()
    this.autoSyncInFlight = run
    try {
      return await run
    } finally {
      if (this.autoSyncInFlight === run) this.autoSyncInFlight = undefined
    }
  }
}
