import test from "node:test"
import assert from "node:assert/strict"
import { RecordsConflictError, RecordsInvalidRequestError } from "../src/records/errors.js"
import {
  BENCHHOUND_ACCESS,
  recordsOfKind,
  startService,
  withBody,
  withMoment,
} from "./records-benchmark-fixture.js"
import {
  sampleBenchmarkEvents,
  sampleBenchmarkFixture,
  sampleBenchmarkSetup,
} from "./records-benchmark-samples.js"

/**
 * The rules of the lifecycle of a benchmark.
 *
 * A record that names a parent that is not there, a version that nobody stored, an
 * assignment the run does not have, an event that comes before its start or after the
 * seal of the run, a key of the run that is claimed twice and a seal that does not count
 * the events of the run are all refused (SRQ-REQ-083).
 */

test("an event whose run is not stored is refused (WF-REQ-11)", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, fixture.start),
    RecordsInvalidRequestError,
    "the event of a run that is not there was stored",
  )
})


test("a record that names a version nobody stored is refused", async () => {
  const service = await startService()
  const setup = sampleBenchmarkSetup("system-version:" + "b".repeat(64))
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, setup),
    RecordsInvalidRequestError,
    "the setup of a version that is not there was stored",
  )
})


test("a second start of the same attempt is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.start)

  const second = withMoment(fixture.start, "2026-01-02T03:04:06Z")
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, second),
    RecordsConflictError,
    "the second start of the attempt was stored",
  )
  assert.equal((await recordsOfKind(service, "benchmark-event")).length, 1)
})


test("a usage before the start of the attempt is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)

  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, fixture.usage),
    RecordsInvalidRequestError,
    "the usage of an attempt that was not started was stored",
  )
})


test("an event of a run that is sealed is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  for (const event of sampleBenchmarkEvents(fixture)) {
    await service.putRecord(BENCHHOUND_ACCESS, event)
  }

  const later = withMoment(fixture.evidence, "2026-01-02T03:04:06Z")
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, later),
    RecordsInvalidRequestError,
    "an event after the seal of the run was stored",
  )
})


test("a seal that does not count the events of the run is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  for (const event of sampleBenchmarkEvents(fixture)) {
    if (event.type === "finish") continue
    await service.putRecord(BENCHHOUND_ACCESS, event)
  }

  const wrong = withBody(fixture.finish, { priorEvents: 4 })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, wrong),
    RecordsInvalidRequestError,
    "a seal that counts the events wrong was stored",
  )

  const wrongDigest = withBody(fixture.finish, { eventsDigest: "a".repeat(64) })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, wrongDigest),
    RecordsInvalidRequestError,
    "a seal with a wrong hash was stored",
  )
})


test("a run that leaves an assignment open cannot be sealed", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  for (const event of sampleBenchmarkEvents(fixture)) {
    if (event.type === "finish" || event.type === "result") continue
    await service.putRecord(BENCHHOUND_ACCESS, event)
  }

  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, fixture.finish),
    RecordsInvalidRequestError,
    "a run with an open attempt was sealed",
  )
})


test("a run that names an assignment the setup does not have is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)

  const run = withBody(fixture.run, {
    assignments: [{ assignment: "case-1", taskId: "another-task", repetition: 1 }],
  })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, run),
    RecordsInvalidRequestError,
    "a run of a task the setup does not have was stored",
  )
})


test("a second run with the same execution key is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)

  const again = withMoment(fixture.run, "2026-01-02T03:04:06Z")
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, again),
    RecordsConflictError,
    "a second run with the same execution key was stored",
  )
})


test("an event of an assignment the run does not have is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)

  const elsewhere = withBody(fixture.start, { assignment: "case-2" })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, elsewhere),
    RecordsInvalidRequestError,
    "the event of an assignment of another run was stored",
  )
})


test("an event of another version than its run is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)

  const other = withBody(fixture.start, {
    systemVersionId: "system-version:" + "c".repeat(64),
  })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, other),
    RecordsInvalidRequestError,
    "the event of another version than its run was stored",
  )
})


test("a second call with the same call id is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.start)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.usage)

  const second = withBody(fixture.usage, { session: "s2" })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, second),
    RecordsConflictError,
    "a second call with the same call id was stored",
  )
})


test("a usage after the result of the attempt is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.start)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.result)

  const later = withBody(fixture.usage, { callId: "c2" })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, later),
    RecordsInvalidRequestError,
    "a call of a closed attempt was stored",
  )
})


test("an assessment of a key the setup does not have is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.start)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.evidence)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.result)

  const other = withBody(fixture.assessment, { key: "another-key" })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, other),
    RecordsInvalidRequestError,
    "an assessment of a key of another setup was stored",
  )
})


test("a second assessment of the same key is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.start)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.evidence)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.result)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.assessment)

  const second = withBody(fixture.assessment, { observation: "Another observation" })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, second),
    RecordsConflictError,
    "a second assessment of the same key was stored",
  )
})


test("a setup that names a run as its previous setup is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)

  const wrong = withBody(fixture.setup, { previous: fixture.run.id })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, wrong),
    RecordsInvalidRequestError,
    "a setup that names a run as its previous setup was stored",
  )
})
