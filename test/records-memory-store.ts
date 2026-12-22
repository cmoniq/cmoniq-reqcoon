import { RecordsConflictError } from "../src/records/errors.js"
import type { RecordsHealth, RecordsListFilter, RecordsPage, RecordsStore, RecordsStoredRecord } from "../src/records/store.js"
import type { RecordsRecord } from "../src/records/model.js"

/**
 * A store that keeps the records in the process.
 *
 * The tests that are about the transport and the rights do not need a database: they
 * need a store that behaves like the one on the CouchDB. The filter of a list is the
 * same there and here, so that a client that may read only its own projects is judged
 * by the same rule in both.
 */
export class MemoryRecordsStore implements RecordsStore {
  private readonly documents = new Map<string, { value: RecordsRecord; rev: string }>()
  private revision = 0

  async init(): Promise<void> {}

  async health(): Promise<RecordsHealth> {
    return { ok: true, backend: "memory" }
  }

  async get(id: string): Promise<RecordsStoredRecord | undefined> {
    const found = this.documents.get(id)
    return found ? { value: found.value, rev: found.rev } : undefined
  }

  async put(value: RecordsRecord, expectedRev?: string): Promise<RecordsStoredRecord> {
    const found = this.documents.get(value.id)
    if (expectedRev === undefined) {
      if (found) throw new RecordsConflictError("the record is already there")
    } else if (!found || found.rev !== expectedRev) {
      throw new RecordsConflictError("the record was changed by another writer")
    }
    this.revision += 1
    const rev = `${this.revision}`
    this.documents.set(value.id, { value, rev })
    return { value, rev }
  }

  async list(filter: RecordsListFilter): Promise<RecordsPage> {
    const all = [...this.documents.values()]
      .map((entry) => entry.value)
      .filter((record) => filter.kind === undefined || record.kind === filter.kind)
      .filter(
        (record) =>
          filter.system === undefined ||
          ("system" in record ? record.system : undefined) === filter.system,
      )
      .filter(
        (record) =>
          filter.systemVersionId === undefined ||
          ("systemVersionId" in record ? record.systemVersionId : undefined) ===
            filter.systemVersionId,
      )
      .filter(
        (record) =>
          filter.setupId === undefined ||
          ("setupId" in record ? record.setupId : undefined) === filter.setupId,
      )
      .filter(
        (record) =>
          filter.runId === undefined ||
          ("runId" in record ? record.runId : undefined) === filter.runId,
      )
      .filter(
        (record) =>
          filter.name === undefined ||
          ("name" in record ? record.name : undefined) === filter.name,
      )
      .filter(
        (record) =>
          filter.promptId === undefined ||
          ("promptId" in record ? record.promptId : undefined) === filter.promptId,
      )
      .filter(
        (record) =>
          filter.version === undefined ||
          ("version" in record ? record.version : undefined) === filter.version,
      )
      .filter(
        (record) =>
          filter.profile === undefined ||
          ("profile" in record ? record.profile : undefined) === filter.profile,
      )
      .filter(
        (record) =>
          filter.ide === undefined ||
          ("ide" in record ? record.ide : undefined) === filter.ide,
      )
      .filter((record) => {
        if (filter.systems === undefined && filter.systemVersionIds === undefined) return true
        const systems = filter.systems ?? []
        const versionIds = filter.systemVersionIds ?? []
        const system = "system" in record ? record.system : undefined
        const versionId = "systemVersionId" in record ? record.systemVersionId : undefined
        return (
          (system !== undefined && systems.includes(system)) ||
          (versionId !== undefined && versionIds.includes(versionId))
        )
      })
      .sort((left, right) => left.id.localeCompare(right.id))
    const start =
      filter.cursor === undefined ? 0 : all.findIndex((record) => record.id === filter.cursor) + 1
    const page = all.slice(start, start + filter.limit)
    return {
      records: page,
      hasMore: start + filter.limit < all.length,
      nextCursor: page.length > 0 ? page[page.length - 1].id : undefined,
    }
  }
}
