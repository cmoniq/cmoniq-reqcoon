import { createHash } from "node:crypto"
import { RECORDS_SCHEMA_VERSION, expectedRecordId } from "../src/records/model.js"
import type {
  RecordsBenchmarkAssessmentEvent,
  RecordsBenchmarkEvent,
  RecordsBenchmarkEvidenceEvent,
  RecordsBenchmarkFinishEvent,
  RecordsBenchmarkResultEvent,
  RecordsBenchmarkRunRecord,
  RecordsBenchmarkSetupRecord,
  RecordsBenchmarkStartEvent,
  RecordsBenchmarkUsageEvent,
} from "../src/records/benchmark-model.js"
import { SAMPLE_SYSTEM_VERSION_ID } from "./records-samples.js"

/**
 * The synthetic fixture of the benchmark records.
 *
 * The bodies are the ones the v1 contract of benchhound published in its example, so that
 * the ids of the fixture are the ids of the contract: the id of a benchmark record is the
 * hash of its whole body, and a change of one byte is a new record.
 */

/** The system version the contract used in its example. */
export const CONTRACT_VERSION_ID = `system-version:${"a".repeat(64)}`

/** The ids the contract of benchhound published for its example. */
export const CONTRACT_EXAMPLE_IDS = {
  setup: "benchmark-setup:1bac62666a6fb7f9ff2b5a1382a62e84aac1b661ce6320adec64909cba4e814f",
  run: "benchmark-run:4bee70b429fee46df822e6281b875ed6c8ab3e6b104df0dc71544e71ac3e9abf",
  start: "benchmark-event:c147f29aa0cd7a95311ab522b819406017b22a2776af6d513211f23cd5b6f6d4",
  usage: "benchmark-event:4252f6a93ea16ceb3cfb461ec7cb0a2a8765765dea4796ff6c9a4eed29e857fb",
  evidence: "benchmark-event:30eff188a19864648af046a033c8256ba0fbf45252437ce70e45e21e738ec610",
  result: "benchmark-event:555a1f8a56595a51b14c869319592f00158e57a122db021a540855780bbf8a81",
  assessment:
    "benchmark-event:abed153c74dbfe36c495f98786a2ba93481b28c7ca9e7b0f6cc848d5d8e19ea5",
  finish: "benchmark-event:cb34fcdde87cecb77649e59d0489020aeef6b4761530ea4f1acd0feb5dfa9823",
} as const

/** The hash of the ids of the events before the seal of a run. */
function digestOf(ids: readonly string[]): string {
  return createHash("sha256")
    .update([...ids].sort().join("\n"))
    .digest("hex")
}

/** The settings of the synthetic fixture. */
const SETTINGS = {
  runner: { name: "example", version: "1" },
  ide: { name: "example", version: "1" },
  imageDigest: "a".repeat(64),
  configDigest: "a".repeat(64),
  components: [{ name: "example", version: "1" }],
  roles: [{ role: "planner", provider: "demo", model: "large", reasoning: null }],
  parameters: [],
}

/** The body of the setup of the synthetic fixture. */
export function sampleBenchmarkSetupContent(systemVersionId: string) {
  return {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-setup" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    label: "synthetic",
    previous: null,
    tasks: [
      {
        taskId: "export",
        revision: "1",
        baseCommit: "b".repeat(40),
        verifierDigest: "a".repeat(64),
        protocolDigest: "a".repeat(64),
        dataset: "local-fixtures",
      },
    ],
    repetitions: 1,
    settings: SETTINGS,
    interaction: "normal developer clarification",
    activeLimitMs: null,
    waitLimitMs: null,
    expectations: [
      {
        key: "authority",
        source: {
          systemVersionId,
          nodeId: "vision.md",
          hash: "a".repeat(64),
        },
        level: "vision" as const,
        method: "check" as const,
        criterion: "A required developer decision precedes the edit.",
        ruleDigest: "a".repeat(64),
      },
    ],
    selection: "one synthetic task",
    systemUnderTest: "simon-workbench",
    baseline: "component-study" as const,
    variables: ["recording"],
    previousRun: null,
  }
}

/** The setup of the synthetic fixture, with its id. */
export function sampleBenchmarkSetup(
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkSetupRecord {
  const content = sampleBenchmarkSetupContent(systemVersionId)
  return { ...content, id: expectedRecordId(content) }
}

/** The body of the run of the synthetic fixture. */
export function sampleBenchmarkRunContent(setupId: string, systemVersionId: string) {
  return {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-run" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    setupId,
    executionKey: "d3bf0f85-5019-47a1-b144-2f4a54ac2c3c",
    assignments: [{ assignment: "case-1", taskId: "export", repetition: 1 }],
    benchhoundVersion: "fixture",
  }
}

/** The run of the synthetic fixture, with its id. */
export function sampleBenchmarkRun(
  setupId: string,
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkRunRecord {
  const content = sampleBenchmarkRunContent(setupId, systemVersionId)
  return { ...content, id: expectedRecordId(content) }
}

/** The start of the attempt of the synthetic fixture. */
export function sampleBenchmarkStart(
  runId: string,
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkStartEvent {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-event" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    runId,
    type: "start" as const,
    assignment: "case-1",
    attempt: 1,
    actual: SETTINGS,
    isolation: "verified" as const,
    reason: null,
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The usage of the synthetic fixture. */
export function sampleBenchmarkUsage(
  runId: string,
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkUsageEvent {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-event" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    runId,
    type: "usage" as const,
    assignment: "case-1",
    attempt: 1,
    callId: "c1",
    session: "s1",
    role: "planner",
    provider: "demo",
    model: "large",
    billing: [
      {
        category: "output",
        tokens: 100,
        rate: {
          currency: "USD",
          perToken: "0.00002",
          source: "fixture",
          effectiveAt: "2026-01-02T03:04:05Z",
        },
      },
    ],
    charged: null,
    missing: [],
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The evidence of the synthetic fixture. */
export function sampleBenchmarkEvidence(
  runId: string,
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkEvidenceEvent {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-event" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    runId,
    type: "evidence" as const,
    assignment: "case-1",
    attempt: 1,
    session: {
      session: "s1",
      role: "planner",
      cmon_trace: ["synthetic"],
      cmon_session: "fixture:s1",
      cmon_task: [],
      cmon_request: [],
    },
    artifacts: [],
    gaps: ["decision evidence missing"],
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The result of the attempt of the synthetic fixture. */
export function sampleBenchmarkResult(
  runId: string,
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkResultEvent {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-event" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    runId,
    type: "result" as const,
    assignment: "case-1",
    attempt: 1,
    outcome: "solved" as const,
    verifier: { digest: "a".repeat(64), mediaType: "application/json" },
    score: "1",
    reason: null,
    departures: [],
    timings: {
      elapsedMs: 12000,
      activeMs: 10000,
      developerWaitMs: 2000,
      humanWorkMs: null,
      questions: 1,
      approvals: 0,
    },
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The assessment of the synthetic fixture. */
export function sampleBenchmarkAssessment(
  runId: string,
  evidenceId: string,
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkAssessmentEvent {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-event" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    runId,
    type: "assessment" as const,
    assignment: "case-1",
    attempt: 1,
    key: "authority",
    verdict: "unassessed" as const,
    observation: "Missing decision evidence",
    assessor: "check",
    evidence: [evidenceId],
    supersedes: null,
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The seal of the run of the synthetic fixture. */
export function sampleBenchmarkFinish(
  runId: string,
  priorEvents: readonly { readonly id: string }[],
  systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID,
): RecordsBenchmarkFinishEvent {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "benchmark-event" as const,
    systemVersionId,
    at: "2026-01-02T03:04:05Z",
    runId,
    type: "finish" as const,
    state: "completed" as const,
    priorEvents: priorEvents.length,
    eventsDigest: digestOf(priorEvents.map((event) => event.id)),
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The whole synthetic fixture: the setup, the run and the events of the run. */
export function sampleBenchmarkFixture(systemVersionId: string = SAMPLE_SYSTEM_VERSION_ID): {
  setup: RecordsBenchmarkSetupRecord
  run: RecordsBenchmarkRunRecord
  start: RecordsBenchmarkStartEvent
  usage: RecordsBenchmarkUsageEvent
  evidence: RecordsBenchmarkEvidenceEvent
  result: RecordsBenchmarkResultEvent
  assessment: RecordsBenchmarkAssessmentEvent
  finish: RecordsBenchmarkFinishEvent
} {
  const setup = sampleBenchmarkSetup(systemVersionId)
  const run = sampleBenchmarkRun(setup.id, systemVersionId)
  const start = sampleBenchmarkStart(run.id, systemVersionId)
  const usage = sampleBenchmarkUsage(run.id, systemVersionId)
  const evidence = sampleBenchmarkEvidence(run.id, systemVersionId)
  const result = sampleBenchmarkResult(run.id, systemVersionId)
  const assessment = sampleBenchmarkAssessment(run.id, evidence.id, systemVersionId)
  const finish = sampleBenchmarkFinish(run.id, [start, usage, evidence, result, assessment], systemVersionId)
  return { setup, run, start, usage, evidence, result, assessment, finish }
}

/** The events of the synthetic fixture, in the order of the run. */
export function sampleBenchmarkEvents(fixture: {
  start: RecordsBenchmarkStartEvent
  usage: RecordsBenchmarkUsageEvent
  evidence: RecordsBenchmarkEvidenceEvent
  result: RecordsBenchmarkResultEvent
  assessment: RecordsBenchmarkAssessmentEvent
  finish: RecordsBenchmarkFinishEvent
}): readonly RecordsBenchmarkEvent[] {
  return [fixture.start, fixture.usage, fixture.evidence, fixture.result, fixture.assessment, fixture.finish]
}
