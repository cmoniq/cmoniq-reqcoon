/**
 * The shapes of the switch from the old system of reviews to the service of the records.
 *
 * The switch is a sequence of steps that each one can fail, and every step has a way
 * back. The executor holds the one rule that makes the switch safe: there is never more
 * than one writer. While the switch runs, the old system does not accept a new review
 * and the service is filled; after the cutover, only the service is written.
 *
 * The shapes live in their own module, so that the executor and the world that it runs
 * in can be read without each other.
 */

/** The steps of the switch, in the order they run. */
export const SWITCH_STEPS = [
  "compare",
  "stop-new-reviews",
  "import-reviews",
  "drain-outboxes",
  "verify",
  "cutover",
] as const

/** One step of the switch. */
export type SwitchStep = (typeof SWITCH_STEPS)[number]

/**
 * Who may write at this moment.
 *
 * `old` is the old system, `new` is the service of the records, and `none` is the
 * window of the switch: the old system has stopped, the service is being filled, and
 * nobody else writes.
 */
export type SwitchWriter = "old" | "none" | "new"

/** One review of the old system that the switch would import. */
export interface SwitchPlanEntry {
  /** The id of the old review — the file it came from. */
  readonly reviewId: string
  /** The id of the record the service would hold. */
  readonly recordId: string
}

/** A conflict that stops the switch before it writes anything. */
export interface SwitchConflict {
  /** The id of the old review the conflict is about. */
  readonly reviewId: string
  /** Why the switch cannot decide. */
  readonly reason: string
}

/** What the comparison of the old system with the service found. */
export interface SwitchComparison {
  /** The reviews the service does not hold yet. */
  readonly entries: readonly SwitchPlanEntry[]
  /** The conflicts: two reviews of the same requirement that differ. */
  readonly conflicts: readonly SwitchConflict[]
  /** The ids of the records the service holds. */
  readonly serviceRecordIds: readonly string[]
  /** The ids of the queued records that wait for the service. */
  readonly queuedIds: readonly string[]
}

/**
 * The world the switch runs in.
 *
 * The rehearsal and the real switch use the same steps over this interface: the steps
 * are proved against invented data before they touch the remote server.
 */
export interface SwitchWorld {
  /** Compare the old system with the service: what would be imported, what conflicts. */
  readonly compare: () => Promise<SwitchComparison>
  /** Write one old review into the service as a human-alignment-review. */
  readonly importReview: (reviewId: string) => Promise<void>
  /** Deliver one queued record of a checkout to the service. */
  readonly deliverQueued: (recordId: string) => Promise<void>
  /** The old system stops accepting a new review. */
  readonly freezeOldWrites: () => Promise<void>
  /** The old system accepts a new review again — the records that exist stay. */
  readonly restoreOldWrites: () => Promise<void>
  /** Whether the old system would accept a new review right now. */
  readonly oldWritesAllowed: () => boolean
}

/** The failure of a step of the switch. */
export class SwitchStepError extends Error {
  /** The step that failed. */
  readonly step: SwitchStep

  constructor(step: SwitchStep, message: string) {
    super(message)
    this.name = "SwitchStepError"
    this.step = step
  }
}

/** What one step of the switch did. */
export interface SwitchStepReport {
  /** The step. */
  readonly step: SwitchStep
  /** Whether the step was done, failed or never ran. */
  readonly status: "done" | "failed" | "skipped"
  /** The reason of a failure, when there was one. */
  readonly reason?: string
}

/** What the switch did. */
export interface SwitchOutcome {
  /** Every step of the switch and what it did. */
  readonly steps: readonly SwitchStepReport[]
  /** Who may write after the switch. */
  readonly writer: SwitchWriter
  /** The ids of the reviews that were written. */
  readonly imported: readonly string[]
  /** The ids of the queued records that were handed over. */
  readonly delivered: readonly string[]
  /** The ids the service does not hold after the switch. */
  readonly missing: readonly string[]
  /** The conflicts that stopped the switch. */
  readonly conflicts: readonly SwitchConflict[]
  /** The step the fault was injected at. */
  readonly faultAt?: SwitchStep
  /** Whether the switch reached the cutover. */
  readonly cutOver: boolean
}

/** The settings of one run of the switch. */
export interface RunSwitchOptions {
  /** The world the switch runs in. */
  readonly world: SwitchWorld
  /** The step that fails — the rehearsal injects the fault there. */
  readonly faultAt?: SwitchStep
}
