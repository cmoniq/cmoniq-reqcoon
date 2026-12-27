import type {
  RecordsAuditReportRecord,
  RecordsReleaseNotesRecord,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "./model.js"
import type {
  RecordsHumanAlignmentReviewRecord,
  RecordsHumanRequirementReviewRecord,
} from "./review-model.js"
import type {
  RecordsProposalDecisionRecord,
  RecordsProposalRecord,
} from "./proposal-model.js"
import type { RecordsBenchmarkRecord } from "./benchmark-model.js"
import type { RecordsPromptVersionRecord } from "./prompt-model.js"
import type { RecordsSessionAuditRecord } from "./session-audit-model.js"

/**
 * The kinds of record and the content the id of a record is taken over.
 *
 * The kinds live here, so that the model of the records (the rules of their identity) and
 * the kinds themselves do not grow into one file. The records of the service are the kinds
 * of §2 of `docs/records-service.md`.
 */

/** The kinds of record the service stores. */
export const RECORDS_RECORD_KINDS = [
  "system-version",
  "release-notes",
  "audit-report",
  "session-audit",
  "test-report",
  "human-requirement-review",
  "human-alignment-review",
  "proposal",
  "proposal-decision",
  "benchmark-setup",
  "benchmark-run",
  "benchmark-event",
  "prompt-version",
] as const

/** One kind of record. */
export type RecordsRecordKind = (typeof RECORDS_RECORD_KINDS)[number]

/** The fields every record carries. */
export interface RecordsRecordBase {
  /** The version of the shape of the record. */
  readonly schemaVersion: number
  /** Which kind of record it is. */
  readonly kind: RecordsRecordKind
  /** The identity of the record — the hash of its content. */
  readonly id: string
}

/** Any record of the service. */
export type RecordsRecord =
  | RecordsSystemVersionRecord
  | RecordsReleaseNotesRecord
  | RecordsAuditReportRecord
  | RecordsSessionAuditRecord
  | RecordsTestReportRecord
  | RecordsHumanRequirementReviewRecord
  | RecordsHumanAlignmentReviewRecord
  | RecordsProposalRecord
  | RecordsProposalDecisionRecord
  | RecordsBenchmarkRecord
  | RecordsPromptVersionRecord

/**
 * A record without its id — the content the id is taken over.
 *
 * The id of a record is never part of its own content, so the content can be built
 * first and the id can be taken over it afterwards. The kind that has more than one form —
 * the events of a benchmark — keeps its forms apart: a form that lost its fields would be
 * a form nobody can check.
 */
export type RecordsRecordContent = RecordsRecord extends infer One
  ? One extends { readonly id: string }
    ? Omit<One, "id">
    : never
  : never
