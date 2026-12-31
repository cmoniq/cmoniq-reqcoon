import type { RecordsRecord } from "./model.js"
import type { RecordsListFilter } from "./store.js"

/**
 * Whether a record belongs to the filter of a list.
 *
 * The systems and the system versions are the scope of a client that may read only its
 * own projects: a record of another project is not in the page at all, so it is neither
 * counted nor searched nor named.
 */
export function matchesFilter(record: RecordsRecord, filter: RecordsListFilter): boolean {
  if (filter.kind !== undefined && record.kind !== filter.kind) return false
  if (filter.system !== undefined) {
    const system = "system" in record ? record.system : undefined
    if (system !== filter.system) return false
  }
  if (filter.systemVersionId !== undefined) {
    const versionId = "systemVersionId" in record ? record.systemVersionId : undefined
    if (versionId !== filter.systemVersionId) return false
  }
  if (filter.setupId !== undefined) {
    // Only a run carries the setup it belongs to, so the filter selects the runs.
    const setupId = "setupId" in record ? record.setupId : undefined
    if (setupId !== filter.setupId) return false
  }
  if (filter.runId !== undefined) {
    // Only an event carries the run it belongs to, so the filter selects the events.
    const runId = "runId" in record ? record.runId : undefined
    if (runId !== filter.runId) return false
  }
  if (filter.name !== undefined) {
    const name = "name" in record ? record.name : undefined
    if (name !== filter.name) return false
  }
  if (filter.promptId !== undefined) {
    const promptId = "promptId" in record ? record.promptId : undefined
    if (promptId !== filter.promptId) return false
  }
  if (filter.version !== undefined) {
    const version = "version" in record ? record.version : undefined
    if (version !== filter.version) return false
  }
  if (filter.profile !== undefined) {
    const profile = "profile" in record ? record.profile : undefined
    if (profile !== filter.profile) return false
  }
  if (filter.ide !== undefined) {
    const ide = "ide" in record ? record.ide : undefined
    if (ide !== filter.ide) return false
  }
  if (filter.systems !== undefined || filter.systemVersionIds !== undefined) {
    const systems = filter.systems ?? []
    const versionIds = filter.systemVersionIds ?? []
    const system = "system" in record ? record.system : undefined
    const versionId = "systemVersionId" in record ? record.systemVersionId : undefined
    const allowed =
      (system !== undefined && systems.includes(system)) ||
      (versionId !== undefined && versionIds.includes(versionId))
    if (!allowed) return false
  }
  return true
}
