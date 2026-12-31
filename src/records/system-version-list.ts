import { matchesFilter } from "./list-filter.js"
import type { RecordsRecord, RecordsSystemVersionRecord } from "./model.js"
import { MAX_LIST_LIMIT } from "./protocol.js"
import type { RecordsListFilter, RecordsPage, RecordsStore } from "./store.js"

/**
 * The system versions of the store without their snapshots, kept in the memory of the service.
 *
 * Every landing stores the whole snapshot of a project again, so a reading of all system
 * versions gets slower with every landing. The list reads them once and takes in every
 * system version that the service writes afterwards. The service is the only writer of its
 * database, so the list stays complete; a database that was restored from a backup needs a
 * new start of the service.
 */
export class SystemVersionList {
  private readonly store: RecordsStore
  private readonly versions = new Map<string, RecordsSystemVersionRecord>()
  private loading: Promise<void> | undefined

  constructor(store: RecordsStore) {
    this.store = store
  }

  /** Read the system versions of the store once. A reading that failed is tried again. */
  async load(): Promise<void> {
    this.loading ??= this.readStore().catch((error: unknown) => {
      this.loading = undefined
      throw error
    })
    await this.loading
  }

  /** Take in a record that the service wrote — anything but a system version is passed over. */
  keep(record: RecordsRecord): void {
    if (record.kind !== "system-version") return
    const { snapshot: _snapshot, ...version } = record
    this.versions.set(version.id, version)
  }

  /** One page, in the order of the ids and by the same filter as a page of the store. */
  async page(filter: RecordsListFilter): Promise<RecordsPage> {
    await this.load()
    const { cursor } = filter
    const matching = [...this.versions.values()]
      .filter((version) => cursor === undefined || version.id > cursor)
      .filter((version) => matchesFilter(version, filter))
      .sort((left, right) => (left.id < right.id ? -1 : 1))
    const records = matching.slice(0, filter.limit)
    return { records, hasMore: matching.length > records.length, nextCursor: records.at(-1)?.id }
  }

  private async readStore(): Promise<void> {
    let cursor: string | undefined
    for (;;) {
      const page = await this.store.list({ kind: "system-version", limit: MAX_LIST_LIMIT, cursor })
      for (const record of page.records) {
        // A system version that was written during the reading is newer than the page.
        if (!this.versions.has(record.id)) this.keep(record)
      }
      if (!page.hasMore || page.records.length === 0) return
      cursor = page.nextCursor
    }
  }
}
