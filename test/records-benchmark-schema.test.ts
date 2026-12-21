import test from "node:test"
import assert from "node:assert/strict"
import { RecordsInvalidRequestError } from "../src/records/errors.js"
import { BENCHHOUND_ACCESS, startService, withBody } from "./records-benchmark-fixture.js"
import { sampleBenchmarkSetup } from "./records-benchmark-samples.js"

/**
 * The shape of a benchmark record against the schema of the contract of benchhound.
 *
 * The schema of the contract names the fields of the three kinds, the pattern of every
 * value and the bounds of every number. A record that leaves a bound open, names the same
 * variable twice or carries a field the schema does not know is refused before it is
 * stored (SRQ-REQ-083).
 */

test("a setup that names the same variable twice is refused", async () => {
  const service = await startService()
  const setup = withBody(sampleBenchmarkSetup(), { variables: ["recording", "recording"] })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, setup),
    RecordsInvalidRequestError,
    "the setup with a variable named twice was stored",
  )
})


test("a setup whose limit of time is zero is refused", async () => {
  const service = await startService()
  const setup = withBody(sampleBenchmarkSetup(), { activeLimitMs: 0 })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, setup),
    RecordsInvalidRequestError,
    "the setup with a limit of zero was stored",
  )
})


test("a role of the settings that carries a field the contract does not know is refused", async () => {
  const service = await startService()
  const sample = sampleBenchmarkSetup()
  const settings = {
    ...sample.settings,
    roles: [{ ...sample.settings.roles[0], extra: "a field nobody reads" }],
  }
  const setup = withBody(sample, { settings })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, setup),
    RecordsInvalidRequestError,
    "the setup with an unknown field in a role was stored",
  )
})


test("a parameter of the settings that carries a field the contract does not know is refused", async () => {
  const service = await startService()
  const sample = sampleBenchmarkSetup()
  const settings = {
    ...sample.settings,
    parameters: [{ name: "mode", value: "normal", extra: "a field nobody reads" }],
  }
  const setup = withBody(sample, { settings })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, setup),
    RecordsInvalidRequestError,
    "the setup with an unknown field in a parameter was stored",
  )
})


test("a benchmark record of another schema version is refused", async () => {
  const service = await startService()
  const setup = withBody(sampleBenchmarkSetup(), { schemaVersion: 0 })
  await assert.rejects(
    () => service.putRecord(BENCHHOUND_ACCESS, setup),
    RecordsInvalidRequestError,
    "the setup of another schema version was stored",
  )
})
