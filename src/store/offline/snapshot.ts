import { join } from "node:path"
import { readJson, removeFile, writeJsonAtomic } from "./files.js"
import type { RecordCollection } from "./outbox.js"

/** A cached document together with the remote server revision that guards mutable updates. */
export interface SnapshotDoc<T = unknown> {
  readonly value: T
  readonly rev?: string
}

interface SnapshotFile {
  readonly pulledAt: string
  readonly docs: Record<string, SnapshotDoc<unknown>>
}

/**
 * The disposable snapshot of the remote server's Reqcoon records.
 *
 * Mirrors rattorney's `SnapshotCache`: the remote server is the single authority, so a pull
 * replaces the snapshot as a whole and deletions follow from the diff of ids.
 */
export class SnapshotCache {
  constructor(private readonly dir: string) {}

  private file(collection: RecordCollection): string {
    return join(this.dir, `${collection}.json`)
  }

  readDocs<T>(collection: RecordCollection): Map<string, SnapshotDoc<T>> {
    const raw = readJson<SnapshotFile>(this.file(collection))
    const docs = new Map<string, SnapshotDoc<T>>()
    for (const [id, doc] of Object.entries(raw?.docs ?? {})) {
      docs.set(id, doc as SnapshotDoc<T>)
    }
    return docs
  }

  replaceDocs<T>(collection: RecordCollection, docs: Map<string, SnapshotDoc<T>>, pulledAt: string): void {
    const map: Record<string, SnapshotDoc<unknown>> = {}
    for (const [id, doc] of docs) map[id] = doc as SnapshotDoc<unknown>
    writeJsonAtomic(this.file(collection), { pulledAt, docs: map })
  }

  putDoc<T>(collection: RecordCollection, id: string, value: T, rev?: string): void {
    const raw = readJson<SnapshotFile>(this.file(collection))
    const docs = new Map<string, SnapshotDoc<T>>()
    for (const [key, doc] of Object.entries(raw?.docs ?? {})) {
      docs.set(key, doc as SnapshotDoc<T>)
    }
    docs.set(id, { value, ...(rev ? { rev } : {}) })
    this.replaceDocs(collection, docs, raw?.pulledAt ?? new Date().toISOString())
  }

  pulledAt(collection: RecordCollection): string | undefined {
    return readJson<SnapshotFile>(this.file(collection))?.pulledAt
  }

  ageSeconds(collection: RecordCollection, now: Date = new Date()): number | undefined {
    const pulled = this.pulledAt(collection)
    if (!pulled) return undefined
    const at = Date.parse(pulled)
    if (Number.isNaN(at)) return undefined
    return Math.max(0, Math.round((now.getTime() - at) / 1000))
  }

  clearDocs(collection: RecordCollection): void {
    removeFile(this.file(collection))
  }
}
