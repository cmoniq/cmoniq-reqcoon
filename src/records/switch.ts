/**
 * The executor of the switch from the old system of reviews to the service of the records.
 *
 * The switch is a sequence of steps that each one can fail, and every step has a way
 * back. The executor holds the one rule that makes the switch safe: there is never more
 * than one writer. While the switch runs, the old system does not accept a new review
 * and the service is filled; after the cutover, only the service is written.
 *
 * A rollback never deletes a record: the records that exist — the imported reviews and
 * the records that the outboxes handed over — stay where they are, and the old system
 * writes again beside them.
 */

import {
  SwitchStepError,
  type RunSwitchOptions,
  type SwitchComparison,
  type SwitchConflict,
  type SwitchOutcome,
  type SwitchStep,
  type SwitchStepReport,
  type SwitchWriter,
  type SwitchWorld,
} from "./switch-types.js"

// The shapes are re-exported, so that a caller of the switch needs one import.
export * from "./switch-types.js"

/**
 * Run the switch.
 *
 * The steps run in their order and each one may fail. A failure stops the switch: the
 * steps behind it are skipped, and the way back is open. The comparison runs first and
 * writes nothing, so a conflict is found before the old system is stopped.
 */
export async function runSwitch(options: RunSwitchOptions): Promise<SwitchOutcome> {
  const world = options.world
  const steps: SwitchStepReport[] = []
  const imported: string[] = []
  const delivered: string[] = []
  let missing: string[] = []
  let conflicts: readonly SwitchConflict[] = []
  let writer: SwitchWriter = "old"
  let cutOver = false

  /** Run one step, and let the injected fault break it. */
  const step = async (name: SwitchStep, action: () => Promise<void>): Promise<void> => {
    if (options.faultAt === name) {
      steps.push({ step: name, status: "failed", reason: "the fault of the rehearsal" })
      throw new SwitchStepError(name, "the fault of the rehearsal")
    }
    try {
      await action()
      steps.push({ step: name, status: "done" })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      steps.push({ step: name, status: "failed", reason })
      throw error
    }
  }

  try {
    let comparison: SwitchComparison | undefined
    await step("compare", async () => {
      comparison = await world.compare()
    })
    const found = comparison
    if (!found) throw new SwitchStepError("compare", "the comparison gave nothing")
    conflicts = found.conflicts
    if (conflicts.length > 0) {
      throw new SwitchStepError(
        "compare",
        `the old system and the service disagree about ${conflicts.length} reviews`,
      )
    }

    await step("stop-new-reviews", async () => {
      await world.freezeOldWrites()
      writer = "none"
    })

    await step("import-reviews", async () => {
      for (const entry of found.entries) {
        await world.importReview(entry.reviewId)
        imported.push(entry.recordId)
      }
    })

    await step("drain-outboxes", async () => {
      for (const recordId of found.queuedIds) {
        await world.deliverQueued(recordId)
        delivered.push(recordId)
      }
    })

    await step("verify", async () => {
      const comparisonAfter = await world.compare()
      const held = new Set(comparisonAfter.serviceRecordIds)
      missing = [...imported, ...delivered].filter((id) => !held.has(id))
      if (missing.length > 0) {
        throw new SwitchStepError("verify", `the service does not hold ${missing.length} records`)
      }
    })

    await step("cutover", async () => {
      writer = "new"
      cutOver = true
    })
  } catch {
    // The switch stops here. The way back is the caller's: the rollback restores the
    // old system and keeps every record that was written.
  }

  return {
    steps,
    writer,
    imported,
    delivered,
    missing,
    conflicts,
    ...(options.faultAt ? { faultAt: options.faultAt } : {}),
    cutOver,
  }
}

/**
 * Go back to the old system.
 *
 * The old system accepts new reviews again. No record is deleted: the records that the
 * service holds — the imported reviews and the records the outboxes handed over — stay
 * where they are, so that the way back never loses a review.
 */
export async function rollbackSwitch(world: SwitchWorld): Promise<void> {
  await world.restoreOldWrites()
}
