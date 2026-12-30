import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"

/** The mode of a directory of the cache: only the user may enter it. */
const DIR_MODE = 0o700
/** The mode of a file of the cache: only the user may read it. */
const FILE_MODE = 0o600
/** Fallback age before unparseable `.tmp-*` siblings are removed (5 minutes). */
const ORPHAN_TEMP_FALLBACK_AGE_MS = 5 * 60 * 1000

/** Create a directory of the cache with a mode that keeps it private. */
export function ensureDir(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: DIR_MODE })
  chmodSync(dir, DIR_MODE)
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code !== "ESRCH"
  }
}

/**
 * Remove orphaned `<file>.tmp-<pid>-...` staging files left behind when an earlier writer was
 * killed mid-write (for example by a caller timeout). Live PIDs are always spared.
 */
export function sweepOrphanTempFiles(
  file: string,
  options: { readonly nowMs?: number; readonly isAlive?: (pid: number) => boolean } = {},
): number {
  const dir = dirname(file)
  const prefix = `${basename(file)}.tmp-`
  const nowMs = options.nowMs ?? Date.now()
  const aliveCheck = options.isAlive ?? isProcessAlive
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return 0
  }
  let removed = 0
  for (const name of entries) {
    if (!name.startsWith(prefix)) continue
    const suffix = name.slice(prefix.length)
    const pidMatch = /^(\d+)(?:-|$)/.exec(suffix)
    const target = join(dir, name)
    if (pidMatch) {
      const pid = Number.parseInt(pidMatch[1]!, 10)
      if (aliveCheck(pid)) continue
    } else {
      try {
        if (nowMs - statSync(target).mtimeMs < ORPHAN_TEMP_FALLBACK_AGE_MS) continue
      } catch {
        continue
      }
    }
    try {
      rmSync(target, { force: true })
      removed += 1
    } catch {
      // Best-effort orphan sweep must never break the main write.
    }
  }
  return removed
}

/**
 * Write a JSON file atomically: a reader sees either the old content or the new one.
 *
 * The outbox is the durable half of the cache — a write that is cut in half loses the
 * record of the work — so the content lands in a temporary file that is renamed over the
 * target. Failed writes unlink their temp file, and dead-PID orphan siblings are swept.
 */
export function writeJsonAtomic(file: string, value: unknown): void {
  ensureDir(dirname(file))
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  try {
    writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: FILE_MODE })
    renameSync(tmp, file)
    chmodSync(file, FILE_MODE)
  } catch (err) {
    rmSync(tmp, { force: true })
    throw err
  }
  sweepOrphanTempFiles(file)
}

/**
 * Read a JSON file of the cache.
 *
 * A file that cannot be parsed is a file that cannot be trusted: the caller decides what
 * an unreadable cache means, so the parse error does not travel from here.
 */
export function readJson<T>(file: string): T | undefined {
  if (!existsSync(file)) return undefined
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T
  } catch {
    return undefined
  }
}

/** Remove a file of the cache; a file that is not there is not an error. */
export function removeFile(file: string): void {
  rmSync(file, { force: true })
}
