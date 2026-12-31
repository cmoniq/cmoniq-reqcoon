import { createHash } from "node:crypto"
import { existsSync, readFileSync, statSync } from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"
import type { FileHashEntry, ParsedSrq } from "./types.js"

export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16)
}

/**
 * The combined hash of the given files.
 *
 * The formula is the one the cockpit has always used: the sorted "path:hash" lines. The
 * audit reports of the service carry the hash of every file they name, so the hashes of
 * a report and the hashes of the checkout can be compared with each other.
 */
export function combineFileHashes(entries: readonly FileHashEntry[]): string {
  const parts = entries
    .map((entry) => ({
      path: entry.path,
      digest: entry.exists ? entry.sha256 ?? "UNREADABLE" : "MISSING",
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((entry) => `${entry.path}:${entry.digest}`)
  return sha256Text(parts.join("\n"))
}

/**
 * The hash of the content of a file.
 *
 * The records of a system version carry the hash of the content of a commit, so the
 * hash must be the one of the file as it is in the commit — and not the one of the file
 * in the working folder, which may hold other changes.
 */
export function sha256Content(content: Buffer | string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 16)
}

export function hashRelativeFiles(
  rootDir: string,
  paths: readonly string[],
  cache?: Map<string, FileHashEntry>,
): {
  entries: FileHashEntry[]
  combinedHash: string
} {
  const entries: FileHashEntry[] = []
  const normalized = [...new Set(paths)].sort()
  const hashParts: string[] = []

  for (const rel of normalized) {
    const cached = cache?.get(rel)
    if (cached) {
      entries.push(cached)
      hashParts.push(`${rel}:${cached.exists ? cached.sha256 ?? "UNREADABLE" : "MISSING"}`)
      continue
    }
    const abs = isAbsolute(rel) ? rel : resolve(rootDir, rel)
    if (!existsSync(abs)) {
      const entry: FileHashEntry = { path: rel, exists: false }
      cache?.set(rel, entry)
      entries.push(entry)
      hashParts.push(`${rel}:MISSING`)
      continue
    }
    try {
      const st = statSync(abs)
      if (st.isDirectory()) {
        const entry: FileHashEntry = { path: rel, exists: true, sha256: "DIR" }
        cache?.set(rel, entry)
        entries.push(entry)
        hashParts.push(`${rel}:DIR`)
      } else {
        const content = readFileSync(abs)
        const digest = sha256Content(content)
        const entry: FileHashEntry = { path: rel, exists: true, sha256: digest }
        cache?.set(rel, entry)
        entries.push(entry)
        hashParts.push(`${rel}:${digest}`)
      }
    } catch {
      const entry: FileHashEntry = { path: rel, exists: false }
      cache?.set(rel, entry)
      entries.push(entry)
      hashParts.push(`${rel}:UNREADABLE`)
    }
  }

  return {
    entries,
    combinedHash: sha256Text(hashParts.join("\n")),
  }
}

/**
 * Hash declared normative reference files relative to a project root.
 *
 * A reference path that is absolute or escapes the project root via `..` is rejected as
 * non-existent and recorded in `escaped` so callers emit a `broken-link` finding without
 * reading outside the project root.
 */
export function hashReferenceFiles(rootDir: string, paths: readonly string[]): {
  entries: FileHashEntry[]
  combinedHash: string
  escaped: readonly string[]
} {
  const entries: FileHashEntry[] = []
  const escaped: string[] = []
  const normalized = [...new Set(paths)].sort()
  const hashParts: string[] = []
  const resolvedRoot = resolve(rootDir)

  for (const rel of normalized) {
    if (isAbsolute(rel)) {
      escaped.push(rel)
      entries.push({ path: rel, exists: false })
      hashParts.push(`${rel}:ESCAPED`)
      continue
    }
    const abs = resolve(resolvedRoot, rel)
    const relToRoot = relative(resolvedRoot, abs)
    if (relToRoot === "" || relToRoot === ".." || relToRoot.startsWith("../") || relToRoot.startsWith("..\\") || isAbsolute(relToRoot)) {
      escaped.push(rel)
      entries.push({ path: rel, exists: false })
      hashParts.push(`${rel}:ESCAPED`)
      continue
    }
    if (!existsSync(abs)) {
      entries.push({ path: rel, exists: false })
      hashParts.push(`${rel}:MISSING`)
      continue
    }
    try {
      const st = statSync(abs)
      if (!st.isFile()) {
        entries.push({ path: rel, exists: false })
        hashParts.push(`${rel}:UNREADABLE`)
        continue
      }
      const content = readFileSync(abs)
      const digest = sha256Content(content)
      entries.push({ path: rel, exists: true, sha256: digest })
      hashParts.push(`${rel}:${digest}`)
    } catch {
      entries.push({ path: rel, exists: false })
      hashParts.push(`${rel}:UNREADABLE`)
    }
  }

  return {
    entries,
    combinedHash: sha256Text(hashParts.join("\n")),
    escaped,
  }
}

/**
 * The stable content hash of a page of the requirement tree — a vision statement or a
 * product requirement.
 *
 * The hash is the hash of the text of the page, with the line endings normalised: it
 * belongs to the intent of the page and not to the platform that wrote it. A page that is
 * moved keeps its hash and a page whose text changed gets a new one, so an assessment
 * stays bound to the text it judged.
 *
 * The hash of the bytes on disk is a different fact: `hashArtefactText` names it, and the
 * review of a human is bound to that one.
 */
export function hashNodeContent(text: string): string {
  return sha256Content(text.replace(/\r\n/g, "\n"))
}

export function hashSrqDefinition(srq: ParsedSrq): string {
  const parts = [srq.id, srq.requirement, srq.verification, srq.serves.join(","), srq.docState]
  if (srq.terms) parts.push(srq.terms)
  return sha256Text(parts.join("\n"))
}

/**
 * The hash of the normalized `## Terms` section of a system-requirements file.
 *
 * Always produces a 16-char sha256 hex digest (hashing `""` when no `## Terms` section is
 * present), so new snapshots distinguish "no Terms section" from legacy snapshots that
 * carry no `termsHash` field (SRQ-REQ-006).
 */
export function hashSrqTerms(terms: string | undefined): string {
  return sha256Text(terms ?? "")
}

/**
 * The hash of the text of a requirement that lives in a file of its own.
 *
 * A product requirement, an epic and a use case are files: the hash of the file is the
 * hash of the text a human looked at when it reviewed it.
 */
export function hashArtefactText(rootDir: string, file: string): string {
  const abs = isAbsolute(file) ? file : resolve(rootDir, file)
  if (!existsSync(abs)) return ""
  try {
    return sha256Content(readFileSync(abs))
  } catch {
    return ""
  }
}

