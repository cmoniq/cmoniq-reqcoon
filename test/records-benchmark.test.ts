import test from "node:test"
import assert from "node:assert/strict"
import { RecordsForbiddenError, RecordsInvalidRequestError } from "../src/records/errors.js"
import { expectedRecordId } from "../src/records/model.js"
import {
  BENCHHOUND_ACCESS,
  RECORDER_ACCESS,
  recordsOfKind,
  startService,
} from "./records-benchmark-fixture.js"
import {
  CONTRACT_EXAMPLE_IDS,
  CONTRACT_VERSION_ID,
  sampleBenchmarkEvents,
  sampleBenchmarkFixture,
  sampleBenchmarkSetup,
} from "./records-benchmark-samples.js"

/**
 * The benchmark records in the service.
 *
 * The contract of benchhound is the rule: a setup, a run and the events of the run are
 * stored when they are well formed, when their parent is there, when their version is one
 * the writer may use and when they keep the order of the run. A delivery of the same
 * record changes nothing and keeps one record (SRQ-REQ-083).
 *
 * The refusals of the rules of the lifecycle live in `records-benchmark-rules.test.ts`.
 */

test("the id of a benchmark record is the hash of its whole body (WF-REQ-11)", () => {
  const fixture = sampleBenchmarkFixture(CONTRACT_VERSION_ID)
  assert.equal(fixture.setup.id, CONTRACT_EXAMPLE_IDS.setup)
  assert.equal(fixture.run.id, CONTRACT_EXAMPLE_IDS.run)
  assert.equal(fixture.start.id, CONTRACT_EXAMPLE_IDS.start)
  assert.equal(fixture.usage.id, CONTRACT_EXAMPLE_IDS.usage)
  assert.equal(fixture.evidence.id, CONTRACT_EXAMPLE_IDS.evidence)
  assert.equal(fixture.result.id, CONTRACT_EXAMPLE_IDS.result)
  assert.equal(fixture.assessment.id, CONTRACT_EXAMPLE_IDS.assessment)
  assert.equal(fixture.finish.id, CONTRACT_EXAMPLE_IDS.finish)
})


test("a record of a benchmark that carries a field the contract does not know is refused", async () => {
  const service = await startService()
  const setup = sampleBenchmarkSetup()
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, { ...setup, extra: "a field nobody reads" }),
    RecordsInvalidRequestError,
    "the record with an unknown field was stored",
  )
})


test("the service stores the synthetic fixture of the contract", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()

  const setup = await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  assert.equal(setup.outcome, "stored")
  assert.equal(setup.record.id, fixture.setup.id)

  const run = await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  assert.equal(run.outcome, "stored")

  for (const event of sampleBenchmarkEvents(fixture)) {
    const written = await service.putRecord(BENCHHOUND_ACCESS, event)
    assert.equal(written.outcome, "stored", `the event ${event.type} was not stored`)
    assert.equal(written.record.id, event.id)
  }

  assert.equal((await recordsOfKind(service, "benchmark-setup")).length, 1)
  assert.equal((await recordsOfKind(service, "benchmark-run")).length, 1)
  assert.equal((await recordsOfKind(service, "benchmark-event")).length, 6)
})


test("a delivery of the same record changes nothing and keeps one record", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  await service.putRecord(BENCHHOUND_ACCESS, fixture.run)
  for (const event of sampleBenchmarkEvents(fixture)) {
    await service.putRecord(BENCHHOUND_ACCESS, event)
  }

  const again = await service.putRecord(BENCHHOUND_ACCESS, fixture.start)
  assert.equal(again.outcome, "unchanged", "the second delivery of the event changed the record")
  assert.equal(again.record.id, fixture.start.id)

  const setupAgain = await service.putRecord(BENCHHOUND_ACCESS, fixture.setup)
  assert.equal(setupAgain.outcome, "unchanged")
  assert.equal((await recordsOfKind(service, "benchmark-setup")).length, 1)
  assert.equal((await recordsOfKind(service, "benchmark-event")).length, 6)
})


test("only benchhound may write the benchmark records", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  await assert.rejects(
    () => service.putRecord(RECORDER_ACCESS, fixture.setup),
    RecordsForbiddenError,
    "the recorder wrote a benchmark setup",
  )
})


test("a record whose id is not the hash of its body is refused", async () => {
  const service = await startService()
  const fixture = sampleBenchmarkFixture()
  const wrong = { ...fixture.setup, id: "benchmark-setup:" + "a".repeat(64) }
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, wrong),
    RecordsInvalidRequestError,
    "a record with the wrong id was stored",
  )
})


test("the identity of a benchmark record is the hash of the body without the id", async () => {
  const fixture = sampleBenchmarkFixture()
  const { id: _id, ...body } = fixture.setup
  assert.equal(expectedRecordId(body), fixture.setup.id)
})
