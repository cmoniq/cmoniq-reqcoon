import { existsSync, readdirSync, statSync } from "node:fs"
import { join, relative, resolve } from "node:path"

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".cjs", ".mjs", ".py", ".sh", ".java", ".lua"])

/**
 * The tracked code files of a project, expanded from the roots of its manifest.
 *
 * The report needs the whole tree to tell a linked file from an orphan one, and the
 * tree of a project is too big to fit into the report itself.
 */
export function expandTrackedFiles(rootDir: string, tracked: readonly string[], ignore: readonly string[]): string[] {
  const ignoreSet = new Set(ignore.map((p) => p.replace(/\\/g, "/").replace(/^\.\//, "")))
  const found = new Set<string>()

  const isIgnored = (rel: string): boolean => {
    if (ignoreSet.has(rel)) return true
    for (const pat of ignoreSet) {
      if (pat.endsWith("/") && rel.startsWith(pat)) return true
    }
    return false
  }

  const walk = (abs: string) => {
    let entries
    try {
      entries = readdirSync(abs, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.name === "node_modules" || e.name === "dist" || e.name === ".git" || e.name.startsWith("__")) continue
      const child = join(abs, e.name)
      if (e.isDirectory()) {
        walk(child)
      } else if (e.isFile()) {
        const dot = e.name.lastIndexOf(".")
        const ext = dot >= 0 ? e.name.slice(dot) : ""
        if (!CODE_EXTENSIONS.has(ext)) continue
        const rel = relative(rootDir, child).replace(/\\/g, "/")
        if (!isIgnored(rel)) found.add(rel)
      }
    }
  }

  for (const spec of tracked) {
    const cleaned = spec.replace(/\/\*\*$/, "").replace(/\/\*$/, "")
    const abs = resolve(rootDir, cleaned)
    if (!existsSync(abs)) continue
    try {
      const st = statSync(abs)
      if (st.isDirectory()) walk(abs)
      else if (st.isFile()) {
        const rel = relative(rootDir, abs).replace(/\\/g, "/")
        if (!isIgnored(rel)) found.add(rel)
      }
    } catch {
      // Ignore unreadable path.
    }
  }

  return [...found].sort()
}
