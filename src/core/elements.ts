/**
 * Declarative element discovery for `alignment-cockpit` (`[[coverage.elements]]`).
 *
 * A project that is built from configuration files — a stack of skills, a list of tools,
 * a set of scheduled jobs, a directory of channels — has parts that a use case may claim
 * (`skill:kanban`, `tool:web_search`, `cron:whatsapp-watch`). This module finds those
 * parts and hashes each of them on its own, so a change to one entry does not look like
 * a change to the whole file.
 *
 * The module is deliberately small and pure: `node:fs`, `node:path`, `node:crypto`, no
 * dependencies, no language parsers. Code files keep whole-file hashing; only the
 * structured files are sliced.
 */

import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import type { ElementExtractorSpec } from "./element-types.js"

/** One discovered element of a project — the named part of a structured file. */
export interface DiscoveredElement {
  /** Canonical element id: `${kind}:${name}` — the syntax a use case writes in `Realised by:`. */
  readonly id: string
  readonly kind: string
  readonly name: string
  /** Relative source file path inside the project root. */
  readonly sourceFile: string
  /** SHA-256 of the element slice (the JSON entry or the matched file). */
  readonly sha256: string
}

/** Directories that never hold a project element and are expensive to walk. */
const SKIP_DIRS = new Set([".git", "node_modules"])

/** The SHA-256 of a chunk of bytes, as lowercase hex. */
export function sha256Hex(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex")
}

/**
 * The JSON of a value with its object keys sorted.
 *
 * The hash of an element must only change when the element changes: a file that is
 * rewritten with its keys in another order holds the same element, so it must not look
 * changed. Sorting the keys makes the hash independent of the order on disk.
 */
export function canonicalJson(value: unknown): string {
  const sorted = sortJsonKeys(value)
  const text = JSON.stringify(sorted)
  return text === undefined ? "null" : text
}

function sortJsonKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJsonKeys)
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(source).sort()) out[key] = sortJsonKeys(source[key])
    return out
  }
  return value
}

/**
 * Translate a glob pattern into a regular expression over a relative POSIX path.
 *
 * `**` spans any number of path segments (including none), `*` stays inside a segment.
 * The pattern is anchored: it must describe the whole path.
 */
export function globToRegExp(pattern: string): RegExp {
  const segments = pattern.split("/")
  let source = "^"
  for (const [index, segment] of segments.entries()) {
    const isLast = index === segments.length - 1
    if (segment === "**") {
      // A `**` that is not the last segment swallows whole segments, each with its slash.
      source += isLast ? ".*" : "(?:[^/]+/)*"
      continue
    }
    source += escapeGlobSegment(segment)
    if (!isLast) source += "/"
  }
  return new RegExp(`${source}$`)
}

function escapeGlobSegment(segment: string): string {
  return segment
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
}

/** The name an element carries, derived from the path of the file that holds it. */
export function deriveElementName(
  relativePath: string,
  nameFrom: ElementExtractorSpec["nameFrom"],
): string {
  const mode = nameFrom ?? "file_stem"
  if (mode === "parent_dir") return basename(dirname(relativePath))
  if (mode === "basename") return basename(relativePath)
  const file = basename(relativePath)
  const dot = file.lastIndexOf(".")
  return dot > 0 ? file.slice(0, dot) : file
}

/** Every file of the project, as a relative POSIX path. */
function collectRelativeFiles(rootDir: string): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const child = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        walk(child)
      } else if (entry.isFile()) {
        out.push(relative(rootDir, child).replace(/\\/g, "/"))
      }
    }
  }
  walk(rootDir)
  return out
}

function hashFile(absPath: string): string | undefined {
  try {
    return sha256Hex(readFileSync(absPath))
  } catch {
    return undefined
  }
}

function readJsonFile(absPath: string): unknown {
  try {
    return JSON.parse(readFileSync(absPath, "utf8"))
  } catch {
    return undefined
  }
}

/** The three shapes a `json_path` may take. */
export type JsonPathForm = "array-strings" | "array-objects" | "object-keys"

/** A parsed `json_path`: where the elements live and how they are named. */
export interface JsonPathPlan {
  readonly form: JsonPathForm
  /** The path to the container that holds the elements. */
  readonly container: readonly string[]
  /** The path to the name inside an array item (only for `array-objects`). */
  readonly property?: readonly string[]
}

/**
 * Read a `json_path` declaration.
 *
 * - `"tools[]"`       — an array of strings; the string is the name.
 * - `"jobs[].name"`   — an array of objects; the property is the name.
 * - `"platforms.*"`   — an object; its keys are the names.
 *
 * A dotted prefix names the container (`"a.b[]"`, `"a.b.*"`); a dotted suffix names the
 * property inside an array item (`"jobs[].a.b"`).
 */
export function planJsonPath(jsonPath: string): JsonPathPlan | undefined {
  const segments = jsonPath.split(".").filter((s) => s.length > 0)
  if (segments.length === 0) return undefined

  const arrayIndex = segments.findIndex((s) => s.endsWith("[]"))
  if (arrayIndex >= 0) {
    const key = segments[arrayIndex]!.slice(0, -2)
    if (!key) return undefined
    const property = segments.slice(arrayIndex + 1)
    return {
      form: property.length > 0 ? "array-objects" : "array-strings",
      container: [...segments.slice(0, arrayIndex), key],
      ...(property.length > 0 ? { property } : {}),
    }
  }

  if (segments[segments.length - 1] === "*") {
    const container = segments.slice(0, -1)
    if (container.length === 0) return undefined
    return { form: "object-keys", container }
  }

  return undefined
}

function resolvePathIn(value: unknown, path: readonly string[]): unknown {
  let current: unknown = value
  for (const segment of path) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

/** The elements of one `json_path` declaration, without their ids. */
interface ExtractedEntry {
  readonly name: string
  readonly sha256: string
}

function extractJsonEntries(root: unknown, plan: JsonPathPlan): ExtractedEntry[] {
  const container = resolvePathIn(root, plan.container)

  if (plan.form === "array-strings") {
    if (!Array.isArray(container)) return []
    const entries: ExtractedEntry[] = []
    for (const item of container) {
      if (typeof item !== "string" || item.trim().length === 0) continue
      entries.push({ name: item, sha256: sha256Hex(canonicalJson(item)) })
    }
    return entries
  }

  if (plan.form === "array-objects") {
    if (!Array.isArray(container)) return []
    const property = plan.property ?? []
    const entries: ExtractedEntry[] = []
    for (const item of container) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue
      const record = item as Record<string, unknown>
      const named = resolvePathIn(record, property)
      const fallback = property.length > 0 ? record.id : undefined
      const raw = named ?? fallback ?? "unnamed"
      entries.push({ name: String(raw), sha256: sha256Hex(canonicalJson(item)) })
    }
    return entries
  }

  if (!container || typeof container !== "object" || Array.isArray(container)) return []
  const record = container as Record<string, unknown>
  const entries: ExtractedEntry[] = []
  for (const key of Object.keys(record).sort()) {
    entries.push({ name: key, sha256: sha256Hex(canonicalJson(record[key])) })
  }
  return entries
}

/**
 * Find the declared elements of a project.
 *
 * The result is sorted by id and holds every id once: the first declaration that names
 * an element owns it, so the report does not depend on the order of the file system.
 */
export function discoverProjectElements(
  rootDir: string,
  specs: readonly ElementExtractorSpec[],
): DiscoveredElement[] {
  const root = resolve(rootDir)
  const found = new Map<string, DiscoveredElement>()
  let files: string[] | undefined

  const add = (element: DiscoveredElement) => {
    if (!found.has(element.id)) found.set(element.id, element)
  }

  for (const spec of specs) {
    if (!spec.kind) continue

    if (spec.glob) {
      files ??= collectRelativeFiles(root)
      const matcher = globToRegExp(spec.glob)
      for (const rel of files) {
        if (!matcher.test(rel)) continue
        const name = deriveElementName(rel, spec.nameFrom)
        if (!name) continue
        const sha256 = hashFile(join(root, rel))
        if (!sha256) continue
        add({ id: `${spec.kind}:${name}`, kind: spec.kind, name, sourceFile: rel, sha256 })
      }
      continue
    }

    if (!spec.file) continue
    const sourceFile = spec.file.replace(/\\/g, "/")
    const absPath = join(root, sourceFile)
    if (!existsSync(absPath)) continue

    if (spec.jsonPath) {
      const plan = planJsonPath(spec.jsonPath)
      if (!plan) continue
      const parsed = readJsonFile(absPath)
      if (parsed === undefined) continue
      for (const entry of extractJsonEntries(parsed, plan)) {
        add({
          id: `${spec.kind}:${entry.name}`,
          kind: spec.kind,
          name: entry.name,
          sourceFile,
          sha256: entry.sha256,
        })
      }
      continue
    }

    const name = spec.name ?? basename(sourceFile)
    const sha256 = hashFile(absPath)
    if (!sha256) continue
    add({ id: `${spec.kind}:${name}`, kind: spec.kind, name, sourceFile, sha256 })
  }

  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id))
}
