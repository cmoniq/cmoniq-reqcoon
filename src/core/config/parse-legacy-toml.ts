/**
 * The reader of the TOML configs of the past.
 *
 * The tool reads JSON only. This reader exists for one thing: the migration of a
 * workspace that was made before the JSON configs, which reads the TOML files once and
 * writes the JSON that replaces them. Nothing else in the tool reads TOML.
 *
 * The reader is a small one: it knows the sections, the arrays of tables and the values
 * that a registration needs, and it needs no dependency.
 */

/**
 * Parse a TOML document into the object a JSON config holds.
 *
 * It understands the top-level and section key/value pairs (strings, booleans, numbers,
 * string arrays — single or multi-line), the `[[array of tables]]` blocks and the dotted
 * table headers (`[tests.cases]`), whose parts become nested objects.
 */
export function parseLegacyToml(raw: string): Record<string, unknown> {
  const root: Record<string, unknown> = {}
  let target: Record<string, unknown> = root

  const lines = raw.split(/\r?\n/)
  let i = 0
  while (i < lines.length) {
    const line = stripComment(lines[i]!).trim()
    i++
    if (!line) continue

    const arrTable = line.match(/^\[\[([a-zA-Z0-9_.-]+)\]\]$/)
    if (arrTable) {
      const parts = arrTable[1]!.split(".")
      const parent = ensureTable(root, parts.slice(0, -1))
      const key = parts[parts.length - 1]!
      if (!Array.isArray(parent[key])) parent[key] = []
      const item: Record<string, unknown> = {}
      ;(parent[key] as unknown[]).push(item)
      target = item
      continue
    }

    const table = line.match(/^\[([a-zA-Z0-9_.-]+)\]$/)
    if (table) {
      target = ensureTable(root, table[1]!.split("."))
      continue
    }

    const eq = line.indexOf("=")
    if (eq < 0) continue
    const key = line.slice(0, eq).trim()
    let valRaw = line.slice(eq + 1).trim()

    // Support multi-line arrays `[ ... ]`
    if (valRaw.startsWith("[") && !hasClosingBracket(valRaw)) {
      while (i < lines.length && !hasClosingBracket(valRaw)) {
        valRaw += " " + stripComment(lines[i]!).trim()
        i++
      }
    }

    target[key] = parseTomlValue(valRaw)
  }

  return root
}

/**
 * Walk (and create) the nested tables a dotted header names.
 * An existing table is kept, so a header may repeat without erasing what it holds.
 */
function ensureTable(root: Record<string, unknown>, parts: readonly string[]): Record<string, unknown> {
  let target = root
  for (const part of parts) {
    const existing = target[part]
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) {
      target[part] = {}
    }
    target = target[part] as Record<string, unknown>
  }
  return target
}

function stripComment(line: string): string {
  let inSingle = false
  let inDouble = false
  let escaped = false
  for (let idx = 0; idx < line.length; idx++) {
    const ch = line[idx]!
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\" && inDouble) {
      escaped = true
      continue
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (ch === "#" && !inSingle && !inDouble) return line.slice(0, idx)
  }
  return line
}

function hasClosingBracket(text: string): boolean {
  let inSingle = false
  let inDouble = false
  let escaped = false
  let depth = 0
  for (let idx = 0; idx < text.length; idx++) {
    const ch = text[idx]!
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\" && inDouble) {
      escaped = true
      continue
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    if (!inSingle && !inDouble) {
      if (ch === "[") depth++
      else if (ch === "]") {
        depth--
        if (depth === 0) return true
      }
    }
  }
  return false
}

function parseTomlValue(raw: string): unknown {
  const s = raw.trim()
  if (s === "true") return true
  if (s === "false") return false
  if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s)
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try {
        return JSON.parse(s)
      } catch {
        return s.slice(1, -1)
      }
    }
    return s.slice(1, -1)
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim()
    if (!inner) return []
    const items: unknown[] = []
    let buf = ""
    let inSingle = false
    let inDouble = false
    let escaped = false
    for (let idx = 0; idx < inner.length; idx++) {
      const ch = inner[idx]!
      if (escaped) {
        buf += ch
        escaped = false
        continue
      }
      if (ch === "\\" && inDouble) {
        buf += ch
        escaped = true
        continue
      }
      if (ch === "'" && !inDouble) inSingle = !inSingle
      else if (ch === '"' && !inSingle) inDouble = !inDouble
      if (ch === "," && !inSingle && !inDouble) {
        if (buf.trim()) items.push(parseTomlValue(buf))
        buf = ""
      } else {
        buf += ch
      }
    }
    if (buf.trim()) items.push(parseTomlValue(buf))
    return items
  }
  return s
}
