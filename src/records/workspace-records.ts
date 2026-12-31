import { RecordsClient } from "./client.js"
import { RecordsError } from "./errors.js"
import type { RecordsListRequest } from "./list-request.js"
import type {
  RecordsAuditReportRecord,
  RecordsRecord,
  RecordsReleaseNotesRecord,
  RecordsSemanticAuditRecord,
  RecordsSessionAuditRecord,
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
import { MAX_LIST_LIMIT } from "./protocol.js"

/**
 * The records of the service, as the clients see them.
 *
 * The clients read the records only from the service. When the service cannot be read,
 * the records are unavailable — never missing, never an empty list, never a file. The one
 * exception is the local cache of the client: it holds what the service last gave us, so
 * that the work continues while the service is away.
 *
 * The two kinds of human review stay apart: the requirement review and the alignment
 * review never change each other, and a client that reads one of them never sees the
 * other in its place.
 */
export interface WorkspaceRecords {
  /** False when the records could not be read. */
  readonly available: boolean
  /** Why the records are not from the service — a kind of failure, never a secret. */
  readonly reason?: string
  /** The versions of the systems. */
  readonly systemVersions: readonly RecordsSystemVersionRecord[]
  /** The alignment reviews of the humans. */
  readonly alignmentReviews: readonly RecordsHumanAlignmentReviewRecord[]
  /** The requirement reviews of the humans. */
  readonly requirementReviews: readonly RecordsHumanRequirementReviewRecord[]
  /** The reports of the audits. */
  readonly auditReports: readonly RecordsAuditReportRecord[]
  /** Parallel interactive session audits acting as stand-ins for reqoncile audits (SRQ-REQ-095). */
  readonly sessionAudits?: readonly RecordsSessionAuditRecord[]
  /** The reports of the test runs. */
  readonly testReports: readonly RecordsTestReportRecord[]
  /** The release notes of the versions. */
  readonly releaseNotes: readonly RecordsReleaseNotesRecord[]
  /** The proposals of new requirement text. */
  readonly proposals: readonly RecordsProposalRecord[]
  /** The decisions of the developer about the proposals. */
  readonly proposalDecisions: readonly RecordsProposalDecisionRecord[]
}

/** The records that nobody could read. */
export function unavailableRecords(reason: string): WorkspaceRecords {
  return {
    available: false,
    reason,
    systemVersions: [],
    alignmentReviews: [],
    requirementReviews: [],
    auditReports: [],
    sessionAudits: [],
    testReports: [],
    releaseNotes: [],
    proposals: [],
    proposalDecisions: [],
  }
}

/** The settings of the reading. */
export interface WorkspaceRecordsOptions {
  /** Where the service listens — without it there are no records. */
  readonly endpoint?: string
  /** The access of this client — without it there are no records. */
  readonly access?: string
  /** How long a call may take. */
  readonly timeoutMs?: number
  /** The fetch to use — the test uses its own. */
  readonly fetchImpl?: typeof fetch
}

/**
 * Read the records of the service.
 *
 * The service decides what the client may see: it knows the rights of the access. The
 * client only pages through what it is given, so that a list with several pages leaves
 * no record out.
 */
export async function readWorkspaceRecords(options: WorkspaceRecordsOptions = {}): Promise<WorkspaceRecords> {
  return await readFromService(options, async (client) => groupRecords(await listEveryRecord(client)))
}

/** Read from the service, and answer with unavailable records when the service cannot answer. */
export async function readFromService(
  options: WorkspaceRecordsOptions,
  read: (client: RecordsClient) => Promise<WorkspaceRecords>,
): Promise<WorkspaceRecords> {
  if (!options.endpoint || !options.access) {
    return unavailableRecords("no records service is configured")
  }
  const client = new RecordsClient({
    endpoint: options.endpoint,
    access: options.access,
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  })
  try {
    return await read(client)
  } catch (error) {
    if (error instanceof RecordsError) {
      // The service could not answer. The records are unavailable — the client never
      // answers with an empty list instead, and never falls back to files.
      return unavailableRecords(`the records service cannot answer: ${error.kind}`)
    }
    throw error
  }
}

/** Read every page of a list. */
export async function listEveryRecord(
  client: RecordsClient,
  request: Omit<RecordsListRequest, "limit" | "cursor"> = {},
): Promise<readonly RecordsRecord[]> {
  const all: RecordsRecord[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await client.listRecords({
      ...request,
      limit: MAX_LIST_LIMIT,
      ...(cursor ? { cursor } : {}),
    })
    all.push(...page.records)
    if (!page.hasMore || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return all
}

/** Sort the records into the kinds they belong to. */
export function groupRecords(records: readonly RecordsRecord[]): WorkspaceRecords {
  const systemVersions: RecordsSystemVersionRecord[] = []
  const alignmentReviews: RecordsHumanAlignmentReviewRecord[] = []
  const requirementReviews: RecordsHumanRequirementReviewRecord[] = []
  const auditReports: RecordsAuditReportRecord[] = []
  const sessionAudits: RecordsSessionAuditRecord[] = []
  const testReports: RecordsTestReportRecord[] = []
  const releaseNotes: RecordsReleaseNotesRecord[] = []
  const proposals: RecordsProposalRecord[] = []
  const proposalDecisions: RecordsProposalDecisionRecord[] = []
  for (const record of records) {
    switch (record.kind) {
      case "system-version":
        systemVersions.push(record as RecordsSystemVersionRecord)
        break
      case "human-alignment-review":
        alignmentReviews.push(record as RecordsHumanAlignmentReviewRecord)
        break
      case "human-requirement-review":
        requirementReviews.push(record as RecordsHumanRequirementReviewRecord)
        break
      case "audit-report":
        auditReports.push(record as RecordsAuditReportRecord)
        break
      case "session-audit":
        sessionAudits.push(record as RecordsSessionAuditRecord)
        break
      case "test-report":
        testReports.push(record as RecordsTestReportRecord)
        break
      case "release-notes":
        releaseNotes.push(record as RecordsReleaseNotesRecord)
        break
      case "proposal":
        proposals.push(record as RecordsProposalRecord)
        break
      case "proposal-decision":
        proposalDecisions.push(record as RecordsProposalDecisionRecord)
        break
    }
  }
  return {
    available: true,
    systemVersions,
    alignmentReviews,
    requirementReviews,
    auditReports,
    sessionAudits,
    testReports,
    releaseNotes,
    proposals,
    proposalDecisions,
  }
}

/** Every record of an answer, in one list. */
export function allRecords(records: WorkspaceRecords): readonly RecordsRecord[] {
  return [
    ...records.systemVersions,
    ...records.alignmentReviews,
    ...records.requirementReviews,
    ...records.auditReports,
    ...(records.sessionAudits ?? []),
    ...records.testReports,
    ...records.releaseNotes,
    ...records.proposals,
    ...records.proposalDecisions,
  ]
}

/** All semantic audits (automated `audit-report` and parallel `session-audit` stand-ins). */
export function allSemanticAudits(
  records: Pick<WorkspaceRecords, "auditReports" | "sessionAudits">,
): readonly RecordsSemanticAuditRecord[] {
  return [...records.auditReports, ...(records.sessionAudits ?? [])]
}
