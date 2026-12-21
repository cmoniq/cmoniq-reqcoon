import { rollbackSwitch, runSwitch, SWITCH_STEPS } from "./switch.js"
import type {
  SwitchComparison,
  SwitchPlanEntry,
  SwitchStep,
  SwitchStepReport,
  SwitchWorld,
} from "./switch.js"

/**
 * The rehearsal of the switch.
 *
 * The rehearsal runs the switch against invented data: every step of the switch fails
 * once, and the rehearsal watches what the failure leaves behind. Two things have to
 * hold every time: no record is lost on the way back, and the old system and the
 * service never write at the same time.
 */

/** One write of the rehearsal, with the state of the old system at that moment. */
interface RehearsalWrite {
  /** Whether the old system or the service wrote. */
  readonly kind: "old" | "new"
  /** The id of the record that was written. */
  readonly id: string
  /** Whether the old system would have accepted a write at that moment. */
  readonly oldAllowed: boolean
}

/** The state of the world of the rehearsal. */
interface RehearsalWorldState {
  /** The reviews of the old system — invented data. */
  readonly reviews: readonly { readonly id: string; readonly recordId: string }[]
  /** The queued records of the checkouts — invented data. */
  readonly queued: readonly { readonly id: string; readonly recordId: string }[]
  /** The records the service holds. */
  readonly serviceRecords: Set<string>
  /** Whether the old system accepts a new review. */
  oldAllowed: boolean
  /** Every write of the run, in the order it happened. */
  readonly writes: RehearsalWrite[]
}

/** What one run of the rehearsal found. */
interface RehearsalCase {
  /** The step the fault was injected at — `none` for the run without a fault. */
  readonly faultAt: SwitchStep | "none"
  /** The steps of the switch and what they did. */
  readonly steps: readonly SwitchStepReport[]
  /** The number of records the service held before the run. */
  readonly recordsBefore: number
  /** The number of records the service holds after the way back. */
  readonly recordsAfter: number
  /** Whether every record that was written is still there. */
  readonly keptEveryRecord: boolean
  /** Whether the old system was closed while the service was written. */
  readonly oldClosedWhileTheServiceWrote: boolean
  /** Whether the old system accepts a new review again after the way back. */
  readonly oldWritesAllowedAfterRollback: boolean
  /** Whether the switch reached the cutover. */
  readonly cutOver: boolean
}

/** What the rehearsal found. */
interface RehearsalReport {
  /** Every run of the rehearsal. */
  readonly cases: readonly RehearsalCase[]
  /** Whether no run lost a record on the way back. */
  readonly noRecordLost: boolean
  /** Whether no run had two writers at the same time. */
  readonly noTwoWritersAtOnce: boolean
  /** Whether every run of the rehearsal held. */
  readonly ok: boolean
}

/**
 * Build the world of the rehearsal with invented data.
 *
 * The data is invented on purpose: the rehearsal must never read a real review, and it
 * must never write into a real service.
 */
export function createRehearsalWorld(): {
  readonly world: SwitchWorld
  readonly state: RehearsalWorldState
} {
  const state: RehearsalWorldState = {
    reviews: [
      { id: "old-review-1", recordId: "record-review-1" },
      { id: "old-review-2", recordId: "record-review-2" },
    ],
    queued: [
      { id: "queued-1", recordId: "record-queued-1" },
      { id: "queued-2", recordId: "record-queued-2" },
    ],
    serviceRecords: new Set<string>(),
    oldAllowed: true,
    writes: [],
  }

  const world: SwitchWorld = {
    compare: async (): Promise<SwitchComparison> => {
      const entries: SwitchPlanEntry[] = state.reviews
        .filter((review) => !state.serviceRecords.has(review.recordId))
        .map((review) => ({ reviewId: review.id, recordId: review.recordId }))
      return {
        entries,
        conflicts: [],
        serviceRecordIds: [...state.serviceRecords],
        queuedIds: state.queued
          .filter((queued) => !state.serviceRecords.has(queued.recordId))
          .map((queued) => queued.recordId),
      }
    },
    importReview: async (reviewId: string): Promise<void> => {
      const review = state.reviews.find((entry) => entry.id === reviewId)
      if (!review) throw new Error(`the rehearsal knows no review ${reviewId}`)
      state.serviceRecords.add(review.recordId)
      state.writes.push({ kind: "new", id: review.recordId, oldAllowed: state.oldAllowed })
    },
    deliverQueued: async (recordId: string): Promise<void> => {
      const queued = state.queued.find((entry) => entry.recordId === recordId)
      if (!queued) throw new Error(`the rehearsal knows no queued record ${recordId}`)
      state.serviceRecords.add(queued.recordId)
      state.writes.push({ kind: "new", id: queued.recordId, oldAllowed: state.oldAllowed })
    },
    freezeOldWrites: async (): Promise<void> => {
      state.oldAllowed = false
    },
    restoreOldWrites: async (): Promise<void> => {
      state.oldAllowed = true
    },
    oldWritesAllowed: (): boolean => state.oldAllowed,
  }

  return { world, state }
}

/**
 * Run the rehearsal: the switch without a fault, and then once per step with the fault
 * injected there.
 *
 * Every run ends with the way back, and the rehearsal checks the two rules: the records
 * that were written are still there, and the old system was closed while the service
 * was written.
 */
export async function rehearseSwitch(): Promise<RehearsalReport> {
  const cases: RehearsalCase[] = []

  /** Run the switch once, with a fault at the given step, and check what it left. */
  const run = async (faultAt: SwitchStep | undefined): Promise<RehearsalCase> => {
    const { world, state } = createRehearsalWorld()
    const recordsBefore = state.serviceRecords.size
    const outcome = await runSwitch({ world, ...(faultAt ? { faultAt } : {}) })
    const written = state.writes.map((write) => write.id)
    await rollbackSwitch(world)
    const keptEveryRecord = written.every((id) => state.serviceRecords.has(id))
    const oldClosedWhileTheServiceWrote = state.writes
      .filter((write) => write.kind === "new")
      .every((write) => !write.oldAllowed)
    return {
      faultAt: faultAt ?? "none",
      steps: outcome.steps,
      recordsBefore,
      recordsAfter: state.serviceRecords.size,
      keptEveryRecord,
      oldClosedWhileTheServiceWrote,
      oldWritesAllowedAfterRollback: world.oldWritesAllowed(),
      cutOver: outcome.cutOver,
    }
  }

  cases.push(await run(undefined))
  for (const step of SWITCH_STEPS) {
    cases.push(await run(step))
  }

  const noRecordLost = cases.every((entry) => entry.keptEveryRecord)
  const noTwoWritersAtOnce = cases.every((entry) => entry.oldClosedWhileTheServiceWrote)
  const everyStepFails = cases
    .filter((entry) => entry.faultAt !== "none")
    .every((entry) => entry.steps.some((step) => step.status === "failed"))
  const happyPathCutsOver = cases.find((entry) => entry.faultAt === "none")?.cutOver === true

  return {
    cases,
    noRecordLost,
    noTwoWritersAtOnce,
    ok: noRecordLost && noTwoWritersAtOnce && everyStepFails && happyPathCutsOver,
  }
}
