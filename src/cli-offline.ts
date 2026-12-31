import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { ReqoncileAuditRecord } from "./core/types.js"
import { queueRecord } from "./records/offline-cache.js"
import { RECORDS_SERVICE_URL_ENV, writeRecordsRecord } from "./records/records-connection.js"
import { syncRecordsService, WRITER_CLIENT_BY_KIND } from "./records/records-sync.js"
import { validateRecordsRecord } from "./records/validation.js"
import { proposalReplayGuard } from "./ui/proposal-guard.js"
import { CachedReqcoonStore } from "./store/sync.js"
import type { ReqoncileTaskEntry } from "./store/types.js"
import { printResult, reportRefusal } from "./logging/output.js"
import { eventOf } from "./logging/events.js"
import { auditFileMissingRefusal, recordAuditUsageRefusal, recordRefusedRefusal } from "./cli-refusals.js"

function readFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name)
  if (idx < 0 || idx + 1 >= args.length) return undefined
  return args[idx + 1]
}

/**
 * CLI handlers for Reqcoon's offline cache & sync commands (`record-audit`, `cache-status`, `sync`).
 * Returns `undefined` when `cmd` is not an offline-store command.
 */
export async function runOfflineCliCommand(
  cmd: string,
  rest: string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number | undefined> {
  if (cmd === "record-audit") {
    const system = readFlag(rest, "--system")
    const auditsFile = readFlag(rest, "--audits-file")
    const tasksFile = readFlag(rest, "--tasks-file")
    const recordsFile = readFlag(rest, "--records-file")
    const asJson = rest.includes("--json")
    if (!system || (!auditsFile && !tasksFile && !recordsFile)) {
      reportRefusal(recordAuditUsageRefusal(), eventOf("reqcoon", "audit", "refused"))
      return 2
    }
    const store = new CachedReqcoonStore({ workspaceRoot: root })
    let auditsRecorded = 0
    let tasksRecorded = 0
    let recordsRecorded = 0
    let recordsStoredLocally = 0
    let recordsQueued = 0
    let mode: "online" | "offline" | "local" = "offline"

    if (auditsFile) {
      const abs = resolve(auditsFile)
      if (!existsSync(abs)) {
        reportRefusal(auditFileMissingRefusal("audits", abs), eventOf("reqcoon", "audit", "refused"))
        return 1
      }
      const parsed = JSON.parse(readFileSync(abs, "utf8")) as
        | { audits?: ReqoncileAuditRecord[] }
        | ReqoncileAuditRecord[]
      const audits = Array.isArray(parsed) ? parsed : Array.isArray(parsed.audits) ? parsed.audits : []
      const res = await store.recordAudits(system, audits)
      auditsRecorded = res.written
      if (res.mode === "online") mode = "online"
    }

    if (tasksFile) {
      const abs = resolve(tasksFile)
      if (!existsSync(abs)) {
        reportRefusal(auditFileMissingRefusal("tasks", abs), eventOf("reqcoon", "audit", "refused"))
        return 1
      }
      const parsed = JSON.parse(readFileSync(abs, "utf8")) as
        | { tasks?: ReqoncileTaskEntry[] }
        | ReqoncileTaskEntry[]
      const tasks = Array.isArray(parsed) ? parsed : Array.isArray(parsed.tasks) ? parsed.tasks : []
      const res = await store.recordTasks(system, tasks)
      tasksRecorded = res.written
      if (res.mode === "online") mode = "online"
    }

    if (recordsFile) {
      const abs = resolve(recordsFile)
      if (!existsSync(abs)) {
        reportRefusal(auditFileMissingRefusal("records", abs), eventOf("reqcoon", "audit", "refused"))
        return 1
      }
      const parsed = JSON.parse(readFileSync(abs, "utf8")) as
        | { records?: unknown[] }
        | unknown[]
      const raw = Array.isArray(parsed) ? parsed : Array.isArray(parsed.records) ? parsed.records : []
      const hasRemoteService = Boolean(process.env[RECORDS_SERVICE_URL_ENV]?.trim())
      for (const entry of raw) {
        // The record is checked against the rules of the service before it is written or
        // waits: a record that the service would refuse must never be persisted or queued.
        const validation = validateRecordsRecord(entry)
        if (!validation.ok) {
          const issues = validation.issues
            .map((issue) => `${issue.field} (${issue.expected})`)
            .join(", ")
          reportRefusal(recordRefusedRefusal(abs, issues), eventOf("reqcoon", "audit", "refused"))
          return 1
        }
        if (!hasRemoteService) {
          // SRQ-REQ-080: when no remote records service is configured, persist directly
          // into the workspace's local SQLite store (`.reqcoon/records.db`).
          const writer = WRITER_CLIENT_BY_KIND[validation.record.kind]
          try {
            await writeRecordsRecord(writer, validation.record, {
              workspaceRoot: root,
              endpoint: "",
            })
          } catch (err) {
            const detail = err instanceof Error ? err.message : String(err)
            reportRefusal(recordRefusedRefusal(abs, detail), eventOf("reqcoon", "audit", "refused"))
            return 1
          }
          recordsRecorded++
          recordsStoredLocally++
          if (mode === "offline") mode = "local"
        } else {
          // SRQ-REQ-064: when a remote records service is configured, queue into the
          // durable outbox so `reqcoon sync` or the next reconnect delivers it.
          queueRecord(store, validation.record)
          recordsRecorded++
          recordsQueued++
        }
      }
    }

    const status = store.status()
    const payload = {
      system,
      mode,
      auditsRecorded,
      tasksRecorded,
      recordsRecorded,
      pendingOutbox: status.pending,
      outboxDir: status.outboxDir,
    }
    if (asJson) {
      await writeOut(`${JSON.stringify(payload, null, 2)}\n`)
    } else {
      printResult(
        `Registered ${auditsRecorded} audit(s) and ${tasksRecorded} task(s) for ${system} ` +
          `(${mode}; ${status.pending} pending in outbox)`,
      )
      if (recordsStoredLocally > 0) {
        printResult(
          `Stored ${recordsStoredLocally} record(s) in the local workspace store (.reqcoon/records.db)`,
        )
      }
      if (recordsQueued > 0) {
        printResult(
          `Queued ${recordsQueued} record(s) of the service of the records — ` +
            `they wait in the outbox until the service answers`,
        )
      }
    }
    return 0
  }

  if (cmd === "cache-status") {
    const asJson = rest.includes("--json")
    const store = new CachedReqcoonStore({ workspaceRoot: root })
    const status = store.status()
    if (asJson) {
      await writeOut(`${JSON.stringify(status, null, 2)}\n`)
    } else {
      printResult(`Reqcoon offline cache (${status.cacheRoot})`)
      printResult(`  service: ${status.serviceUrl ?? "(not configured — offline mode)"}`)
      printResult(`  outbox:  ${status.pending} pending, ${status.parked} parked, ${status.rejected} rejected`)
      for (const [col, info] of Object.entries(status.collections)) {
        const age = info.snapshotAgeSeconds !== undefined ? `${info.snapshotAgeSeconds}s ago` : "no snapshot"
        printResult(`  - ${col}: ${info.snapshotDocs} in snapshot (${age}), ${info.pendingOutbox} pending`)
      }
    }
    return 0
  }

  if (cmd === "sync") {
    const dryRun = rest.includes("--dry-run")
    const asJson = rest.includes("--json")
    const store = new CachedReqcoonStore({ workspaceRoot: root })
    const report = await store.sync({ dryRun })
    // The records of the service of the records speak another protocol than the remote server
    // above: the client of the records delivers them, so that `reqcoon sync` flushes the
    // queued human reviews of the requirements as well (SRQ-REQ-064).
    const records = await syncRecordsService({
      workspaceRoot: root,
      store,
      dryRun,
      guard: proposalReplayGuard(root),
    })
    if (asJson) {
      await writeOut(`${JSON.stringify({ ...report, records }, null, 2)}\n`)
    } else {
      printResult(
        `Reqcoon sync (${report.serviceUrl ?? "no service configured"}): ` +
          `${report.reachable ? "reachable" : "offline"}, ` +
          `${report.outcomes.filter((o) => o.state === "written").length} written, ` +
          `${report.pending} pending, ${report.parked} parked`,
      )
      printResult(
        `  records (${records.endpoint ?? "no service of the records configured"}): ` +
          `${records.written} written, ${records.pending} pending, ${records.parked} parked` +
          (records.reason ? ` — ${records.reason}` : ""),
      )
    }
    return 0
  }

  return undefined
}
