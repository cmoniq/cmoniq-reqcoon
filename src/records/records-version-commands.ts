/**
 * Version-bound `reqcoon-records` CLI commands (`release-notes` and `show`) and local/remote handle (SRQ-REQ-065).
 *
 * Kept separate from `records-cli.ts` so the CLI dispatcher stays concise under the file-size budget.
 */

import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { printResult } from "../logging/output.js"
import type { RecordsClientId } from "./access.js"
import { clientSettings, CommandError, list, text } from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import { RecordsClient, type RecordsPutOutcome } from "./client.js"
import { openLocalRecords } from "./local-records.js"
import { RECORDS_SCHEMA_VERSION, recordsContentId, recordsIdentityContent } from "./model.js"
import type { RecordsRecord, RecordsSystemVersionRecord } from "./model.js"
import { MAX_LIST_LIMIT } from "./protocol.js"
import { RECORDS_SERVICE_URL_ENV } from "./records-connection.js"
import {
  releaseNotesUsageRefusal,
  unknownVersionRefusal,
  versionViewUsageRefusal,
} from "./records-refusals.js"
import { buildVersionView, listAllRecordsForVersion, renderVersionView } from "./version-view.js"

/**
 * What a delivery to the service answered.
 *
 * A record that waits in the local outbox is not stored yet: the line says so, so that
 * nobody believes a record is in the service while it is only queued.
 */
export function deliveryLine(outcome: RecordsPutOutcome, stored: string, already: string): string {
  if (outcome === "queued") {
    return "the record waits in the local outbox until the service of the records is back"
  }
  return outcome === "stored" ? stored : already
}

/** The client of the service, with the access of a client out of the access directory. */
function makeClient(args: Arguments, clientId: RecordsClientId): RecordsClient {
  const settings = clientSettings(args, clientId)
  return new RecordsClient({ endpoint: settings.endpoint, access: settings.access })
}

/** Open a read/write handle against the configured records service or local `.reqcoon/records.db`. */
export async function openRecordsHandle(
  args: Arguments,
  clientId: RecordsClientId,
): Promise<{
  get(id: string): Promise<RecordsRecord | undefined>
  list(request: {
    kind?: RecordsRecord["kind"]
    system?: string
    name?: string
    systemVersionId?: string
    limit: number
    cursor?: string
  }): Promise<{ records: readonly RecordsRecord[]; hasMore: boolean; nextCursor?: string }>
  put(record: RecordsRecord): Promise<{ outcome: RecordsPutOutcome; record: RecordsRecord }>
  close(): void
}> {
  const endpoint = text(args, "url") ?? process.env[RECORDS_SERVICE_URL_ENV]
  if (!endpoint) {
    const workspaceRoot = resolve(text(args, "workspace") ?? process.cwd())
    const local = await openLocalRecords({ workspaceRoot, clientId })
    return {
      async get(id) {
        try {
          return await local.service.getRecord(local.access, id)
        } catch {
          return undefined
        }
      },
      list: (request) => local.service.listRecords(local.access, request),
      async put(record) {
        const res = await local.service.putRecord(local.access, record)
        return { outcome: res.outcome, record: res.record }
      },
      close: () => local.close(),
    }
  }
  const client = makeClient(args, clientId)
  return {
    async get(id) {
      try {
        return await client.getRecord(id)
      } catch {
        return undefined
      }
    },
    list: (request) => client.listRecords(request),
    put: (record) => client.putRecord(record),
    close: () => {},
  }
}

/** Add the name of a version and send its release notes. */
export async function commandReleaseNotes(args: Arguments): Promise<void> {
  const versionId = text(args, "system-version")
  const file = text(args, "file")
  if (!versionId || !file) {
    throw new CommandError(releaseNotesUsageRefusal())
  }
  const body = readFileSync(resolve(file), "utf8")
  const handle = await openRecordsHandle(args, "developer")
  try {
    const rawStored = await handle.get(versionId)
    const stored = rawStored?.kind === "system-version" ? rawStored : undefined
    if (!stored) {
      throw new CommandError(unknownVersionRefusal(versionId, "release notes"))
    }
    const name = text(args, "name")
    if (name) {
      const named: RecordsSystemVersionRecord = { ...stored, name }
      const id = recordsContentId("system-version", recordsIdentityContent(named))
      await handle.put({ ...named, id })
      if (args.json !== true) printResult(`the version ${versionId} has the name ${name}`)
    }
    const supersedes = text(args, "supersedes")
    const record = {
      kind: "release-notes" as const,
      schemaVersion: RECORDS_SCHEMA_VERSION,
      systemVersionId: versionId,
      text: body,
      author: text(args, "author") ?? "developer",
      writtenAt: new Date().toISOString(),
      ...(supersedes ? { supersedes } : {}),
    }
    const id = recordsContentId("release-notes", recordsIdentityContent(record))
    const written = await handle.put({ ...record, id } as RecordsRecord)
    if (args.json === true) {
      printResult(JSON.stringify(written, null, 2))
      return
    }
    printResult(deliveryLine(written.outcome, "the release notes are stored", "the notes were already stored"))
  } finally {
    handle.close()
  }
}

/** Show a version with everything it has and everything it does not have. */
export async function commandShow(args: Arguments): Promise<void> {
  const explicitVersionId = list(args, "id")[0] ?? text(args, "system-version")
  const system = text(args, "system")
  const name = text(args, "name")
  if (!explicitVersionId && !(system && name)) {
    throw new CommandError(versionViewUsageRefusal())
  }
  const handle = await openRecordsHandle(args, "cli")
  try {
    let version: RecordsSystemVersionRecord | undefined
    if (explicitVersionId) {
      const stored = await handle.get(explicitVersionId)
      version = stored?.kind === "system-version" ? stored : undefined
    } else if (system && name) {
      const found = await handle.list({ kind: "system-version", system, name, limit: MAX_LIST_LIMIT })
      const candidate = found.records.find((r): r is RecordsSystemVersionRecord => r.kind === "system-version")
      version = candidate
    }
    if (!version) {
      throw new CommandError(unknownVersionRefusal(explicitVersionId ?? `${system}@${name}`, "show"))
    }
    const boundRecords = await listAllRecordsForVersion((req) => handle.list(req), version.id)
    const view = buildVersionView({ systemVersion: version, records: boundRecords })
    if (args.json === true) {
      printResult(JSON.stringify(view, null, 2))
      return
    }
    printResult(renderVersionView(view))
  } finally {
    handle.close()
  }
}
