import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { hashNodeContent } from "./hash.js"
import { hashRequirementText, wordingOfPage } from "./requirement-text.js"
import { extractInlineReferences } from "./reference-files.js"
import { extractTermsSection } from "./srq-terms.js"
import type { ParsedArtefact, ParsedSrq, ParsedVision, RequirementDocState } from "./types.js"

export { extractInlineReferences }

/**
 * Markdown artefact parser of the requirement set - the format the `PRQ`, `EPI`, `UC`
 * pages and the `SRQ` tables use.
 *
 * Reads:
 * - PRQ / EPI / UC Markdown pages (`# ID — Title`, frontmatter `draft_state`/`verified`,
 *   `**Required by:**`, `**Epic:**`, `**Purpose:**`, `**Realised by:**`, `**Needs before it can be realised:**`)
 * - SRQ Markdown tables (`| SRQ-XXX-001 | Requirement | Verification | Serves | State |`)
 * - VIS vision statements (`# VIS-XXX-NNN — Title`, frontmatter `draft_state`/`verified`)
 */

export const VALID_DOC_STATES = new Set<RequirementDocState>([
  "verified",
  "implemented",
  "partial",
  "open",
  "violated",
  "planned",
  "proposed",
  "blocked",
  "declined",
  "ai-generated",
])

/**
 * The documented states of a requirement that is not completely built.
 *
 * A partly built requirement is one of them: without the agentic state of reqoncile there
 * is nothing that says the rest of it exists, so it cannot count as completely built.
 */
export const UNBUILT_DOC_STATES: ReadonlySet<string> = new Set<RequirementDocState>(["open", "partial", "planned", "proposed", "blocked"])

const FRONT_MATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/
const HEADING_RE = /^#\s+(\S+)\s+[—-]\s+(.*)$/m
const SRQ_ROW_RE = /^\|\s*(SRQ-[A-Z0-9]+-\d+)\s*\|(.*)$/

/**
 * The id of a requirement: its kind, the prefix of its project and its number.
 *
 * The prefix is not optional. Every project names its requirements with its own prefix
 * (`PRQ-BRD-001`, `UC-NRO-002`), so an id says which project owns it. A kind and a number
 * alone belonged to the years before the migration and name nothing: such a form is
 * not read, and a page that carries it is not a requirement page.
 */
const ID_RE = /^(?:PRQ|EPI|UC|SRQ)-[A-Z0-9]+-\d+$/

/**
 * The id of a vision statement: its kind, the prefix of its project and its number.
 *
 * A vision statement belongs to a project and says what the project is for, so it
 * carries the prefix of its project like every other requirement of the set.
 */
const VIS_ID_RE = /^VIS-[A-Z0-9]+-\d+$/

/** The ids of the product requirements a page names. */
const PRQ_REF_RE = /PRQ-[A-Z0-9]+-\d+/g

/** The ids of the epics a page names. */
const EPI_REF_RE = /EPI-[A-Z0-9]+-\d+/g

/** The ids of the use cases a page or a row names. */
const UC_REF_RE = /UC-[A-Z0-9]+-\d+/g

/** The ids of the vision statements a page names. */
const VIS_REF_RE = /VIS-[A-Z0-9]+-\d+/g

/**
 * The cells of a Markdown table row.
 *
 * A pipe inside a cell is written as an escaped pipe (`\|`); it is a character of the cell
 * and not the separator between two cells. A pipe that follows an even number of backslashes
 * separates two cells: the backslashes come in pairs, so the last one does not escape it.
 * The pipe that closes the row leaves an empty cell at the end.
 */
export function splitRowCells(row: string): string[] {
  const cells: string[] = []
  let cell = ""
  let index = 0
  while (index < row.length) {
    const character = row[index]!
    if (character === "\\" && index + 1 < row.length) {
      const following = row[index + 1]!
      if (following === "|") {
        cell += "|"
        index += 2
        continue
      }
      if (following === "\\") {
        cell += "\\"
        index += 2
        continue
      }
    }
    if (character === "|") {
      cells.push(cell)
      cell = ""
      index += 1
      continue
    }
    cell += character
    index += 1
  }
  cells.push(cell)
  return cells
}

export function readFrontMatter(text: string): Record<string, string> {
  const m = FRONT_MATTER_RE.exec(text)
  if (!m) return {}
  const out: Record<string, string> = {}
  for (const line of m[1]!.split(/\r?\n/)) {
    if (!line.includes(":") || /^\s/.test(line) || line.startsWith("#")) continue
    const idx = line.indexOf(":")
    const key = line.slice(0, idx).trim()
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")
    out[key] = val
  }
  return out
}

function uniqueMatches(text: string, re: RegExp): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(re)) {
    const val = m[1] ?? m[0]
    if (!seen.has(val)) {
      seen.add(val)
      out.push(val)
    }
  }
  return out
}

/**
 * Whether a file of a folder of artefacts holds a page of the requirement set.
 *
 * The pages of a folder are its Markdown files, except the two files that speak for the
 * folder itself: `index.md` and `readme.md`.
 */
export function isArtefactPageFile(name: string): boolean {
  if (!name.endsWith(".md")) return false
  const stem = name.slice(0, -3).toLowerCase()
  return stem !== "index" && stem !== "readme"
}

/**
 * The page of an artefact, out of its text.
 *
 * The text is the source and not the folder: a page of an exact commit is read without
 * checking it out. `undefined` means that the text carries no page of this kind.
 */
export function parseArtefactPage(text: string, kind: "PRQ" | "EPI" | "UC"): Omit<ParsedArtefact, "file"> | undefined {
  const front = readFrontMatter(text)
  const heading = HEADING_RE.exec(text)
  if (!heading) return undefined
  const id = heading[1]!
  const title = heading[2]!.trim()

  // Keep the pages of this kind only, and only those whose id carries the prefix of
  // its project: an id without a prefix names nothing (see `ID_RE`).
  if (!id.startsWith(`${kind}-`) || !ID_RE.test(id)) return undefined

  let serves: string[] = []
  if (kind === "UC" || kind === "EPI") {
    const m = /\*\*Required by:\*\*(.*)/.exec(text)
    if (m) serves = uniqueMatches(m[1]!, PRQ_REF_RE)
  }

  let epics: string[] = []
  if (kind === "UC") {
    const m = /\*\*Epic:\*\*(.*)/.exec(text)
    if (m) epics = uniqueMatches(m[1]!, EPI_REF_RE)
  }

  // The upward link of a product requirement: the vision statement it belongs to.
  // A product requirement may name none — it is then a product requirement without
  // a vision, which is valid.
  let visions: string[] = []
  if (kind === "PRQ") {
    const m = /\*\*Vision:\*\*(.*)/.exec(text)
    if (m) visions = uniqueMatches(m[1]!, VIS_REF_RE)
  }

  let purpose = ""
  if (kind === "EPI") {
    const m = /\*\*Purpose:\*\*(.*)/.exec(text)
    if (m) purpose = m[1]!.trim().replace(/^\*+|\*+$/g, "").trim()
  }

  const realised: string[] = []
  const rm = /\*\*Realised by:\*\*(.*)/.exec(text)
  if (rm) {
    realised.push(...uniqueMatches(rm[1]!, /`([^`]+)`/g))
    const tail = text.slice(rm.index + rm[0].length).split(/\r?\n/).slice(1)
    for (const line of tail) {
      if (!line.trim()) continue
      if (!line.startsWith("  ") && !line.startsWith("\t") && !line.startsWith("-") && !line.startsWith(">")) break
      for (const tok of uniqueMatches(line, /`([^`]+)`/g)) {
        if (!realised.includes(tok)) realised.push(tok)
      }
    }
  }

  let needs = ""
  const nm = /\*\*Needs before it can be realised:\*\*\s*(.*)/.exec(text)
  if (nm) needs = nm[1]!.trim()

  return {
    id,
    kind,
    title,
    serves,
    epics,
    visions,
    purpose,
    realised,
    needs,
    draftState: front.draft_state ?? "",
    ...(front.ai_reason ? { aiReason: front.ai_reason } : {}),
    verifiedDate: front.verified ?? "",
    references: extractInlineReferences(text),
    contentHash: hashNodeContent(text),
    textHash: hashRequirementText(id, wordingOfPage(text)),
  }
}

export function readArtefactDir(
  dirs: string | readonly string[],
  kind: "PRQ" | "EPI" | "UC",
  baseDir: string,
): { items: Map<string, ParsedArtefact>; duplicates: Array<{ id: string; file: string }> } {
  const items = new Map<string, ParsedArtefact>()
  const duplicates: Array<{ id: string; file: string }> = []
  const dirList = typeof dirs === "string" ? [dirs] : dirs

  for (const dir of dirList) {
    if (!existsSync(dir)) continue

    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()

    for (const name of files) {
      if (!isArtefactPageFile(name)) continue
      const full = join(dir, name)
      const text = readFileSync(full, "utf8")
      const page = parseArtefactPage(text, kind)
      if (!page) continue

      const relFile = relative(baseDir, full).replace(/\\/g, "/")
      if (items.has(page.id)) {
        duplicates.push({ id: page.id, file: relFile })
      }
      items.set(page.id, { ...page, file: relFile })
    }
  }

  return { items, duplicates }
}

/**
 * The page of a vision statement, out of its text.
 *
 * The text is the source and not the folder: a page of an exact commit is read without
 * checking it out. `undefined` means that the text carries no vision statement.
 */
export function parseVisionPage(text: string): Omit<ParsedVision, "file"> | undefined {
  const front = readFrontMatter(text)
  const heading = HEADING_RE.exec(text)
  if (!heading) return undefined
  const id = heading[1]!
  if (!VIS_ID_RE.test(id)) return undefined
  return {
    id,
    title: heading[2]!.trim(),
    draftState: front.draft_state ?? "",
    verifiedDate: front.verified ?? "",
    references: extractInlineReferences(text),
    contentHash: hashNodeContent(text),
  }
}

/**
 * The vision statements of a project.
 *
 * A vision statement is a page of its own: `# VIS-<PREFIX>-NNN — Title` with the
 * frontmatter of the requirement set (`draft_state`, `verified`). It lives in the folder
 * the manifest names — `.specify/vision/` by default.
 */
export function readVisionDir(
  dirs: string | readonly string[],
  baseDir: string,
): { items: Map<string, ParsedVision>; duplicates: Array<{ id: string; file: string }> } {
  const items = new Map<string, ParsedVision>()
  const duplicates: Array<{ id: string; file: string }> = []
  const dirList = typeof dirs === "string" ? [dirs] : dirs

  for (const dir of dirList) {
    if (!existsSync(dir)) continue

    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()

    for (const name of files) {
      if (!isArtefactPageFile(name)) continue
      const full = join(dir, name)
      const text = readFileSync(full, "utf8")
      const page = parseVisionPage(text)
      if (!page) continue

      const relFile = relative(baseDir, full).replace(/\\/g, "/")
      if (items.has(page.id)) {
        duplicates.push({ id: page.id, file: relFile })
      }
      items.set(page.id, { ...page, file: relFile })
    }
  }

  return { items, duplicates }
}

/**
 * The requirement rows of one Markdown file.
 *
 * The rows are read from the text of the file and not from the working folder, so that
 * a file of an exact commit can be read without checking it out.
 */
export function parseSrqRows(text: string, file: string, area: string): ParsedSrq[] {
  const rows: ParsedSrq[] = []
  const front = readFrontMatter(text)
  const terms = extractTermsSection(text)

  for (const line of text.split(/\r?\n/)) {
    const m = SRQ_ROW_RE.exec(line)
    if (!m) continue
    const cells = splitRowCells(m[2]!).map((c) => c.trim())
    while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop()
    if (cells.length < 4) continue
    const rawStateCell = cells[3]!
    let docState = rawStateCell
    let rowAiReason = front.ai_reason || undefined
    if (rawStateCell.toLowerCase().startsWith("ai-generated:")) {
      docState = "ai-generated"
      const inlineReason = rawStateCell.slice("ai-generated:".length).trim()
      if (inlineReason) rowAiReason = inlineReason
    }
    rows.push({
      id: m[1]!,
      requirement: cells[0]!,
      verification: cells[1]!,
      serves: uniqueMatches(cells[2]!, UC_REF_RE),
      docState,
      area,
      file,
      draftState: front.draft_state ?? "",
      ...(rowAiReason ? { aiReason: rowAiReason } : {}),
      verifiedDate: front.verified ?? "",
      ...(terms ? { terms } : {}),
      references: extractInlineReferences(`${cells[0]!}\n${cells[1]!}`),
    })
  }

  return rows
}

export function readSrqDir(dirs: string | readonly string[], baseDir: string): ParsedSrq[] {
  const rows: ParsedSrq[] = []
  const dirList = typeof dirs === "string" ? [dirs] : dirs

  for (const dir of dirList) {
    if (!existsSync(dir)) continue

    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()

    for (const name of files) {
      const full = join(dir, name)
      const text = readFileSync(full, "utf8")
      const relFile = relative(baseDir, full).replace(/\\/g, "/")
      const area = name.slice(0, -3)
      rows.push(...parseSrqRows(text, relFile, area))
    }
  }

  return rows
}
