/**
 * The runner of the switch against the real service.
 *
 * The rehearsal walks the switch with invented data and the comparison shows what it
 * would import. This runner does the real thing: it reads the old reviews of the
 * directories it is given, takes the queued records of the checkouts, opens the window in
 * which no new review is written, runs the steps of the switch against the service and
 * closes the window again.
 *
 * It stops on every conflict and it goes back when a step fails: the records that were
 * written stay where they are, the old system writes again beside them, and no record is
 * deleted. The clients are pointed at the service by the operator — the runner names that
 * in its report, because a marker cannot reach a machine that does not read it.
 */

import { collectPendingAcross, collectUniqueAcross, RECORDS_COLLECTION } from "../store/offline/outbox.js"
import type { Outbox, OutboxEntry } from "../store/offline/outbox.js"
import { RecordsUnavailableError } from "./errors.js"
import { mapLegacyRecord } from "./legacy-record.js"
import { offlineStore } from "./offline-cache.js"
import type { RecordsRecord } from "./model.js"
import { readOldHumanReviews } from "./review-import.js"
import { rollbackSwitch, runSwitch } from "./switch.js"
import type {
  SwitchConflict,
  SwitchOutcome,
  SwitchStepReport,
  SwitchWorld,
} from "./switch.js"
import { serviceSwitchWorld } from "./switch-world.js"
import type { QueuedSwitchRecord } from "./switch-world.js"
import {
  closeSwitchWindow,
  openSwitchWindow,
  SWITCH_WINDOW_ENV,
  switchWindowIsOpen,
  switchWindowPath,
} from "./switch-window.js"

/** The settings of the runner. */
interface SwitchRunOptions {
  /** The directories with the old reviews — the state of the remote server and the copies. */
  readonly reviewDirectories: readonly string[]
  /** Where the service listens. */
  readonly endpoint: string
  /** The access of the client that writes — the developer. */
  readonly access: string
  /** The root of the workspace — the outboxes of the checkouts live under it. */
  readonly workspaceRoot?: string
  /** Where the marker of the window goes. */
  readonly windowPath?: string
}

/** What the runner did. */
interface SwitchRunReport {
  /** The steps of the switch and their state. */
  readonly steps: readonly SwitchStepReport[]
  /** The number of the old reviews that were read. */
  readonly oldReviews: number
  /** The ids of the imported reviews. */
  readonly imported: readonly string[]
  /** The ids of the records that the outboxes handed over. */
  readonly delivered: readonly string[]
  /** The conflicts that stopped the switch. */
  readonly conflicts: readonly SwitchConflict[]
  /** The records the service does not hold. */
  readonly missing: readonly string[]
  /** Who writes now — the old system, nobody, or the service. */
  readonly writer: "old" | "none" | "new"
  /** Whether the switch reached the cutover. */
  readonly cutOver: boolean
  /** The records that still wait in the outboxes. */
  readonly pending: number
  /** The records that are parked in the outboxes. */
  readonly parked: number
  /** The marker of the window and whether it is open. */
  readonly window: { readonly path: string; readonly open: boolean }
}

/** The failure of the runner of the switch. */
class SwitchRunError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SwitchRunError"
  }
}

/**
 * Run the switch against the real service.
 *
 * The order is the order of the switch: the comparison first, then the window, then the
 * import, then the outboxes, then the check, then the cutover. A conflict stops the
 * switch before a single review is written, and a failure of a later step goes back.
 */
export async function runSwitchAgainstService(
  options: SwitchRunOptions,
): Promise<SwitchRunReport> {
  const windowPath = options.windowPath ?? switchWindowPath()
  if (!windowPath) {
    throw new SwitchRunError(
      `the switch needs the marker of the window: --window <file> or ${SWITCH_WINDOW_ENV}`,
    )
  }
  const reviews = readOldHumanReviews([...options.reviewDirectories])
  const store = offlineStore({ workspaceRoot: options.workspaceRoot })
  const outboxes = store.listOutboxes()

  const pendingEntries = new Map<string, { outbox: Outbox; entry: OutboxEntry }>()
  const queuedById = new Map<string, QueuedSwitchRecord>()
  for (const { outbox, entry } of collectPendingAcross(outboxes, RECORDS_COLLECTION)) {
    const latest = entry.latest as RecordsRecord | undefined
    if (!latest || typeof latest.id !== "string") continue
    const record = mapLegacyRecord(latest)
    pendingEntries.set(record.id, { outbox, entry })
    queuedById.set(record.id, { id: record.id, record })
  }
  const queued = [...queuedById.values()]

  const world = serviceSwitchWorld({
    endpoint: options.endpoint,
    access: options.access,
    reviews,
    queued,
    freezeOldWrites: async () => {
      openSwitchWindow(windowPath, {
        openedAt: new Date().toISOString(),
        endpoint: options.endpoint,
        reviews: reviews.length,
        queued: queued.length,
      })
    },
    restoreOldWrites: async () => {
      closeSwitchWindow(windowPath)
    },
    oldWritesAllowed: () => !switchWindowIsOpen(windowPath),
  })

  // The outbox is the book of the writes that wait: a record that the service took
  // leaves it, and a record the service refuses is parked with its reason.
  const withOutbox: SwitchWorld = {
    ...world,
    deliverQueued: async (recordId: string): Promise<void> => {
      const pending = pendingEntries.get(recordId)
      try {
        await world.deliverQueued(recordId)
      } catch (error) {
        if (pending && !(error instanceof RecordsUnavailableError)) {
          pending.outbox.put({
            ...pending.entry,
            state: "parked",
            reason: error instanceof Error ? error.message : String(error),
            updatedAt: new Date().toISOString(),
          })
        }
        throw error
      }
      const delivered = queuedById.get(recordId)
      if (delivered) store.snapshot.putDoc(RECORDS_COLLECTION, recordId, delivered.record)
      pending?.outbox.remove(RECORDS_COLLECTION, pending.entry.recordId)
    },
  }

  const outcome: SwitchOutcome = await runSwitch({ world: withOutbox })
  if (!outcome.cutOver) {
    await rollbackSwitch(withOutbox)
  }
  closeSwitchWindow(windowPath)

  const entries = collectUniqueAcross(outboxes, RECORDS_COLLECTION).map(({ entry }) => entry)
  return {
    steps: outcome.steps,
    oldReviews: reviews.length,
    imported: outcome.imported,
    delivered: outcome.delivered,
    conflicts: outcome.conflicts,
    missing: outcome.missing,
    writer: outcome.writer,
    cutOver: outcome.cutOver,
    pending: entries.filter((entry) => entry.state === "pending").length,
    parked: entries.filter((entry) => entry.state === "parked").length,
    window: { path: windowPath, open: switchWindowIsOpen(windowPath) },
  }
}
