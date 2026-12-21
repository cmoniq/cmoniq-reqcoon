import { checkRecordsRead } from "./access.js"
import { RecordsNotFoundError } from "./errors.js"
import { systemOfRecord } from "./scope.js"
import type { RecordsAccess } from "./access.js"
import type { RecordsRecordKind } from "./model.js"
import type { RecordsStore } from "./store.js"

/**
 * The parent that a filter of the benchmark records names.
 *
 * The setup of the runs and the run of the events have to be there, and the caller has to
 * be allowed to read them: a parent that is missing and a parent of another project are
 * answered the same way — as a record that does not exist — so that the answer says
 * nothing of the project the caller may not read (SRQ-REQ-084).
 */
export async function requireReadableBenchmarkParents(
  store: RecordsStore,
  access: RecordsAccess,
  request: { readonly setupId?: string; readonly runId?: string },
): Promise<void> {
  if (request.setupId !== undefined) {
    await requireReadableParent(store, access, request.setupId, "benchmark-setup")
  }
  if (request.runId !== undefined) {
    await requireReadableParent(store, access, request.runId, "benchmark-run")
  }
}

/** A parent that is there and that the caller may read. */
async function requireReadableParent(
  store: RecordsStore,
  access: RecordsAccess,
  id: string,
  kind: RecordsRecordKind,
): Promise<void> {
  const stored = await store.get(id)
  if (!stored || stored.value.kind !== kind) {
    throw new RecordsNotFoundError("the record does not exist")
  }
  const right = checkRecordsRead(access, await systemOfRecord(store, stored.value))
  if (!right.ok) {
    throw new RecordsNotFoundError("the record does not exist")
  }
}
