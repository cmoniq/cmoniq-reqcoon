import { latestSystemVersion } from "../core/system-version.js"
import type { RecordsClient } from "./client.js"
import type { RecordsRecordKind, RecordsSystemVersionRecord } from "./model.js"
import {
  allSemanticAudits,
  groupRecords,
  listEveryRecord,
  readFromService,
  type WorkspaceRecords,
  type WorkspaceRecordsOptions,
} from "./workspace-records.js"

/**
 * The records of the service with only the snapshots that the answers need.
 *
 * Every landing stores the whole snapshot of a project again, and the answers look into few
 * of them: the newest system version of each project, and the system versions that audits
 * name, because an audit stays current as long as the wording of its requirement does. A
 * reader that looks into further ones names them. The other system versions come without
 * their snapshot.
 */

/** The whole system versions that a reader keeps from one reading to the next, by their id. */
export type HeldSystemVersions = Map<string, RecordsSystemVersionRecord>

/** The ids of the system versions that a reader shows, out of the records without snapshots. */
export type ShownSystemVersions = (records: WorkspaceRecords) => Iterable<string>

/** What a reader brings to its reading. */
export interface NeededRecordsOptions {
  /**
   * The system versions the reader already has, brought up to date by the reading: a snapshot
   * never changes, so the next reading fetches only the ones that became necessary since.
   */
  readonly held?: HeldSystemVersions
  /** The system versions the reader shows beside the newest ones, such as the one of the checkout. */
  readonly shown?: ShownSystemVersions
}

/** The kinds of the workspace records beside the system versions. */
const OTHER_KINDS: readonly RecordsRecordKind[] = [
  "human-alignment-review",
  "human-requirement-review",
  "audit-report",
  "session-audit",
  "test-report",
  "release-notes",
  "proposal",
  "proposal-decision",
]

/** How many system versions are read at the same time. */
const PARALLEL_READS = 4

/** Read the records with the needed snapshots. */
export async function readNeededRecords(
  options: WorkspaceRecordsOptions,
  { held = new Map(), shown }: NeededRecordsOptions = {},
): Promise<WorkspaceRecords> {
  return await readFromService(options, async (client) => {
    const others = await Promise.all(OTHER_KINDS.map((kind) => listEveryRecord(client, { kind })))
    // The list comes last: a system version is stored before the records that name it.
    const versions = (await listEveryRecord(client, {
      kind: "system-version",
      withoutSnapshots: true,
    })) as readonly RecordsSystemVersionRecord[]
    const records = groupRecords([...versions, ...others.flat()])
    const needed = neededSnapshots(records, shown)
    const whole = await readWholeVersions(client, versions, needed, held)
    // Replaced at once and at the end: a second reading may run beside this one.
    held.clear()
    for (const [id, version] of whole) held.set(id, version)
    return {
      ...records,
      systemVersions: versions.map((version) => {
        const { snapshot: _snapshot, ...listed } = version
        // The list is newer than what was held: a release name may have been added since.
        return { ...whole.get(version.id), ...listed }
      }),
    }
  })
}

/**
 * Add the snapshots of system versions that a reader shows only now, such as one that was
 * selected after the reading. Without an answer of the service the records stay as they are,
 * and the view of the version names the missing snapshot.
 */
export async function addShownVersions(
  connect: () => WorkspaceRecordsOptions | undefined,
  records: WorkspaceRecords,
  shown: ShownSystemVersions,
): Promise<WorkspaceRecords> {
  const ids = new Set(shown(records))
  const lacking = records.systemVersions.filter((version) => ids.has(version.id) && !version.snapshot)
  if (lacking.length === 0) return records
  let way: WorkspaceRecordsOptions | undefined
  try {
    way = connect()
  } catch {
    // Broken access files: the reading of all records names them as the reason.
    return records
  }
  const completed = await readFromService(way ?? {}, async (client) => {
    const whole = await readWholeVersions(client, lacking, ids, new Map())
    return {
      ...records,
      systemVersions: records.systemVersions.map((version) => ({ ...whole.get(version.id), ...version })),
    }
  })
  return completed.available ? completed : records
}

/** The ids of the system versions whose snapshot an answer looks into. */
function neededSnapshots(records: WorkspaceRecords, shown?: ShownSystemVersions): ReadonlySet<string> {
  const stored = new Set<string>()
  const byProject = new Map<string, RecordsSystemVersionRecord[]>()
  for (const version of records.systemVersions) {
    stored.add(version.id)
    const versions = byProject.get(version.system)
    if (versions) versions.push(version)
    else byProject.set(version.system, [version])
  }
  const needed = new Set<string>()
  for (const versions of byProject.values()) needed.add(latestSystemVersion(records, versions)!.id)
  for (const id of shown?.(records) ?? []) if (stored.has(id)) needed.add(id)
  for (const audit of allSemanticAudits(records)) {
    if (audit.systemVersionId && stored.has(audit.systemVersionId)) needed.add(audit.systemVersionId)
  }
  return needed
}

/** The needed system versions with their snapshots: the held ones, and the missing ones from the service. */
async function readWholeVersions(
  client: RecordsClient,
  versions: readonly RecordsSystemVersionRecord[],
  needed: ReadonlySet<string>,
  held: ReadonlyMap<string, RecordsSystemVersionRecord>,
): Promise<HeldSystemVersions> {
  const whole: HeldSystemVersions = new Map()
  const missing: string[] = []
  for (const version of versions) {
    if (!needed.has(version.id)) continue
    // An older service does not know `withoutSnapshots` and lists the system versions whole.
    const known = version.snapshot ? version : held.get(version.id)
    if (known) whole.set(version.id, known)
    else missing.push(version.id)
  }
  const readNext = async (): Promise<void> => {
    for (let id = missing.pop(); id !== undefined; id = missing.pop()) {
      whole.set(id, (await client.getRecord(id)) as RecordsSystemVersionRecord)
    }
  }
  await Promise.all(Array.from({ length: PARALLEL_READS }, readNext))
  return whole
}
