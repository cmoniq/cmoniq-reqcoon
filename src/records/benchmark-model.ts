import type { RecordsRecordBase } from "./model.js"
import type {
  RecordsBenchmarkAssessmentEvent,
  RecordsBenchmarkAttemptEvent,
  RecordsBenchmarkEvidenceEvent,
  RecordsBenchmarkEvent,
  RecordsBenchmarkFinishEvent,
  RecordsBenchmarkResultEvent,
  RecordsBenchmarkStartEvent,
  RecordsBenchmarkUsageEvent,
} from "./benchmark-event-model.js"

export type {
  RecordsBenchmarkAssessmentEvent,
  RecordsBenchmarkAttemptEvent,
  RecordsBenchmarkEvidenceEvent,
  RecordsBenchmarkEvent,
  RecordsBenchmarkFinishEvent,
  RecordsBenchmarkResultEvent,
  RecordsBenchmarkStartEvent,
  RecordsBenchmarkUsageEvent,
} from "./benchmark-event-model.js"

/**
 * The benchmark records of the v1 contract of benchhound.
 *
 * The three kinds are the setup of a benchmark, the run of a setup and the events of a
 * run. Their identity is the hash of the whole body — the kind, the version of the shape
 * and the moment of the record are part of it — so that a delivery of the same bytes is
 * the same record and a changed byte is a new record instead of a change of an old one.
 *
 * The contract lives in `08_devOps_projects/benchhound/docs/contracts/v1`; this file
 * holds the types of it, the shapes live in `benchmark-shapes.ts` and the rules of the
 * lifecycle in `benchmark-rules.ts`.
 */

export const BENCHMARK_RECORD_KINDS = [
  "benchmark-setup",
  "benchmark-run",
  "benchmark-event",
] as const

/**
 * The version of the shape of a benchmark record.
 *
 * The contract of benchhound fixes it: every record of the v1 contract carries the version
 * 1, and a record of another version is not a record of this contract.
 */
export const BENCHMARK_SCHEMA_VERSION = 1

/** One kind of benchmark record. */
export type BenchmarkRecordKind = (typeof BENCHMARK_RECORD_KINDS)[number]

/** Whether a kind is a kind of benchmark record. */
export function isBenchmarkRecord(kind: string): boolean {
  return (BENCHMARK_RECORD_KINDS as readonly string[]).includes(kind)
}

/** A part of the environment, named with its version. */
export interface RecordsBenchmarkNamedVersion {
  /** The name of the part. */
  readonly name: string
  /** The version of the part. */
  readonly version: string
  /** Optional `system-version:<sha256>` record binding this component to an exact reqcoon snapshot. */
  readonly systemVersionId?: string
}

/** One model that took part in the benchmark. */
export interface RecordsBenchmarkRole {
  /** The role the model had. */
  readonly role: string
  /** The provider that served the model. */
  readonly provider: string
  /** The model that answered. */
  readonly model: string
  /** The reasoning the model was asked for — null when it was asked for none. */
  readonly reasoning: string | null
}

/** The settings a run was made with. */
export interface RecordsBenchmarkSettings {
  /** The runner that drove the trial. */
  readonly runner: RecordsBenchmarkNamedVersion
  /** The IDE the trial ran in. */
  readonly ide: RecordsBenchmarkNamedVersion
  /** The hash of the image of the trial. */
  readonly imageDigest: string
  /** The hash of the configuration of the trial. */
  readonly configDigest: string
  /** The components that were active. */
  readonly components: readonly RecordsBenchmarkNamedVersion[]
  /** The models that took part. */
  readonly roles: readonly RecordsBenchmarkRole[]
  /** The parameters of the trial, named. */
  readonly parameters: readonly { readonly name: string; readonly value: string }[]
}

/** One task of a benchmark. */
export interface RecordsBenchmarkTask {
  /** The key of the task. */
  readonly taskId: string
  /** The revision of the task. */
  readonly revision: string
  /** The commit the task started from. */
  readonly baseCommit: string
  /** The hash of the verifier of the task. */
  readonly verifierDigest: string
  /** The hash of the protocol of the task. */
  readonly protocolDigest: string
  /** The dataset the task belongs to. */
  readonly dataset: string
  /** Optional `prompt-version:<sha256>` record binding this task to an immutable prompt version. */
  readonly promptVersionId?: string
}

/** The place an expectation of a benchmark comes from. */
export interface RecordsBenchmarkExpectationSource {
  /** The version of the system the expectation was read from. */
  readonly systemVersionId: string
  /** The node the expectation was read from. */
  readonly nodeId: string
  /** The hash the node had. */
  readonly hash: string
}

/** One expectation of a benchmark — what the developer wants to see. */
export interface RecordsBenchmarkExpectation {
  /** The key of the expectation. */
  readonly key: string
  /** The place the expectation comes from. */
  readonly source: RecordsBenchmarkExpectationSource
  /** The level of the expectation. */
  readonly level: "vision" | "prq"
  /** The way the expectation is checked. */
  readonly method: "check" | "measurement" | "judgement"
  /** What the expectation demands. */
  readonly criterion: string
  /** The hash of the rule of the expectation. */
  readonly ruleDigest: string
}

/** One artefact of a trial, named by its hash. */
export interface RecordsBenchmarkArtifact {
  /** The hash of the bytes of the artefact. */
  readonly digest: string
  /** The kind of the bytes. */
  readonly mediaType: string
}

/** The price of one token, as it was at the moment of the call. */
export interface RecordsBenchmarkPrice {
  /** The currency of the price. */
  readonly currency: string
  /** The price of one token. */
  readonly perToken: string
  /** Where the price was published. */
  readonly source: string
  /** The day the price was in force. */
  readonly effectiveAt: string
}

/** One category of the usage of a call. */
export interface RecordsBenchmarkBilling {
  /** The category of the usage. */
  readonly category: string
  /** The tokens of the category — null when they are unknown. */
  readonly tokens: number | null
  /** The price of the tokens — null when there was none. */
  readonly rate: RecordsBenchmarkPrice | null
}

/** What a call was charged. */
export interface RecordsBenchmarkCharged {
  /** The currency of the charge. */
  readonly currency: string
  /** The amount of the charge. */
  readonly amount: string
}

/** The timings of an attempt. */
export interface RecordsBenchmarkTimings {
  /** The whole time of the attempt. */
  readonly elapsedMs: number
  /** The time the agent was active. */
  readonly activeMs: number | null
  /** The time the developer waited. */
  readonly developerWaitMs: number | null
  /** The time the developer worked. */
  readonly humanWorkMs: number | null
  /** The questions the developer was asked. */
  readonly questions: number | null
  /** The approvals the developer gave. */
  readonly approvals: number | null
}

/** The session of a trial, with the keys that tie it to the logs. */
export interface RecordsBenchmarkSession {
  /** The key of the session. */
  readonly session: string
  /** The role of the session. */
  readonly role: string
  /** The traces of the session. */
  readonly cmon_trace: readonly string[]
  /** The session of the logs — null when there was none. */
  readonly cmon_session: string | null
  /** The tasks of the logs. */
  readonly cmon_task: readonly string[]
  /** The requests of the logs. */
  readonly cmon_request: readonly string[]
}

/** The setup of a benchmark — what is measured and against which expectation. */
export interface RecordsBenchmarkSetupRecord extends RecordsRecordBase {
  readonly kind: "benchmark-setup"
  /** The version of the system the definition was read from. */
  readonly systemVersionId: string
  /** When the setup was made. */
  readonly at: string
  /** The name of the setup. */
  readonly label: string
  /** The setup this one replaces — null when it is the first one. */
  readonly previous: string | null
  /** The tasks of the benchmark. */
  readonly tasks: readonly RecordsBenchmarkTask[]
  /** How often every task is run. */
  readonly repetitions: number
  /** The settings the benchmark is made with. */
  readonly settings: RecordsBenchmarkSettings
  /** What the developer may do during the trial. */
  readonly interaction: string
  /** The time the agent may be active — null when there is no limit. */
  readonly activeLimitMs: number | null
  /** The time the developer may wait — null when there is no limit. */
  readonly waitLimitMs: number | null
  /** The expectations the benchmark is measured against. */
  readonly expectations: readonly RecordsBenchmarkExpectation[]
  /** How the tasks were chosen. */
  readonly selection: string
  /** The system that is measured. */
  readonly systemUnderTest: string
  /** The kind of the measurement. */
  readonly baseline: "standard-agent" | "full-cmoniq" | "component-study"
  /** The variables of the measurement. */
  readonly variables: readonly string[]
  /** The run this setup corrects — null when it corrects none. */
  readonly previousRun: string | null
}

/** One assignment of a run — one task, one repetition. */
export interface RecordsBenchmarkAssignment {
  /** The key of the assignment. */
  readonly assignment: string
  /** The task of the assignment. */
  readonly taskId: string
  /** The repetition of the task. */
  readonly repetition: number
}

/** The run of a benchmark — the assignments of one setup under one execution. */
export interface RecordsBenchmarkRunRecord extends RecordsRecordBase {
  readonly kind: "benchmark-run"
  /** The version of the system that was tested. */
  readonly systemVersionId: string
  /** When the run was made. */
  readonly at: string
  /** The setup of the run. */
  readonly setupId: string
  /** The key of the execution — the same on a redelivery, another one on a rerun. */
  readonly executionKey: string
  /** The assignments of the run. */
  readonly assignments: readonly RecordsBenchmarkAssignment[]
  /** The version of benchhound that made the run. */
  readonly benchhoundVersion: string
}

/** Any record of a benchmark. */
export type RecordsBenchmarkRecord =
  | RecordsBenchmarkSetupRecord
  | RecordsBenchmarkRunRecord
  | RecordsBenchmarkEvent

/**
 * The content the id of a benchmark record is taken over: the whole body without its id.
 *
 * The kind, the version of the shape and the moment are part of the content, so that two
 * deliveries of the same body are the same record and a changed moment is a new one.
 */
export function benchmarkIdentityContent(record: object): unknown {
  const body: Record<string, unknown> = { ...(record as Record<string, unknown>) }
  delete body.id
  return body
}
