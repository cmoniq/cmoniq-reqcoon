import { RecordsConflictError } from "./errors.js"
import type { RecordsSystemVersionRecord } from "./model.js"
import type { RecordsStore } from "./store.js"

/**
 * Enforce uniqueness of canonical version names per system (SRQ-REQ-089).
 *
 * Refuses stamping a `name` onto a commit when another `system-version` of the same
 * `system` already claims that `name`; identical redelivery on the same ID is allowed.
 */
export async function checkSystemVersionNameUnique(
  store: RecordsStore,
  record: RecordsSystemVersionRecord,
): Promise<void> {
  if (record.name === undefined) return
  const existing = await store.list({
    kind: "system-version",
    system: record.system,
    name: record.name,
    limit: 2,
  })
  for (const candidate of existing.records) {
    if (candidate.kind !== "system-version") continue
    if (candidate.id === record.id) continue
    throw new RecordsConflictError(
      `the system ${record.system} already has version name ${record.name} on ${candidate.id}`,
    )
  }
}
