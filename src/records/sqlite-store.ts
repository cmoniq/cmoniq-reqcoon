import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { RecordsConflictError } from "./errors.js"
import type { RecordsRecord } from "./model.js"
import type { RecordsHealth, RecordsListFilter, RecordsPage, RecordsStore, RecordsStoredRecord } from "./store.js"

/**
 * Embedded SQLite implementation of `RecordsStore` using Node's built-in `node:sqlite`.
 *
 * Gives standalone/external installations zero-config durable persistence (`.reqcoon/records.db`)
 * without requiring Docker or CouchDB on day one (Vision 2).
 */
export class SqliteRecordsStore implements RecordsStore {
  private db: DatabaseSync | undefined

  constructor(private readonly dbPath: string) {}

  async init(): Promise<void> {
    if (this.db) return
    if (this.dbPath !== ":memory:") {
      mkdirSync(dirname(this.dbPath), { recursive: true })
    }
    // The module of SQLite is loaded here and not at the top of the file: it warns on
    // stderr when it loads, and a command that never opens the store must stay quiet.
    const { DatabaseSync } = await import("node:sqlite")
    const db = new DatabaseSync(this.dbPath)
    db.exec(`
      CREATE TABLE IF NOT EXISTS records (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        system TEXT,
        system_version_id TEXT,
        setup_id TEXT,
        run_id TEXT,
        version_name TEXT,
        prompt_id TEXT,
        prompt_version TEXT,
        prompt_profile TEXT,
        prompt_ide TEXT,
        rev INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
    `)
    this.addMissingColumns(db)
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_records_kind ON records(kind);
      CREATE INDEX IF NOT EXISTS idx_records_system ON records(system);
      CREATE INDEX IF NOT EXISTS idx_records_version ON records(system_version_id);
      CREATE INDEX IF NOT EXISTS idx_records_setup ON records(setup_id);
      CREATE INDEX IF NOT EXISTS idx_records_run ON records(run_id);
      CREATE INDEX IF NOT EXISTS idx_records_version_name ON records(version_name);
      CREATE INDEX IF NOT EXISTS idx_records_prompt_id ON records(prompt_id);
    `)
    this.db = db
  }

  /**
   * Add the columns that a store of an older version does not have.
   *
   * The file of a workspace may come from an older version of reqcoon. The columns that
   * the filters of the benchmark records use are added when they are missing, so that the
   * file keeps the records it holds and gains the filter.
   */
  private addMissingColumns(db: DatabaseSync): void {
    const columns = db.prepare("PRAGMA table_info(records)").all() as { name?: unknown }[]
    const names = new Set(columns.map((column) => column.name))
    for (const [name, definition] of [
      ["setup_id", "TEXT"],
      ["run_id", "TEXT"],
      ["version_name", "TEXT"],
      ["prompt_id", "TEXT"],
      ["prompt_version", "TEXT"],
      ["prompt_profile", "TEXT"],
      ["prompt_ide", "TEXT"],
    ] as const) {
      if (names.has(name)) continue
      db.exec(`ALTER TABLE records ADD COLUMN ${name} ${definition}`)
      if (name === "version_name") {
        db.exec(
          "UPDATE records SET version_name = json_extract(payload, '$.name') WHERE version_name IS NULL AND kind = 'system-version' AND json_extract(payload, '$.name') IS NOT NULL",
        )
      }
    }
  }

  close(): void {
    this.db?.close()
    this.db = undefined
  }

  private requireDb(): DatabaseSync {
    if (!this.db) throw new Error("SqliteRecordsStore.init() must be called before use")
    return this.db
  }

  async health(): Promise<RecordsHealth> {
    try {
      await this.init()
      this.requireDb().prepare("SELECT 1").get()
      return { ok: true, backend: "sqlite", endpoint: this.dbPath }
    } catch (err) {
      return {
        ok: false,
        backend: "sqlite",
        endpoint: this.dbPath,
        detail: err instanceof Error ? err.message : String(err),
      }
    }
  }

  async get(id: string): Promise<RecordsStoredRecord | undefined> {
    await this.init()
    const row = this.requireDb()
      .prepare("SELECT rev, payload FROM records WHERE id = ?")
      .get(id) as { rev: number; payload: string } | undefined
    if (!row) return undefined
    return {
      value: JSON.parse(row.payload) as RecordsRecord,
      rev: String(row.rev),
    }
  }

  async put(value: RecordsRecord, expectedRev?: string): Promise<RecordsStoredRecord> {
    await this.init()
    const db = this.requireDb()
    const existing = db.prepare("SELECT rev FROM records WHERE id = ?").get(value.id) as { rev: number } | undefined
    const system = "system" in value && typeof value.system === "string" ? value.system : null
    const systemVersionId =
      "systemVersionId" in value && typeof value.systemVersionId === "string" ? value.systemVersionId : null
    // The setup of a run and the run of an event are the parents the filters use: only
    // the run carries a setup and only the event carries a run.
    const setupId = "setupId" in value && typeof value.setupId === "string" ? value.setupId : null
    const runId = "runId" in value && typeof value.runId === "string" ? value.runId : null
    const versionName = "name" in value && typeof value.name === "string" ? value.name : null
    const promptId = "promptId" in value && typeof value.promptId === "string" ? value.promptId : null
    const promptVersion = "version" in value && typeof value.version === "string" ? value.version : null
    const promptProfile = "profile" in value && typeof value.profile === "string" ? value.profile : null
    const promptIde = "ide" in value && typeof value.ide === "string" ? value.ide : null
    const payload = JSON.stringify(value)

    if (expectedRev === undefined) {
      if (existing) {
        throw new RecordsConflictError(`the record ${value.id} already exists`)
      }
      db.prepare(
        "INSERT INTO records (id, kind, system, system_version_id, setup_id, run_id, version_name, prompt_id, prompt_version, prompt_profile, prompt_ide, rev, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)",
      ).run(
        value.id,
        value.kind,
        system,
        systemVersionId,
        setupId,
        runId,
        versionName,
        promptId,
        promptVersion,
        promptProfile,
        promptIde,
        payload,
      )
      return { value, rev: "1" }
    }

    const expectedNum = Number.parseInt(expectedRev, 10)
    if (!existing || !Number.isInteger(expectedNum) || existing.rev !== expectedNum) {
      throw new RecordsConflictError(`the record ${value.id} was changed by another writer`)
    }
    const nextRev = existing.rev + 1
    db.prepare(
      "UPDATE records SET kind = ?, system = ?, system_version_id = ?, setup_id = ?, run_id = ?, version_name = ?, prompt_id = ?, prompt_version = ?, prompt_profile = ?, prompt_ide = ?, rev = ?, payload = ? WHERE id = ?",
    ).run(
      value.kind,
      system,
      systemVersionId,
      setupId,
      runId,
      versionName,
      promptId,
      promptVersion,
      promptProfile,
      promptIde,
      nextRev,
      payload,
      value.id,
    )
    return { value, rev: String(nextRev) }
  }

  async list(filter: RecordsListFilter): Promise<RecordsPage> {
    await this.init()
    const where: string[] = []
    const params: (string | number)[] = []

    if (filter.kind) {
      where.push("kind = ?")
      params.push(filter.kind)
    }
    if (filter.system) {
      where.push("system = ?")
      params.push(filter.system)
    }
    // The scope of a client that may read only its own projects: a record belongs to the
    // scope when it names a system of the scope or a system version of the scope. The
    // records that carry only a version — the release notes, the reports and the
    // benchmark records — belong to the project of that version, and the store of the
    // CouchDB and the store of the memory mean it the same way.
    const scope: string[] = []
    if (filter.systems && filter.systems.length > 0) {
      scope.push(`system IN (${filter.systems.map(() => "?").join(", ")})`)
      params.push(...filter.systems)
    }
    if (filter.systemVersionIds && filter.systemVersionIds.length > 0) {
      scope.push(`system_version_id IN (${filter.systemVersionIds.map(() => "?").join(", ")})`)
      params.push(...filter.systemVersionIds)
    }
    if (scope.length > 0) {
      where.push(`(${scope.join(" OR ")})`)
    }
    if (filter.systemVersionId) {
      where.push("system_version_id = ?")
      params.push(filter.systemVersionId)
    }
    if (filter.setupId) {
      where.push("setup_id = ?")
      params.push(filter.setupId)
    }
    if (filter.runId) {
      where.push("run_id = ?")
      params.push(filter.runId)
    }
    if (filter.name) {
      where.push("version_name = ?")
      params.push(filter.name)
    }
    if (filter.promptId) {
      where.push("prompt_id = ?")
      params.push(filter.promptId)
    }
    if (filter.version) {
      where.push("prompt_version = ?")
      params.push(filter.version)
    }
    if (filter.profile) {
      where.push("prompt_profile = ?")
      params.push(filter.profile)
    }
    if (filter.ide) {
      where.push("prompt_ide = ?")
      params.push(filter.ide)
    }
    if (filter.cursor) {
      where.push("id > ?")
      params.push(filter.cursor)
    }

    const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""
    const rows = this.requireDb()
      .prepare(`SELECT id, payload FROM records ${clause} ORDER BY id ASC LIMIT ?`)
      .all(...params, filter.limit + 1) as Array<{ id: string; payload: string }>

    const hasMore = rows.length > filter.limit
    const slice = hasMore ? rows.slice(0, filter.limit) : rows
    const records = slice.map((r) => JSON.parse(r.payload) as RecordsRecord)
    const last = slice[slice.length - 1]
    return {
      records,
      hasMore,
      ...(hasMore && last ? { nextCursor: last.id } : {}),
    }
  }
}
