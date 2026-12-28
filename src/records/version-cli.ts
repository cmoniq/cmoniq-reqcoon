import { realpathSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import { discoverWorkspaceManifests, loadSystemManifest } from "../core/manifest.js"
import type { SystemManifest } from "../core/types.js"
import { printResult } from "../logging/output.js"
import type { RecordsClientId } from "./access.js"
import { RecordsClient } from "./client.js"
import type { RecordsDelivery } from "./client.js"
import { CommandError, list, text } from "./cli-args.js"
import type { Arguments } from "./cli-args.js"
import { resolveRepositoryRoot } from "./git.js"
import { openLocalRecords } from "./local-records.js"
import type { RecordsSystemVersionRecord } from "./model.js"
import { MAX_LIST_LIMIT } from "./protocol.js"
import { RECORDS_SERVICE_URL_ENV, recordsConnection } from "./records-connection.js"
import {
  repositoryRefusal,
  unknownSystemRefusal,
  unknownVersionRefusal,
} from "./records-refusals.js"
import { buildSystemVersionSnapshot } from "./snapshot.js"
import type { RecordsRepositoryRef } from "./snapshot.js"

/**
 * CLI handlers for `reqcoon-records version set|resolve|list` (SRQ-REQ-089).
 *
 * Operates against the configured records service (`--url` or `REQCOON_RECORDS_URL`), or
 * directly against `.reqcoon/records.db` in `--workspace` when no service is configured.
 */

interface VersionStoreHandle {
  get(id: string): Promise<RecordsSystemVersionRecord | undefined>
  list(filter: { system?: string; name?: string }): Promise<readonly RecordsSystemVersionRecord[]>
  put(record: RecordsSystemVersionRecord): Promise<RecordsDelivery>
  close(): void
}

function findManifest(workspaceRoot: string, system: string): SystemManifest {
  const manifests = discoverWorkspaceManifests(workspaceRoot)
  const systems: string[] = []
  for (const path of manifests) {
    const manifest = loadSystemManifest(path)
    if (manifest.id === system) return manifest
    systems.push(manifest.id)
  }
  throw new CommandError(unknownSystemRefusal(system, systems))
}

function snapshotRecordFromWorkspace(
  workspaceRoot: string,
  system: string,
  args: Arguments,
): RecordsSystemVersionRecord {
  const manifest = findManifest(workspaceRoot, system)
  const repoRoot = realpathSync(resolveRepositoryRoot(manifest.rootDir))
  const realRootDir = realpathSync(manifest.rootDir)
  const realManifestPath = realpathSync(manifest.manifestPath)
  const manifestRepoRoot = realpathSync(resolveRepositoryRoot(dirname(realManifestPath)))
  const crossRepo = manifestRepoRoot !== repoRoot
  const manifestPath = relative(crossRepo ? manifestRepoRoot : repoRoot, realManifestPath).replace(/\\/g, "/")
  const projectRootInRepo = crossRepo ? relative(repoRoot, realRootDir).replace(/\\/g, "/") || "." : undefined
  const commit = text(args, "commit")
  const repositories: RecordsRepositoryRef[] = [{ name: "the project", path: repoRoot, commit }]
  for (const entry of list(args, "repository")) {
    const [name, path] = entry.split("=", 2)
    if (!name || !path) throw new CommandError(repositoryRefusal(entry))
    repositories.push({ name, path: resolve(path), commit })
  }
  return buildSystemVersionSnapshot({
    system,
    repositories,
    manifestPath,
    ...(crossRepo ? { manifestRepository: { name: "workspace", path: manifestRepoRoot }, projectRootInRepo } : {}),
  })
}

async function openHandle(
  args: Arguments,
  clientIds: readonly RecordsClientId[],
): Promise<VersionStoreHandle> {
  const endpoint = text(args, "url") ?? process.env[RECORDS_SERVICE_URL_ENV]
  const directory = text(args, "access-dir")
  if (!endpoint) {
    const workspaceRoot = resolve(text(args, "workspace") ?? process.cwd())
    const local = await openLocalRecords({ workspaceRoot, clientId: clientIds[0]! })
    return {
      async get(id) {
        try {
          const rec = await local.service.getRecord(local.access, id)
          return rec.kind === "system-version" ? rec : undefined
        } catch {
          return undefined
        }
      },
      async list(filter) {
        const out: RecordsSystemVersionRecord[] = []
        let cursor: string | undefined
        for (;;) {
          const page = await local.service.listRecords(local.access, {
            kind: "system-version",
            ...(filter.system ? { system: filter.system } : {}),
            ...(filter.name ? { name: filter.name } : {}),
            limit: MAX_LIST_LIMIT,
            ...(cursor ? { cursor } : {}),
          })
          for (const record of page.records) {
            if (record.kind === "system-version") out.push(record)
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
    conn = recordsConnection(clientId, {
      endpoint,
      ...(directory ? { directory } : {}),
    })
    if (conn) break
  }
  if (!conn) {
    throw new CommandError(
      [
        "REFUSED: reqcoon-records version could not authenticate to the records service.",
        `  none of the client accesses (${clientIds.join(", ")}) were found for ${endpoint}.`,
        "  Run: reqcoon-records-access add --client developer --directory <dir>",
      ].join("\n"),
    )
  }
  const client = new RecordsClient({ endpoint: conn.endpoint, access: conn.access })
  return {
    async get(id) {
      try {
        const rec = await client.getRecord(id)
        return rec.kind === "system-version" ? rec : undefined
      } catch {
        return undefined
      }
    },
    async list(filter) {
      const out: RecordsSystemVersionRecord[] = []
      let cursor: string | undefined
      for (;;) {
        const page = await client.listRecords({
          kind: "system-version",
          ...(filter.system ? { system: filter.system } : {}),
          ...(filter.name ? { name: filter.name } : {}),
          limit: MAX_LIST_LIMIT,
          ...(cursor ? { cursor } : {}),
        })
        for (const record of page.records) {
          if (record.kind === "system-version") out.push(record)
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

async function commandSet(args: Arguments, emit: (line: string) => void): Promise<void> {
  const name = text(args, "name")
  const system = text(args, "system")
  const versionId = text(args, "system-version")
  const releaseTag = text(args, "release-tag")
  if (!name || (!versionId && !system)) {
    throw new CommandError(
      [
        "REFUSED: reqcoon-records version set needs a version name and target system version.",
        "  provide --name <semver> together with --system-version <id> or --system <id> [--workspace <dir>].",
        "  Run: reqcoon-records version set --system <id> --name <semver> --workspace <dir>",
      ].join("\n"),
    )
  }

  if (versionId) {
    const handle = await openHandle(args, ["developer", "recorder"])
    try {
      const stored = await handle.get(versionId)
      if (!stored) throw new CommandError(unknownVersionRefusal(versionId, "version set"))
      if (system && stored.system !== system) {
        throw new CommandError(
          `REFUSED: version ${versionId} belongs to system ${stored.system}, not ${system}.\n  Pass --system ${stored.system}, or leave --system away.`,
        )
      }
      const next: RecordsSystemVersionRecord = {
        ...stored,
        name,
        ...(releaseTag ? { releaseTag } : {}),
      }
      const delivery = await handle.put(next)
      if (args.json === true) {
        emit(JSON.stringify(delivery, null, 2))
        return
      }
      emit(`${delivery.outcome}: ${delivery.record.id} (${stored.system}@${name})`)
    } finally {
      handle.close()
    }
    return
  }

  const workspaceRoot = resolve(text(args, "workspace") ?? process.cwd())
  const snapshotted = snapshotRecordFromWorkspace(workspaceRoot, system!, args)
  const existingHandle = await openHandle(args, ["cli", "developer", "recorder"])
  let stored: RecordsSystemVersionRecord | undefined
  try {
    stored = await existingHandle.get(snapshotted.id)
  } finally {
    existingHandle.close()
  }

  const writerRoles: readonly RecordsClientId[] = stored
    ? ["developer", "recorder"]
    : ["recorder"]
  const writer = await openHandle(args, writerRoles)
  try {
    const base = stored ?? snapshotted
    const next: RecordsSystemVersionRecord = {
      ...base,
      name,
      ...(releaseTag ? { releaseTag } : {}),
    }
    const delivery = await writer.put(next)
    if (args.json === true) {
      emit(JSON.stringify(delivery, null, 2))
      return
    }
    emit(`${delivery.outcome}: ${delivery.record.id} (${system}@${name})`)
  } finally {
    writer.close()
  }
}

async function commandResolve(args: Arguments, emit: (line: string) => void): Promise<void> {
  const system = text(args, "system")
  const name = text(args, "name")
  if (!system || !name) {
    throw new CommandError(
      [
        "REFUSED: reqcoon-records version resolve needs --system and --name.",
        "  Run: reqcoon-records version resolve --system <id> --name <semver>",
      ].join("\n"),
    )
  }
  const handle = await openHandle(args, ["cli", "developer", "recorder"])
  try {
    const found = await handle.list({ system, name })
    if (found.length === 0) {
      throw new CommandError(
        [
          "REFUSED: reqcoon-records version resolve found no matching version.",
          `  no system-version exists for ${system} with name ${name}.`,
          `  Run: reqcoon-records version list --system ${system}`,
        ].join("\n"),
      )
    }
    const record = found[0]!
    if (args.json === true) {
      emit(JSON.stringify(record, null, 2))
      return
    }
    const commit = record.commits[0]?.commit.slice(0, 12) ?? "(none)"
    const tag = record.releaseTag ? ` tag=${record.releaseTag}` : ""
    const pkg =
      record.packageName && record.packageVersion
        ? ` package=${record.packageName}@${record.packageVersion}`
        : ""
    emit(`${record.id}  ${record.system}@${record.name ?? "(unnamed)"}${tag}${pkg}  commit=${commit}`)
  } finally {
    handle.close()
  }
}

async function commandList(args: Arguments, emit: (line: string) => void): Promise<void> {
  const system = text(args, "system")
  const namedOnly = args["named-only"] === true
  const handle = await openHandle(args, ["cli", "developer", "recorder"])
  try {
    const all = await handle.list({ ...(system ? { system } : {}) })
    const filtered = namedOnly ? all.filter((record) => record.name !== undefined) : all
    if (args.json === true) {
      emit(JSON.stringify(filtered, null, 2))
      return
    }
    if (filtered.length === 0) {
      emit("(no system versions found)")
      return
    }
    for (const record of filtered) {
      const commit = record.commits[0]?.commit.slice(0, 12) ?? "(none)"
      const label = record.name ?? "(unnamed)"
      const tag = record.releaseTag ? `  ${record.releaseTag}` : ""
      emit(`${record.system}  ${label}  ${commit}  ${record.id}${tag}`)
    }
  } finally {
    handle.close()
  }
}

/** Dispatch `reqcoon-records version <set|resolve|list>`. */
export async function runVersionCommand(
  action: string | undefined,
  args: Arguments,
  emit: (line: string) => void = printResult,
): Promise<void> {
  switch (action) {
    case "set":
      await commandSet(args, emit)
      return
    case "resolve":
      await commandResolve(args, emit)
      return
    case "list":
      await commandList(args, emit)
      return
    default:
      throw new CommandError(
        [
          "REFUSED: unknown version subcommand.",
          `  expected set, resolve, or list (got ${action ?? "none"}).`,
          "  Run: reqcoon-records version --help",
        ].join("\n"),
      )
  }
}
