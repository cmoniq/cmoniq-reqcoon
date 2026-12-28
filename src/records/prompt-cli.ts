import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { printResult } from "../logging/output.js"
import type { RecordsClientId } from "./access.js"
import { RecordsClient } from "./client.js"
import type { RecordsDelivery } from "./client.js"
import { CommandError, list, text } from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import { RecordsCapabilityError } from "./errors.js"
import { openLocalRecords } from "./local-records.js"
import {
  buildPromptVersionRecord,
  supportsPromptVersions,
} from "./prompt-model.js"
import type { RecordsPromptVersionRecord } from "./prompt-model.js"
import { MAX_LIST_LIMIT, PROMPT_VERSIONS_CAPABILITY } from "./protocol.js"
import { RECORDS_SERVICE_URL_ENV, recordsConnection } from "./records-connection.js"

/**
 * CLI handlers for `reqcoon-records prompt put|sync|list|show` (SRQ-REQ-090).
 */

interface PromptFilter {
  readonly system?: string
  readonly promptId?: string
  readonly version?: string
  readonly profile?: string
  readonly ide?: string
}

interface PromptStoreHandle {
  get(id: string): Promise<RecordsPromptVersionRecord | undefined>
  list(filter: PromptFilter): Promise<readonly RecordsPromptVersionRecord[]>
  put(record: RecordsPromptVersionRecord): Promise<RecordsDelivery>
  close(): void
}

async function openPromptHandle(
  args: Arguments,
  clientIds: readonly RecordsClientId[],
): Promise<PromptStoreHandle> {
  const endpoint = text(args, "url") ?? process.env[RECORDS_SERVICE_URL_ENV]
  const directory = text(args, "access-dir")
  if (!endpoint) {
    const workspaceRoot = resolve(text(args, "workspace") ?? process.cwd())
    const local = await openLocalRecords({ workspaceRoot, clientId: clientIds[0]! })
    return {
      async get(id) {
        try {
          const rec = await local.service.getRecord(local.access, id)
          return rec.kind === "prompt-version" ? rec : undefined
        } catch {
          return undefined
        }
      },
      async list(filter) {
        const out: RecordsPromptVersionRecord[] = []
        let cursor: string | undefined
        for (;;) {
          const page = await local.service.listRecords(local.access, {
            kind: "prompt-version",
            ...filter,
            limit: MAX_LIST_LIMIT,
            ...(cursor ? { cursor } : {}),
          })
          for (const rec of page.records) {
            if (rec.kind === "prompt-version") out.push(rec)
          }
          if (!page.hasMore || !page.nextCursor) break
          cursor = page.nextCursor
        }
        return out
      },
      async put(record) {
        const result = await local.service.putRecord(local.access, record)
        return { outcome: result.outcome, record: result.record }
      },
      close: () => local.close(),
    }
  }

  let conn: { readonly endpoint: string; readonly access: string } | undefined
  for (const clientId of clientIds) {
    conn = recordsConnection(clientId, { endpoint, ...(directory ? { directory } : {}) })
    if (conn) break
  }
  if (!conn) {
    throw new CommandError(
      [
        "REFUSED: reqcoon-records prompt could not authenticate to the records service.",
        `  none of the client accesses (${clientIds.join(", ")}) were found for ${endpoint}.`,
        "  Run: reqcoon-records-access add --client developer --directory <dir>",
      ].join("\n"),
    )
  }
  const client = new RecordsClient({ endpoint: conn.endpoint, access: conn.access })
  const version = await client.version()
  if (!supportsPromptVersions(version)) {
    throw new RecordsCapabilityError(
      `the peer does not offer ${PROMPT_VERSIONS_CAPABILITY}, so it cannot serve prompt versions`,
    )
  }
  return {
    async get(id) {
      try {
        const rec = await client.getRecord(id)
        return rec.kind === "prompt-version" ? rec : undefined
      } catch {
        return undefined
      }
    },
    async list(filter) {
      const out: RecordsPromptVersionRecord[] = []
      let cursor: string | undefined
      for (;;) {
        const page = await client.listPromptVersions({
          ...filter,
          limit: MAX_LIST_LIMIT,
          ...(cursor ? { cursor } : {}),
        })
        for (const rec of page.records) {
          if (rec.kind === "prompt-version") out.push(rec)
        }
        if (!page.hasMore || !page.nextCursor) break
        cursor = page.nextCursor
      }
      return out
    },
    async put(record) {
      return await client.putRecord(record)
    },
    close: () => {},
  }
}

function readTurnsFromArgs(args: Arguments): readonly string[] {
  const turns: string[] = [...list(args, "turn")]
  for (const file of list(args, "file")) {
    const raw = readFileSync(resolve(file), "utf8")
    if (file.endsWith(".json")) {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
        turns.push(...parsed)
        continue
      }
      if (
        parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { turns?: unknown }).turns)
      ) {
        turns.push(...((parsed as { turns: string[] }).turns))
        continue
      }
    }
    turns.push(raw)
  }
  return turns
}

function parseToolVersions(entries: readonly string[]): Readonly<Record<string, string>> | undefined {
  if (entries.length === 0) return undefined
  const out: Record<string, string> = {}
  for (const entry of entries) {
    const idx = entry.indexOf("=")
    if (idx <= 0 || idx === entry.length - 1) {
      throw new CommandError(
        `REFUSED: --tool-version must be written as tool=version (got ${entry}).`,
      )
    }
    out[entry.slice(0, idx)] = entry.slice(idx + 1)
  }
  return out
}

async function commandPut(args: Arguments, emit: (line: string) => void): Promise<void> {
  const system = text(args, "system")
  const promptId = text(args, "prompt-id")
  const promptClass = text(args, "class")
  const version = text(args, "version")
  const profile = text(args, "profile") ?? "default"
  const ide = text(args, "ide") ?? "auto"
  const turns = readTurnsFromArgs(args)
  if (!system || !promptId || !promptClass || !version || turns.length === 0) {
    throw new CommandError(
      "REFUSED: reqcoon-records prompt put needs --system, --prompt-id, --class, --version, and --turn or --file.\n" +
        "  Run: reqcoon-records prompt put --system <id> --prompt-id <id> --class <class> --version <semver> --file <path>",
    )
  }
  const promises = list(args, "expected-promise")
  const toolVersions = parseToolVersions(list(args, "tool-version"))
  const record = buildPromptVersionRecord({
    system,
    promptId,
    promptClass,
    version,
    profile,
    ide,
    turns,
    ...(promises.length > 0 ? { expectedPromises: promises } : {}),
    ...(toolVersions !== undefined ? { toolVersions } : {}),
    previous: text(args, "previous") ?? null,
    createdAt: new Date().toISOString(),
  })

  const handle = await openPromptHandle(args, ["developer", "recorder", "benchhound"])
  try {
    const delivery = await handle.put(record)
    emit(
      args.json === true
        ? JSON.stringify(delivery, null, 2)
        : `${delivery.outcome}: ${delivery.record.id} (${system}/${promptId}@${version} ${profile}/${ide})`,
    )
  } finally {
    handle.close()
  }
}

function lockfileEntryToRecord(
  system: string,
  entry: Record<string, unknown>,
  createdAt: string,
): RecordsPromptVersionRecord {
  const turns = Array.isArray(entry.turns)
    ? (entry.turns as string[])
    : typeof entry.text === "string"
      ? [entry.text]
      : []
  return buildPromptVersionRecord({
    system,
    promptId: String(entry.promptId ?? ""),
    promptClass: String(entry.class ?? ""),
    version: String(entry.version ?? ""),
    profile: String(entry.profile ?? "default"),
    ide: String(entry.ide ?? "auto"),
    turns,
    ...(Array.isArray(entry.expectedPromises)
      ? { expectedPromises: entry.expectedPromises as string[] }
      : {}),
    ...(entry.toolVersions && typeof entry.toolVersions === "object"
      ? { toolVersions: entry.toolVersions as Record<string, string> }
      : {}),
    previous: typeof entry.previous === "string" ? entry.previous : null,
    createdAt,
  })
}

async function commandSync(args: Arguments, emit: (line: string) => void): Promise<void> {
  const lockfile = text(args, "lockfile")
  const system = text(args, "system")
  if (!lockfile || !system) {
    throw new CommandError(
      "REFUSED: reqcoon-records prompt sync needs --lockfile and --system.\n" +
        "  Run: reqcoon-records prompt sync --lockfile <path> --system <id>",
    )
  }
  const parsed = JSON.parse(readFileSync(resolve(lockfile), "utf8")) as {
    schemaVersion?: unknown
    entries?: unknown
  }
  if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.entries)) {
    throw new CommandError(
      `REFUSED: lockfile ${lockfile} must have schemaVersion 1 and an entries array.`,
    )
  }
  const now = new Date().toISOString()
  const records = (parsed.entries as Record<string, unknown>[]).map((entry) =>
    lockfileEntryToRecord(system, entry, now),
  )

  if (args["dry-run"] === true) {
    const summary = { dryRun: true, total: records.length, ids: records.map((rec) => rec.id) }
    emit(args.json === true ? JSON.stringify(summary, null, 2) : `dry-run: ${records.length} prompt versions`)
    return
  }

  const handle = await openPromptHandle(args, ["developer", "recorder", "benchhound"])
  try {
    let stored = 0
    let unchanged = 0
    let queued = 0
    for (const record of records) {
      const delivery = await handle.put(record)
      if (delivery.outcome === "stored") stored += 1
      else if (delivery.outcome === "unchanged") unchanged += 1
      else queued += 1
    }
    const summary = { total: records.length, stored, unchanged, queued }
    emit(
      args.json === true
        ? JSON.stringify(summary, null, 2)
        : `synced ${summary.total} prompt versions (${stored} stored, ${unchanged} unchanged, ${queued} queued)`,
    )
  } finally {
    handle.close()
  }
}

async function commandList(args: Arguments, emit: (line: string) => void): Promise<void> {
  const filter: PromptFilter = {
    ...(text(args, "system") ? { system: text(args, "system") } : {}),
    ...(text(args, "prompt-id") ? { promptId: text(args, "prompt-id") } : {}),
    ...(text(args, "version") ? { version: text(args, "version") } : {}),
    ...(text(args, "profile") ? { profile: text(args, "profile") } : {}),
    ...(text(args, "ide") ? { ide: text(args, "ide") } : {}),
  }
  const handle = await openPromptHandle(args, ["cli", "developer", "recorder", "benchhound"])
  try {
    const records = await handle.list(filter)
    if (args.json === true) {
      emit(JSON.stringify(records, null, 2))
      return
    }
    if (records.length === 0) {
      emit("(no prompt versions found)")
      return
    }
    for (const rec of records) {
      emit(`${rec.system}  ${rec.promptId}@${rec.version}  ${rec.profile}/${rec.ide}  ${rec.id}`)
    }
  } finally {
    handle.close()
  }
}

async function commandShow(
  args: Arguments,
  positionalId: string | undefined,
  emit: (line: string) => void,
): Promise<void> {
  const id = positionalId ?? text(args, "id")
  if (!id) {
    throw new CommandError(
      "REFUSED: reqcoon-records prompt show needs a prompt-version ID.\n" +
        "  Run: reqcoon-records prompt show <prompt-version-id>",
    )
  }
  const handle = await openPromptHandle(args, ["cli", "developer", "recorder", "benchhound"])
  try {
    const record = await handle.get(id)
    if (!record) throw new CommandError(`REFUSED: prompt version ${id} does not exist.\n  Run: reqcoon-records prompt list`)
    if (args.json === true) {
      emit(JSON.stringify(record, null, 2))
      return
    }
    emit(
      [
        `prompt version ${record.id}`,
        `  system: ${record.system}`,
        `  prompt: ${record.promptId}@${record.version} (${record.promptClass})`,
        `  target: profile=${record.profile} ide=${record.ide}`,
        `  contentHash: ${record.contentHash}`,
        `  previous: ${record.previous ?? "(none)"}`,
        `  turns (${record.turns.length}):`,
        ...record.turns.map((turn, idx) => `    [${idx + 1}] ${turn}`),
      ].join("\n"),
    )
  } finally {
    handle.close()
  }
}

/** Dispatch `reqcoon-records prompt <put|sync|list|show>`. */
export async function runPromptCommand(
  action: string | undefined,
  args: Arguments,
  emit: (line: string) => void = printResult,
  positionalId?: string,
): Promise<void> {
  switch (action) {
    case "put":
      await commandPut(args, emit)
      return
    case "sync":
      await commandSync(args, emit)
      return
    case "list":
      await commandList(args, emit)
      return
    case "show":
      await commandShow(args, positionalId, emit)
      return
    default:
      throw new CommandError(
        `REFUSED: unknown prompt subcommand (${action ?? "none"}); expected put, sync, list, or show.\n` +
          "  Run: reqcoon-records prompt --help",
      )
  }
}
