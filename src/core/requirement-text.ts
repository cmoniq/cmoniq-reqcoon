/**
 * The text of a requirement, and its hash (SRQ-REQ-088).
 *
 * The text hash says whether a requirement still asks for the same thing. It is built from
 * the id and the wording alone, so it changes when the obligation changes and stays the
 * same when only the record of the work around it changes. That is why there are two
 * hashes of a requirement row: `hashSrqDefinition` also covers the verification, the
 * use cases served and the documented state, and changes with every new test note.
 *
 * What the wording is depends on where the requirement lives:
 *
 * - **A system requirement** is a row of a table: its wording is the Requirement cell.
 * - **A product requirement or a use case** is a page: its wording is the page without
 *   its front matter (`draft_state`, `verified`, `ai_reason`) and without its field
 *   block, the quoted `> **Status:**`, `> **Realised by:**`, `> **Required by:**` …
 *   entries that say what is built and what the page is linked to.
 * - **A requirement node of a snapshot of the service** holds the Requirement cell and the
 *   Verification cell, one line apart (`joinSnapshotRequirementText`). The wording is the
 *   part before the first line break.
 *
 * Every place that hashes the wording reads it through this module, so the hash of the
 * checkout and the hash of the service agree on the same text.
 */

import { sha256Text } from "./hash.js"

/** The front matter of a page: the block between the first two `---` lines. */
const FRONT_MATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n/

/** The first line of a field block: a quoted, bold field name with a colon. */
const FIELD_LINE_RE = /^>\s*\*\*[^*]+:\*\*/

/** A line that continues a blockquote: it starts with the quote marker. */
const QUOTE_LINE_RE = /^>/

/** The separator of the two cells in the text of a snapshot node. */
const SNAPSHOT_CELL_SEPARATOR = "\n"

/**
 * The text hash of a requirement: the hash of its id and its wording.
 *
 * The line endings are normalised and the outer white space is dropped, so a file saved
 * on another platform or a reflowed table keeps its hash.
 */
export function hashRequirementText(id: string, wording: string): string {
  return sha256Text(`${id}\n${normalizeWording(wording)}`)
}

/**
 * The wording of a page of a product requirement or a use case.
 *
 * The page loses its front matter and every blockquote that starts with a field line;
 * a blockquote of the body that is not a field block stays, because it is part of what
 * the page asks for.
 */
export function wordingOfPage(pageText: string): string {
  const body = pageText.replace(/\r\n/g, "\n").replace(FRONT_MATTER_RE, "")
  const kept: string[] = []
  let inFieldBlock = false
  for (const line of body.split("\n")) {
    if (inFieldBlock && QUOTE_LINE_RE.test(line)) continue
    inFieldBlock = false
    if (FIELD_LINE_RE.test(line)) {
      inFieldBlock = true
      continue
    }
    kept.push(line)
  }
  return kept.join("\n")
}

/** The text of a requirement node of a snapshot: the two cells of the row, one line apart. */
export function joinSnapshotRequirementText(requirement: string, verification: string): string {
  return `${requirement}${SNAPSHOT_CELL_SEPARATOR}${verification}`
}

/**
 * The wording of a requirement node of a snapshot: the part before the first line break.
 *
 * A Requirement cell is one line of a table, so it never holds a line break of its own.
 */
export function wordingOfSnapshotText(nodeText: string): string {
  const normalized = nodeText.replace(/\r\n/g, "\n")
  const end = normalized.indexOf(SNAPSHOT_CELL_SEPARATOR)
  return end === -1 ? normalized : normalized.slice(0, end)
}

export function normalizeWording(wording: string): string {
  return wording.replace(/\r\n/g, "\n").trim()
}
