/**
 * The scope of a client that may read only its own projects.
 *
 * The scope decides which records a client may read: the records of the projects it is
 * allowed to read, and the records that belong to a version of one of them. It decides
 * nothing about the content of a record.
 *
 * A record that the client may read is given to it whole — with its nodes, its links,
 * its differences and its prose. The owner of a node inside such a record is not a
 * reason to take anything out of it: the record belongs to the project it was written
 * for, and the client may read the project. A record of a project the client may not
 * read is answered exactly as a record that was never stored — that is the limit of
 * plan 9, and it is decided by the project of the record.
 */

import type { RecordsRecord } from "./model.js"
import type { RecordsStore } from "./store.js"

/** The scope of a client that may read only its own projects. */
export interface RecordsProjectScope {
  /** The systems the client may read. */
  readonly systems: readonly string[]
  /** The system versions that belong to them. */
  readonly systemVersionIds: readonly string[]
}

/**
 * The system a record belongs to.
 *
 * The reports and the release notes point at a system version; the system of that version
 * is looked up, because the client that may read only its own projects must not see a
 * record of a project it does not know.
 */
export async function systemOfRecord(
  store: RecordsStore,
  record: RecordsRecord,
): Promise<string | undefined> {
  if ("system" in record) return record.system
  if ("systemVersionId" in record) {
    const version = await store.get(record.systemVersionId)
    if (version && "system" in version.value) return version.value.system
  }
  return undefined
}
