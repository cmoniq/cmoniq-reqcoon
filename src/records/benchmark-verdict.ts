import { checkRecordsRead } from "./access.js"
import type { RecordsAccess } from "./access.js"
import type { RecordsIssue } from "./errors.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"

/**
 * The verdict of the rules of the benchmark records.
 *
 * The rules of the lifecycle of a benchmark live in `benchmark-rules.ts` (the setup and the
 * run) and in `benchmark-event-rules.ts` (the events of a run). They share the verdict
 * they answer with and the check of the version a record names.
 */

/** What the rules need from the service to judge a record. */
export interface BenchmarkRecordReader {
  /** Read one record by its id. */
  read(id: string): Promise<RecordsRecord | undefined>
  /** Read every record of a kind. */
  readAll(kind: RecordsRecordKind): Promise<readonly RecordsRecord[]>
}

/** What the rules say about a benchmark record. */
export type BenchmarkVerdict =
  | { readonly ok: true }
  | {
      readonly ok: false
      readonly kind: "invalid_request" | "forbidden" | "conflict"
      readonly issues: readonly RecordsIssue[]
    }

/** A refusal with the field that is wrong and the way out. */
export function refused(
  kind: "invalid_request" | "forbidden" | "conflict",
  field: string,
  expected: string,
): BenchmarkVerdict {
  return { ok: false, kind, issues: [{ field, expected }] }
}

/**
 * Check that a system version is known to the service and that the writer may use it.
 *
 * A record that names a version nobody stored points at nothing, and a record of a system
 * the writer may not read belongs to a project that is not its own.
 */
export async function checkVersion(
  id: string,
  reader: BenchmarkRecordReader,
  access: RecordsAccess,
): Promise<BenchmarkVerdict> {
  const stored = await reader.read(id)
  if (!stored || stored.kind !== "system-version") {
    return refused("invalid_request", "systemVersionId", "a system version that is stored")
  }
  const right = checkRecordsRead(access, stored.system)
  if (!right.ok) {
    return refused("forbidden", "systemVersionId", "a system version of a system the client may read")
  }
  return { ok: true }
}
