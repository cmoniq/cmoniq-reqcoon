import { canonicalJson } from "../core/elements.js"
import { sortCommits } from "./model.js"
import type { RecordsRecord, RecordsRecordKind } from "./model.js"
import { snapshotsCompatible } from "./system-version-merge.js"

/**
 * The rights of the clients of the service of the records.
 *
 * The table of the plan is written here once: a client may only do what the table allows
 * it to do. The access of a client says *who* it is and not *what* it may do, so a file
 * that is edited by mistake cannot widen a right — the rights of a client live in the
 * code, the secrets of a client live in its file.
 */

/** The built-in clients the service knows. */
export const RECORDS_CLIENT_IDS = [
  "developer",
  "agents",
  "cli",
  "recorder",
  "reqoncile",
  "reader",
  "benchhound",
] as const

/** One built-in client of the service. */
export type BuiltInRecordsClientId = (typeof RECORDS_CLIENT_IDS)[number]

/** One client of the service: a built-in role or a custom project-scoped read-only client id. */
export type RecordsClientId = BuiltInRecordsClientId | (string & {})

/** Valid format for custom project-scoped read-only client ids declared in access files. */
const CUSTOM_SCOPED_CLIENT_ID_PATTERN = /^[a-z][a-z0-9-]*$/

/** True when `value` is one of the built-in client roles in `RECORDS_CLIENT_IDS`. */
export function isBuiltInRecordsClientId(value: string): value is BuiltInRecordsClientId {
  return (RECORDS_CLIENT_IDS as readonly string[]).includes(value)
}

/** True when `value` is a syntactically valid custom project-scoped read-only client id. */
export function isValidCustomScopedClientId(value: string): boolean {
  return CUSTOM_SCOPED_CLIENT_ID_PATTERN.test(value)
}

/**
 * True when a client may read only the explicit `projects` list of its access file.
 *
 * The built-in `reader` role and any custom named client id are strictly read-only and
 * project-scoped; built-in workspace roles (`developer`, `agents`, `cli`, `recorder`,
 * `reqoncile`, `benchhound`) keep their table rights.
 */
export function isProjectScopedClient(access: Pick<RecordsAccess, "clientId">): boolean {
  return access.clientId === "reader" || !isBuiltInRecordsClientId(access.clientId)
}

/** What a client may do. */
export const RECORDS_RIGHTS = [
  "read",
  "review",
  "release-notes",
  "system-version-name",
  "system-version",
  "test-report",
  "audit-report",
  "session-audit",
  "proposal",
  "decision",
  "benchmark-record",
  "prompt-version",
] as const

/** One right. */
export type RecordsRight = (typeof RECORDS_RIGHTS)[number]

/**
 * The rights of every client, as the table of the plan says.
 *
 * The developer reads, reviews and adds the name of a version and its release notes; the
 * agents and the command line read; the recorder adds system versions and test reports;
 * reqoncile adds audit reports and test reports; `reader` (and any custom project-scoped
 * client id) reads only the projects listed in its access file.
 *
 * The two human reviews share the right "review": only the developer may write them, and
 * the two agentic reviews ride on the audit report — only reqoncile may write those.
 *
 * The proposals have their own right: the developer, the agents and the command line may
 * propose a change of a requirement (SRQ-REQ-049, SRQ-REQ-072). The decision has its own
 * right too, and only the developer holds it — only the developer accepts or rejects a
 * proposal (SRQ-REQ-052, SRQ-REQ-072).
 *
 * The benchmark records have their own right as well: only benchhound holds it, because
 * only the evaluator of a benchmark writes the setup, the run and the events of a run
 * (SRQ-REQ-083).
 */
export const RECORDS_RIGHTS_BY_CLIENT: Readonly<
  Record<BuiltInRecordsClientId, readonly RecordsRight[]>
> = {
  developer: [
    "read",
    "review",
    "release-notes",
    "system-version-name",
    "session-audit",
    "proposal",
    "decision",
    "prompt-version",
  ],
  agents: ["read", "proposal", "session-audit"],
  cli: ["read", "proposal", "session-audit"],
  recorder: ["read", "system-version", "test-report", "prompt-version"],
  reqoncile: ["read", "audit-report", "test-report"],
  reader: ["read"],
  benchhound: ["read", "benchmark-record", "prompt-version"],
}

/** The right that writes a kind of record. */
export const RECORDS_RIGHT_OF_KIND: Readonly<Record<RecordsRecordKind, RecordsRight>> = {
  "system-version": "system-version",
  "release-notes": "release-notes",
  "audit-report": "audit-report",
  "session-audit": "session-audit",
  "test-report": "test-report",
  "human-requirement-review": "review",
  "human-alignment-review": "review",
  "proposal": "proposal",
  "proposal-decision": "decision",
  "benchmark-setup": "benchmark-record",
  "benchmark-run": "benchmark-record",
  "benchmark-event": "benchmark-record",
  "prompt-version": "prompt-version",
}

/** The hash of a password, with the salt it was made with. */
export interface RecordsPassword {
  /** The salt the hash was made with. */
  readonly salt: string
  /** The hash of the password. */
  readonly hash: string
}

/** The access of one client. */
export interface RecordsAccess {
  /** Which client it is. */
  readonly clientId: RecordsClientId
  /** The token the client sends with every call. */
  readonly token: string
  /** The projects the client may read — for `reader` and custom project-scoped read-only clients. */
  readonly projects?: readonly string[]
  /** The hash of the password of the developer. */
  readonly passwordHash?: RecordsPassword
}

/** What the service answers when a right is missing. */
export type RecordsAccessDecision =
  | { readonly ok: true }
  | { readonly ok: false; readonly kind: "forbidden"; readonly message: string }

/** The rights of a client, as the table gives them (custom scoped clients receive `read` only). */
export function recordsRightsOf(clientId: RecordsClientId): readonly RecordsRight[] {
  return isBuiltInRecordsClientId(clientId)
    ? RECORDS_RIGHTS_BY_CLIENT[clientId]
    : RECORDS_RIGHTS_BY_CLIENT.reader
}

/**
 * The system a record belongs to, when it carries one.
 *
 * The system versions and the human reviews name their system; the reports and the
 * release notes point at a system version, and the system of that version is looked up
 * when it is needed.
 */
export function recordSystem(record: RecordsRecord): string | undefined {
  return "system" in record ? record.system : undefined
}

/** The id of the system version a record belongs to, when it points at one. */
export function recordSystemVersionId(record: RecordsRecord): string | undefined {
  return "systemVersionId" in record ? record.systemVersionId : undefined
}

/**
 * Whether a delivery of a system version changes nothing but its name.
 *
 * The developer may add the name of a version that is already stored. The system, the
 * commits and the snapshot are the identity of the version and may not be touched by the
 * delivery — the rule of the kind refuses a change of them, and this check refuses it
 * before the client is told that the right is missing.
 */
export function isNameOnlyAddition(
  stored: RecordsRecord,
  incoming: RecordsRecord,
): boolean {
  if (stored.kind !== "system-version" || incoming.kind !== "system-version") return false
  const base = (record: RecordsRecord & { kind: "system-version" }): string =>
    canonicalJson({
      system: record.system,
      commits: sortCommits(record.commits),
    })
  if (base(stored) !== base(incoming)) return false
  if (!snapshotsCompatible(stored.snapshot, incoming.snapshot)) return false
  if (
    incoming.packageName !== undefined &&
    stored.packageName !== undefined &&
    incoming.packageName !== stored.packageName
  ) {
    return false
  }
  if (
    incoming.packageVersion !== undefined &&
    stored.packageVersion !== undefined &&
    incoming.packageVersion !== stored.packageVersion
  ) {
    return false
  }
  return true
}

/**
 * Whether a client may write a kind of record.
 *
 * The right of the kind comes from the table. The developer may add the name of a
 * system version, but only to a version that is already stored and only where nothing
 * else of the version changes.
 */
export function checkRecordsWrite(
  access: RecordsAccess,
  kind: RecordsRecordKind,
  context: { readonly stored?: RecordsRecord; readonly incoming: RecordsRecord },
): RecordsAccessDecision {
  const rights = recordsRightsOf(access.clientId)
  const required = RECORDS_RIGHT_OF_KIND[kind]

  if (kind === "system-version" && !rights.includes("system-version")) {
    if (!rights.includes("system-version-name")) {
      return {
        ok: false,
        kind: "forbidden",
        message: `the client ${access.clientId} may not write a ${kind}`,
      }
    }
    if (context.stored === undefined) {
      return {
        ok: false,
        kind: "forbidden",
        message: `the client ${access.clientId} may only add the name of a system version that is already stored`,
      }
    }
    if (!isNameOnlyAddition(context.stored, context.incoming)) {
      return {
        ok: false,
        kind: "forbidden",
        message: `the client ${access.clientId} may only add the name of a system version, not change it`,
      }
    }
    return { ok: true }
  }

  if (!rights.includes(required)) {
    return {
      ok: false,
      kind: "forbidden",
      message: `the client ${access.clientId} may not write a ${kind}`,
    }
  }
  return { ok: true }
}

/**
 * Whether a client may read a record of a system.
 *
 * Every client of the table may read. A project-scoped reader reads only its own projects:
 * a record of another project is not refused with its name, it is answered as if it did not exist.
 */
export function checkRecordsRead(
  access: RecordsAccess,
  system: string | undefined,
): RecordsAccessDecision {
  const rights = recordsRightsOf(access.clientId)
  if (!rights.includes("read")) {
    return {
      ok: false,
      kind: "forbidden",
      message: `the client ${access.clientId} may not read`,
    }
  }
  if (!isProjectScopedClient(access)) return { ok: true }

  const allowed = access.projects ?? []
  if (system === undefined) {
    return {
      ok: false,
      kind: "forbidden",
      message: "the client may only read the records of its own projects",
    }
  }
  if (!allowed.includes(system)) {
    return {
      ok: false,
      kind: "forbidden",
      message: "the client may only read the records of its own projects",
    }
  }
  return { ok: true }
}
