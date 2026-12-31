import { RECORDS_SCHEMA_VERSION, expectedRecordId } from "../src/records/model.js"
import type { RecordsAccess, RecordsClientId } from "../src/records/access.js"
import type {
  RecordsAuditReportRecord,
  RecordsReleaseNotesRecord,
  RecordsSessionAuditRecord,
  RecordsSystemVersionRecord,
  RecordsTestReportRecord,
} from "../src/records/model.js"
import type {
  RecordsHumanAlignmentReviewRecord,
  RecordsHumanRequirementReviewRecord,
} from "../src/records/review-model.js"

/**
 * The records the tests of the service use.
 *
 * The data is invented: no secret, no file of the machine. The ids
 * are the ones the service computes, so that the tests deliver their records the way a
 * client does.
 */

/** The commit the samples pretend to point at. */
const COMMIT = "1111111111111111111111111111111111111111"

/** The content of the system version the other records hang on. */
const SYSTEM_VERSION_CONTENT = {
  schemaVersion: RECORDS_SCHEMA_VERSION,
  kind: "system-version" as const,
  system: "reqcoon",
  commits: [{ repository: "alignment-cockpit", commit: COMMIT }],
  snapshot: {
    nodes: [
      {
        id: "SRQ-REQ-001",
        kind: "requirement",
        hash: "a".repeat(64),
        text: "The records of Reqcoon live in one database.",
      },
    ],
  },
}

/**
 * The id of the system version the other records hang on.
 *
 * The reports and the release notes point at the version they belong to, so the id is the
 * one the service computes for it — a report that points at an id nobody stored would
 * belong to no project at all.
 */
export const SAMPLE_SYSTEM_VERSION_ID = expectedRecordId(SYSTEM_VERSION_CONTENT)

/** A system version with its snapshot. */
export function sampleSystemVersion(name?: string): RecordsSystemVersionRecord {
  const content = {
    ...SYSTEM_VERSION_CONTENT,
    ...(name === undefined ? {} : { name }),
  }
  return { ...content, id: expectedRecordId(content) }
}

/**
 * A system version of another system or with other commits.
 *
 * The identity of a version is its system and its commits, so a change of one of them
 * gives a version of its own — with an id of its own.
 */
export function sampleSystemVersionOf(options: {
  system?: string
  commit?: string
} = {}): RecordsSystemVersionRecord {
  const content = {
    ...SYSTEM_VERSION_CONTENT,
    ...(options.system === undefined ? {} : { system: options.system }),
    ...(options.commit === undefined
      ? {}
      : { commits: [{ repository: "alignment-cockpit", commit: options.commit }] }),
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The release notes of the sample system version. */
export function sampleReleaseNotes(text = "The first release of the records service."): RecordsReleaseNotesRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "release-notes" as const,
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    text,
    author: "operator",
    writtenAt: "2026-11-30T09:00:00Z",
  }
  return { ...content, id: expectedRecordId(content) }
}

/**
 * The requirement review of an agent, as the samples make it.
 *
 * It is the second result of an audit report: the agent found the wording and the content
 * of the requirement sound, with its finding and its confidence.
 */
export const SAMPLE_AGENTIC_REQUIREMENT_REVIEW = {
  verdict: "sound" as const,
  findings: ["The requirement names one database and the service uses one database."],
  confidence: 85,
  evidence: "The wording of the requirement and the code of the service agree.",
}

/** An audit report of the sample system version. */
export function sampleAuditReport(
  result: "aligned" | "drifted" = "aligned",
  options: { readonly withRequirementReview?: boolean } = {},
): RecordsAuditReportRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    startNode: "SRQ-REQ-001",
    nodes: [{ id: "SRQ-REQ-001", kind: "requirement", hash: "a".repeat(64) }],
    result,
    confidence: 90,
    evidence: "The requirement names the database and the service does exactly that.",
    differences:
      result === "drifted"
        ? [{ evidence: "The service does not use the database the requirement names.", nodes: ["SRQ-REQ-001"] }]
        : [],
    ...(options.withRequirementReview
      ? { requirementReview: SAMPLE_AGENTIC_REQUIREMENT_REVIEW }
      : {}),
    auditor: "reqoncile",
    auditedAt: "2026-11-30T10:00:00Z",
  }
  return { ...content, id: expectedRecordId(content) }
}

/** A parallel interactive session-audit stand-in for the sample project. */
export function sampleSessionAudit(
  result: "aligned" | "drifted" = "aligned",
  options: { readonly withRequirementReview?: boolean; readonly systemVersionId?: string } = {},
): RecordsSessionAuditRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "session-audit" as const,
    system: "reqcoon",
    ...(options.systemVersionId !== undefined ? { systemVersionId: options.systemVersionId } : {}),
    startNode: "SRQ-REQ-001",
    nodes: [{ id: "SRQ-REQ-001", kind: "requirement", hash: "a".repeat(64) }],
    result,
    confidence: 92,
    evidence: "Interactive post-implementation audit confirmed the requirement matches the code.",
    differences:
      result === "drifted"
        ? [{ evidence: "The implementation omits a required check.", nodes: ["SRQ-REQ-001"] }]
        : [],
    ...(options.withRequirementReview
      ? { requirementReview: SAMPLE_AGENTIC_REQUIREMENT_REVIEW }
      : {}),
    auditor: "session-agent",
    auditedAt: "2026-11-30T10:30:00Z",
    model: "gemini-neon",
    sessionId: "session-sample-1",
    requestId: "req-sample-1",
  }
  return { ...content, id: expectedRecordId(content) }
}

/** A test report of the sample system version. */
export function sampleTestReport(): RecordsTestReportRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "test-report" as const,
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    kindOfTest: "unit" as const,
    results: [
      { name: "stores every kind of record", status: "passed" as const },
      { name: "refuses a changed report", status: "passed" as const },
    ],
    ranAt: "2026-11-30T11:00:00Z",
    command: "npm test",
  }
  return { ...content, id: expectedRecordId(content) }
}

/** A human alignment review of the sample system version. */
export function sampleHumanAlignmentReview(
  status: "fulfilled" | "violated" = "fulfilled",
  srq = "SRQ-REQ-001",
): RecordsHumanAlignmentReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-alignment-review" as const,
    system: "reqcoon",
    srq,
    status,
    reviewedAt: "2026-11-30T12:00:00Z",
    reviewer: "operator",
    note: "The requirement is met by the service of this task.",
    srqHash: "b".repeat(64),
    implHash: "c".repeat(64),
    testHash: "d".repeat(64),
    docHash: "e".repeat(64),
  }
  return { ...content, id: expectedRecordId(content) }
}

/** A human requirement review of the sample system version. */
export function sampleHumanRequirementReview(
  status: "accepted" | "disputed" = "accepted",
  srq = "SRQ-REQ-001",
): RecordsHumanRequirementReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-requirement-review" as const,
    system: "reqcoon",
    srq,
    status,
    ...(status === "disputed" ? { reason: "The requirement names two databases." } : {}),
    reviewedAt: "2026-11-30T12:30:00Z",
    reviewer: "operator",
    srqHash: "b".repeat(64),
  }
  return { ...content, id: expectedRecordId(content) }
}

/**
 * The accesses the tests use.
 *
 * The tokens are invented: they are what a client sends, and nothing else knows them.
 */
export function sampleAccess(
  clientId: RecordsClientId,
  projects?: readonly string[],
): RecordsAccess {
  return {
    clientId,
    token: `sample-token-of-${clientId}-0123456789abcdef`,
    ...(projects !== undefined ? { projects } : {}),
  }
}

/** The access of every client of the table of the plan. */
export const SAMPLE_ACCESS = {
  developer: sampleAccess("developer"),
  agents: sampleAccess("agents"),
  cli: sampleAccess("cli"),
  recorder: sampleAccess("recorder"),
  reqoncile: sampleAccess("reqoncile"),
  reader: sampleAccess("reader", ["reqcoon"]),
  benchhound: sampleAccess("benchhound"),
} as const
