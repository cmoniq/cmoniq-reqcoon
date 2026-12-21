import type { RecordsRecordBase } from "./model.js"
import type {
  RecordsBenchmarkArtifact,
  RecordsBenchmarkBilling,
  RecordsBenchmarkCharged,
  RecordsBenchmarkSession,
  RecordsBenchmarkSettings,
  RecordsBenchmarkTimings,
} from "./benchmark-model.js"

/**
 * The events of a benchmark run.
 *
 * The six events of the contract are the start of an attempt, the usage of a model call,
 * the end of an attempt, the evidence of a session, the verdict about an expectation and
 * the seal of the run. Their fields live here, so that the types of the run and of its
 * setup stay in one file.
 */

interface RecordsBenchmarkEventBase extends RecordsRecordBase {
  readonly kind: "benchmark-event"
  /** The version of the system that was tested. */
  readonly systemVersionId: string
  /** When the event happened. */
  readonly at: string
  /** The run the event belongs to. */
  readonly runId: string
}

/** The start of an attempt. */
export interface RecordsBenchmarkStartEvent extends RecordsBenchmarkEventBase {
  readonly type: "start"
  /** The assignment of the attempt. */
  readonly assignment: string
  /** The number of the attempt — the first one is 1. */
  readonly attempt: number
  /** The settings the attempt really had. */
  readonly actual: RecordsBenchmarkSettings
  /** Whether the isolation of the attempt was verified. */
  readonly isolation: "verified" | "refused"
  /** The check that failed — null when the isolation was verified. */
  readonly reason: string | null
}

/** The usage of one model call. */
export interface RecordsBenchmarkUsageEvent extends RecordsBenchmarkEventBase {
  readonly type: "usage"
  /** The assignment of the call. */
  readonly assignment: string
  /** The number of the attempt the call belongs to. */
  readonly attempt: number
  /** The key of the call — the same on a redelivery of the same call. */
  readonly callId: string
  /** The session of the call. */
  readonly session: string
  /** The role of the call. */
  readonly role: string
  /** The provider that served the call. */
  readonly provider: string
  /** The model that answered. */
  readonly model: string
  /** The usage of the call, by category. */
  readonly billing: readonly RecordsBenchmarkBilling[]
  /** What the call was charged — null when nothing is known. */
  readonly charged: RecordsBenchmarkCharged | null
  /** What is missing from the usage. */
  readonly missing: readonly string[]
}

/** The end of an attempt. */
export interface RecordsBenchmarkResultEvent extends RecordsBenchmarkEventBase {
  readonly type: "result"
  /** The assignment of the attempt. */
  readonly assignment: string
  /** The number of the attempt. */
  readonly attempt: number
  /** What the attempt came to. */
  readonly outcome:
    | "solved"
    | "unsolved"
    | "unanswered"
    | "held"
    | "unsupported"
    | "cancelled"
    | "timeout"
    | "infrastructure-error"
  /** The verifier of the attempt — null when there was none. */
  readonly verifier: RecordsBenchmarkArtifact | null
  /** The score of the attempt — null when there was none. */
  readonly score: string | null
  /** The reason of the outcome — null when there was none. */
  readonly reason: string | null
  /** The departures from the protocol of the benchmark. */
  readonly departures: readonly string[]
  /** The timings of the attempt. */
  readonly timings: RecordsBenchmarkTimings
}

/** The evidence of one session of an attempt. */
export interface RecordsBenchmarkEvidenceEvent extends RecordsBenchmarkEventBase {
  readonly type: "evidence"
  /** The assignment of the attempt. */
  readonly assignment: string
  /** The number of the attempt. */
  readonly attempt: number
  /** The session the evidence is about. */
  readonly session: RecordsBenchmarkSession
  /** The artefacts that were captured. */
  readonly artifacts: readonly RecordsBenchmarkArtifact[]
  /** What is missing from the evidence. */
  readonly gaps: readonly string[]
}

/** The verdict about one expectation of one attempt. */
export interface RecordsBenchmarkAssessmentEvent extends RecordsBenchmarkEventBase {
  readonly type: "assessment"
  /** The assignment of the attempt. */
  readonly assignment: string
  /** The number of the attempt. */
  readonly attempt: number
  /** The key of the expectation. */
  readonly key: string
  /** What the expectation came to. */
  readonly verdict: "met" | "unmet" | "unassessed"
  /** What was observed. */
  readonly observation: string
  /** Who judged. */
  readonly assessor: string
  /** The events the judgement rests on. */
  readonly evidence: readonly string[]
  /** The assessment this one corrects — null when it corrects none. */
  readonly supersedes: string | null
}

/** The end of a run — the seal of the run. */
export interface RecordsBenchmarkFinishEvent extends RecordsBenchmarkEventBase {
  readonly type: "finish"
  /** How the run ended. */
  readonly state: "completed" | "cancelled" | "interrupted"
  /** How many events the run had before the seal. */
  readonly priorEvents: number
  /** The hash of the events the run had before the seal. */
  readonly eventsDigest: string
}

/** One event of a run. */

/** One event of a run. */
export type RecordsBenchmarkEvent =
  | RecordsBenchmarkStartEvent
  | RecordsBenchmarkUsageEvent
  | RecordsBenchmarkResultEvent
  | RecordsBenchmarkEvidenceEvent
  | RecordsBenchmarkAssessmentEvent
  | RecordsBenchmarkFinishEvent

/**
 * One event of an attempt of a run — every event of a run but the seal.
 *
 * The seal belongs to the run and not to an attempt, so the rules of an attempt work on
 * these events only.
 */
export type RecordsBenchmarkAttemptEvent = Exclude<RecordsBenchmarkEvent, RecordsBenchmarkFinishEvent>
