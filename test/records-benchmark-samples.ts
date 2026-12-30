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
  setup: "benchmark-setup:073e9f2373a31fd5fb77c491387a657ad006590ebee559d1eb1cebd928ea30b1",
  run: "benchmark-run:883d57e20ba2a4fa6635ac7d1027d2b9c099e987887d3fdf84c40b8ec30c72ca",
  start: "benchmark-event:72e65ca23986d1805d45f3a6632dfa023c9110a91d7a98c8e4d5d0601bb96d08",
  usage: "benchmark-event:9e5aac2970f3074d89b7301d728bd0cd69535ca2c772603eddaf9735f988ed07",
  evidence: "benchmark-event:2c6a8bd7aadf09369380ae37a775698902bbdbf3efe1c0d01c545d1f7a8184a1",
  result: "benchmark-event:b3d5ab2c0c38d2f2db5cd8871a1d4c6d8f9dc33fb59d3921ba88fcdb6b4cb0e4",
  assessment:
    "benchmark-event:63cf98b272d23d66f8dfbdea88029973cd03f7d02946ec4d29c29764e5ad9df2",
  finish: "benchmark-event:bf00357bb792afbaecb55d1dbfa9a6c62736472a598ffa8f740532925cda9a94",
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
    systemUnderTest: "my-workspace",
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
