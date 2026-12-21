import assert from "node:assert/strict"
import { test } from "node:test"
import { createRehearsalWorld, rehearseSwitch } from "../src/records/switch-rehearsal.js"
import { rollbackSwitch, runSwitch, SWITCH_STEPS } from "../src/records/switch.js"
import type { SwitchComparison, SwitchWorld } from "../src/records/switch.js"

/**
 * The switch from the old system of reviews to the service of the records.
 *
 * The tests run against invented data: no real review is read and no real service is
 * written. The rules under test are the two of the plan — no record is lost on the way
 * back, and the old system and the service never write at the same time.
 */

test("the rehearsal holds: no record is lost and never two writers", async () => {
  const report = await rehearseSwitch()
  assert.equal(report.noRecordLost, true, "a run of the rehearsal lost a record")
  assert.equal(report.noTwoWritersAtOnce, true, "the old system and the service both wrote")
  assert.equal(report.ok, true, "the rehearsal did not hold")
  assert.equal(report.cases.length, SWITCH_STEPS.length + 1)
})

test("the fault of every step stops the switch and keeps the records", async () => {
  for (const step of SWITCH_STEPS) {
    const { world, state } = createRehearsalWorld()
    const outcome = await runSwitch({ world, faultAt: step })
    const failed = outcome.steps.find((entry) => entry.status === "failed")
    assert.equal(failed?.step, step, `the fault at ${step} did not stop the switch`)
    const written = state.writes.map((write) => write.id)
    await rollbackSwitch(world)
    for (const id of written) {
      assert.ok(state.serviceRecords.has(id), `the way back lost ${id}`)
    }
    assert.equal(world.oldWritesAllowed(), true, "the old system did not write again")
  }
})

test("the switch reaches the cutover and hands the queued records over", async () => {
  const { world, state } = createRehearsalWorld()
  const outcome = await runSwitch({ world })
  assert.equal(outcome.cutOver, true, "the switch did not reach the cutover")
  assert.equal(outcome.imported.length, 2)
  assert.equal(outcome.delivered.length, 2)
  assert.equal(outcome.missing.length, 0)
  assert.equal(state.serviceRecords.size, 4)
})

test("the old system is closed while the service is written", async () => {
  const { world, state } = createRehearsalWorld()
  await runSwitch({ world })
  assert.ok(state.writes.length > 0, "the switch wrote nothing")
  for (const write of state.writes) {
    assert.equal(write.oldAllowed, false, `the old system could write while ${write.id} was written`)
  }
})

test("a conflict stops the switch before anything is written", async () => {
  const writes: string[] = []
  const comparison: SwitchComparison = {
    entries: [],
    conflicts: [{ reviewId: "old-review-1", reason: "the old files disagree" }],
    serviceRecordIds: [],
    queuedIds: [],
  }
  const world: SwitchWorld = {
    compare: async () => comparison,
    importReview: async (reviewId: string) => {
      writes.push(reviewId)
    },
    deliverQueued: async (recordId: string) => {
      writes.push(recordId)
    },
    freezeOldWrites: async () => {},
    restoreOldWrites: async () => {},
    oldWritesAllowed: () => true,
  }
  const outcome = await runSwitch({ world })
  assert.equal(outcome.cutOver, false)
  assert.equal(outcome.conflicts.length, 1)
  assert.equal(writes.length, 0, "the switch wrote something although the comparison found a conflict")
})
