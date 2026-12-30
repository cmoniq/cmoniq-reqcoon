import {
  RECORDS_OPERATIONS,
  RECORDS_PROTOCOL_VERSION,
  BENCHMARK_RECORDS_CAPABILITY,
  PROMPT_VERSIONS_CAPABILITY,
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
} from "./protocol.js"
import type { RecordsOperation } from "./protocol.js"
import { RECORDS_SCHEMA_VERSION, RECORDS_RECORD_KINDS, mergeRecords } from "./model.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"
import { validateRecordsRecord } from "./validation.js"
import { buildReviewOfAcceptedProposal, checkProposalDecision } from "./proposal-rules.js"
import type { RecordsProposalRecord } from "./proposal-model.js"
import { checkBenchmarkRecord } from "./benchmark-rules.js"
import { checkPromptVersionRules } from "./prompt-rules.js"
import { checkSystemVersionNameUnique } from "./version-rules.js"
import type { BenchmarkRecordReader } from "./benchmark-verdict.js"
import { isBenchmarkRecord } from "./benchmark-model.js"
import type { RecordsBenchmarkRecord } from "./benchmark-model.js"
import {
  RecordsConflictError,
  RecordsForbiddenError,
  RecordsInvalidRequestError,
  RecordsNotFoundError,
} from "./errors.js"
import type { RecordsHealth, RecordsPage, RecordsStore } from "./store.js"
import { checkRecordsRead, checkRecordsWrite, isProjectScopedClient, recordSystem } from "./access.js"
import { requireReadableBenchmarkParents } from "./benchmark-parents.js"
import type { RecordsAccess } from "./access.js"
import { systemOfRecord } from "./scope.js"
import type { RecordsProjectScope } from "./scope.js"

/**
 * The service of the records of Reqcoon.
 *
 * The service is the only one that talks to the database. It applies the rules of the
 * plan in one order — the rights, the checks, the id, the rules of the kind, the race —
 * so that a record is stored completely or not at all, and never twice under two truths.
 */

/** What a write answers. */
export interface RecordsPutResult {
  /** Whether the record was written, or whether the delivery changed nothing. */
  readonly outcome: "stored" | "unchanged"
  /** The record as it is stored. */
  readonly record: RecordsRecord
}

/** The version of the interface that the service speaks. */
export interface RecordsServiceVersion {
  /** The version of the interface. */
  readonly protocolVersion: number
  /** The version of the shape of a record. */
  readonly schemaVersion: number
  /** The operations the service knows. */
  readonly operations: readonly RecordsOperation[]
  /**
   * What the service can do beyond the operations of the interface.
   *
   * A capability is named only when the service can do it: a client that needs the
   * benchmark records asks for `benchmarkRecordsV1` first, and a peer that does not name
   * it is an older peer — an incompatibility, never an outage (SRQ-REQ-084).
   */
  readonly capabilities: readonly string[]
}

/** What a client asks for when it wants a list. */
export interface RecordsListRequest {
  /** Only the records of this kind. */
  readonly kind?: RecordsRecordKind
  /** Only the records of this system. */
  readonly system?: string
  /** Only the system versions with this canonical release name. */
  readonly name?: string
  /** Only the prompt versions with this prompt identifier. */
  readonly promptId?: string
  /** Only the prompt versions with this SemVer version. */
  readonly version?: string
  /** Only the prompt versions with this profile. */
  readonly profile?: string
  /** Only the prompt versions targeting this IDE. */
  readonly ide?: string
  /** Only the records of this system version — its reports and its release notes. */
  readonly systemVersionId?: string
  /** Only the runs of this setup — the runs carry the setup they belong to. */
  readonly setupId?: string
  /** Only the events of this run — the events carry the run they belong to. */
  readonly runId?: string
  /** How many records the page may hold. */
  readonly limit?: number
  /** Where the page starts. */
  readonly cursor?: string
}

/** The settings of the service. */
export interface RecordsServiceOptions {
  /** The store of the records — the only way to the database. */
  readonly store: RecordsStore
}

/** The service of the records of Reqcoon. */
export class RecordsService {
  private readonly store: RecordsStore

  constructor(options: RecordsServiceOptions) {
    this.store = options.store
  }

  /** The health of the service and of its store. */
  async health(): Promise<RecordsHealth> {
    return this.store.health()
  }

  /** The version of the interface and the operations this service knows. */
  async version(): Promise<RecordsServiceVersion> {
    return {
      protocolVersion: RECORDS_PROTOCOL_VERSION,
      schemaVersion: RECORDS_SCHEMA_VERSION,
      operations: RECORDS_OPERATIONS,
      capabilities: [BENCHMARK_RECORDS_CAPABILITY, PROMPT_VERSIONS_CAPABILITY],
    }
  }

  /**
   * The projects a client may read, with the system versions that belong to them.
   *
   * The scope is read from the store on every call, so that a record that was stored
   * after the last call is judged by the rules that hold now — nothing is cached and
   * nothing is kept for later.
   */
  private async projectScope(access: RecordsAccess): Promise<RecordsProjectScope | undefined> {
    if (!isProjectScopedClient(access)) return undefined
    const systems = access.projects ?? []
    const systemVersionIds: string[] = []
    let cursor: string | undefined
    for (;;) {
      const page = await this.store.list({
        kind: "system-version",
        limit: MAX_LIST_LIMIT,
        cursor,
      })
      for (const record of page.records) {
        const system = recordSystem(record)
        if (system !== undefined && systems.includes(system)) systemVersionIds.push(record.id)
      }
      if (!page.hasMore || page.records.length === 0) break
      cursor = page.nextCursor
    }
    return { systems, systemVersionIds }
  }

  /**
   * Store one record.
   *
   * The right of the client comes first: a client that may not write a kind of record is
   * told so before its delivery is looked at. A repeated delivery of the same content is
   * accepted and changes nothing; other content under the same id is refused; a change
   * that lost the race is refused and shown.
   *
   * A decision about a proposal is checked against the proposal before it is stored: the
   * proposal must be there, and the facts of the decision must be the facts of the
   * proposal. An accepted proposal leaves a review of its new text behind (SRQ-REQ-077).
   */
  async putRecord(access: RecordsAccess, input: unknown): Promise<RecordsPutResult> {
    const validation = validateRecordsRecord(input)
    if (!validation.ok) {
      throw new RecordsInvalidRequestError(
        `the record was refused: ${validation.issues.map((issue) => issue.field).join(", ")}`,
        validation.issues,
      )
    }
    const record = validation.record
    const stored = await this.store.get(record.id)
    const right = checkRecordsWrite(access, record.kind, { stored: stored?.value, incoming: record })
    if (!right.ok) {
      throw new RecordsForbiddenError(right.message)
    }
    if (record.kind === "proposal-decision") {
      await checkProposalDecision(record, (id) => this.findProposal(id))
    }
    const merge = mergeRecords(stored?.value, record)
    if (merge.outcome === "conflict") {
      throw new RecordsConflictError(merge.reason)
    }
    if (merge.outcome === "unchanged") {
      // The decision was delivered before: the review of the new text may still be
      // missing, and the write of it changes nothing when it is there.
      await this.recordReviewOfAcceptedProposal(access, record)
      return { outcome: "unchanged", record: merge.record }
    }

    if (merge.record.kind === "system-version") {
      await checkSystemVersionNameUnique(this.store, merge.record)
    } else if (merge.record.kind === "prompt-version") {
      await checkPromptVersionRules(this.store, access, merge.record)
    }
    await this.checkBenchmarkRules(access, record)

    const result = await this.writeRecord(merge.record, stored?.rev)
    await this.recordReviewOfAcceptedProposal(access, record)
    return result
  }

  /**
   * Check the rules of the lifecycle of a benchmark record.
   *
   * The rules are checked after the merge and before the write: a delivery that is the
   * same as one that is stored changes nothing and is answered as such, and a delivery
   * that is new has to be a legal step of the run it belongs to (SRQ-REQ-083).
   */
  private async checkBenchmarkRules(access: RecordsAccess, record: RecordsRecord): Promise<void> {
    if (!isBenchmarkRecord(record.kind)) return
    const verdict = await checkBenchmarkRecord(
      record as RecordsBenchmarkRecord,
      this.benchmarkReader(),
      access,
    )
    if (verdict.ok) return
    const message = `the benchmark record was refused: ${verdict.issues
      .map((issue) => issue.field)
      .join(", ")}`
    if (verdict.kind === "forbidden") throw new RecordsForbiddenError(message)
    if (verdict.kind === "conflict") throw new RecordsConflictError(message)
    throw new RecordsInvalidRequestError(message, verdict.issues)
  }

  /**
   * The reader the rules of the benchmark records use.
   *
   * The rules need the parent of a record and the events of its run. The store has no
   * filter for a run yet, so the events of the kinds are read and the run is picked out
   * of them; the read side of the benchmark records (SRQ-REQ-084) brings the filter.
   */
  private benchmarkReader(): BenchmarkRecordReader {
    return {
      read: async (id) => (await this.store.get(id))?.value,
      readAll: async (kind) => await this.readAllOfKind(kind),
    }
  }

  /** Every record of a kind, page by page. */
  private async readAllOfKind(kind: RecordsRecordKind): Promise<readonly RecordsRecord[]> {
    const all: RecordsRecord[] = []
    let cursor: string | undefined
    for (;;) {
      const page = await this.store.list({ kind, limit: MAX_LIST_LIMIT, cursor })
      all.push(...page.records)
      if (!page.hasMore || page.records.length === 0) break
      cursor = page.nextCursor
    }
    return all
  }

  /**
   * Write a record, and answer the race when another writer was faster.
   *
   * The race is the one case where the record that is stored is not the one that was
   * written: the store refuses the write, the record is read again, and the delivery is
   * answered against what is really stored.
   */
  private async writeRecord(
    record: RecordsRecord,
    rev: string | undefined,
  ): Promise<RecordsPutResult> {
    try {
      const written = await this.store.put(record, rev)
      return { outcome: "stored", record: written.value }
    } catch (error) {
      if (!(error instanceof RecordsConflictError)) throw error
      // The race: another writer stored something between the read and the write.
      const current = await this.store.get(record.id)
      const second = mergeRecords(current?.value, record)
      if (second.outcome === "conflict") {
        throw new RecordsConflictError(second.reason)
      }
      if (second.outcome === "unchanged") {
        return { outcome: "unchanged", record: second.record }
      }
      throw error
    }
  }

  /** The proposal of a decision, as the service holds it. */
  private async findProposal(id: string): Promise<RecordsProposalRecord | undefined> {
    const stored = await this.store.get(id)
    if (!stored || stored.value.kind !== "proposal") return undefined
    return stored.value
  }

  /**
   * Record the review of the new text when the developer accepted a proposal.
   *
   * The review carries the hash of the new text, so it becomes the current review of the
   * requirement when the change lands (SRQ-REQ-077). A rejection leaves no review: it
   * is the decision that is the fact, and the reason of the decision says why.
   */
  private async recordReviewOfAcceptedProposal(
    access: RecordsAccess,
    record: RecordsRecord,
  ): Promise<void> {
    if (record.kind !== "proposal-decision" || record.status !== "accepted") return
    const proposal = await this.findProposal(record.proposalId)
    if (!proposal) return
    await this.putRecord(access, buildReviewOfAcceptedProposal(record, proposal))
  }

  /** Read one record by its id. */
  async getRecord(access: RecordsAccess, id: string): Promise<RecordsRecord> {
    if (typeof id !== "string" || id.trim().length === 0) {
      throw new RecordsInvalidRequestError("the id of the record is missing")
    }
    const stored = await this.store.get(id)
    if (!stored) {
      throw new RecordsNotFoundError("the record does not exist")
    }
    const right = checkRecordsRead(access, await systemOfRecord(this.store, stored.value))
    if (!right.ok) {
      // A record of another project is answered as if it did not exist: the answer must
      // show nothing of the project the client may not read. The message is the same as
      // for a record that was never stored, so that the answer says nothing about it.
      throw new RecordsNotFoundError("the record does not exist")
    }
    // A record that the client may read is given to it whole: the nodes, the links, the
    // differences and the prose stay as they were written. The project of the record
    // decides whether the client may read it — nothing inside it takes anything out.
    return stored.value
  }

  /**
   * Read one page of a list.
   *
   * A request for more than the maximum is refused and the limit is named: a client
   * that believes it read everything must never read a silently shortened page. A client
   * that may read only its own projects gets a page of its own projects — the records of
   * the other projects are not counted, not searched and not named in an error.
   *
   * The filters of the benchmark records name a parent: the setup of the runs and the run
   * of the events. A parent that is not there is refused, because a page of nothing would
   * say that the setup has no runs — and it has none because nobody read them
   * (SRQ-REQ-084).
   */
  async listRecords(access: RecordsAccess, request: RecordsListRequest = {}): Promise<RecordsPage> {
    const limit = request.limit ?? DEFAULT_LIST_LIMIT
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RecordsInvalidRequestError(`the limit of a page is a whole number from 1`)
    }
    if (limit > MAX_LIST_LIMIT) {
      throw new RecordsInvalidRequestError(`the limit of a page is at most ${MAX_LIST_LIMIT}`)
    }
    if (request.kind !== undefined && !RECORDS_RECORD_KINDS.includes(request.kind)) {
      throw new RecordsInvalidRequestError(
        `the kind is one of ${RECORDS_RECORD_KINDS.join(", ")}`,
      )
    }
    for (const [label, value] of [
      ["cursor", request.cursor],
      ["setupId", request.setupId],
      ["runId", request.runId],
      ["name", request.name],
      ["promptId", request.promptId],
      ["version", request.version],
      ["profile", request.profile],
      ["ide", request.ide],
    ] as const) {
      if (value !== undefined && value.trim().length === 0) {
        throw new RecordsInvalidRequestError(`the ${label} filter of a page is not empty`)
      }
    }
    const scope = await this.projectScope(access)
    if (scope && request.system !== undefined && !scope.systems.includes(request.system)) {
      throw new RecordsForbiddenError("the client may only read the records of its own projects")
    }
    await requireReadableBenchmarkParents(this.store, access, request)
    // The page holds the records of the projects the client may read — whole. Nothing is
    // taken out of a record because it names a node of another project.
    return this.store.list({
      kind: request.kind,
      system: request.system,
      limit,
      cursor: request.cursor,
      ...(request.name ? { name: request.name } : {}),
      ...(request.promptId ? { promptId: request.promptId } : {}),
      ...(request.version ? { version: request.version } : {}),
      ...(request.profile ? { profile: request.profile } : {}),
      ...(request.ide ? { ide: request.ide } : {}),
      ...(request.systemVersionId ? { systemVersionId: request.systemVersionId } : {}),
      ...(request.setupId ? { setupId: request.setupId } : {}),
      ...(request.runId ? { runId: request.runId } : {}),
      ...(scope ? { systems: scope.systems, systemVersionIds: scope.systemVersionIds } : {}),
    })
  }

}
