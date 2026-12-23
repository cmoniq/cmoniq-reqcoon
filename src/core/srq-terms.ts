/**
 * Extract the normalized `## Terms` section of a system-requirements Markdown file.
 *
 * Terms defined at the top of a `.specify/system-requirements/*.md` page govern every
 * system requirement in that file, so `hashSrqDefinition` folds the normalized `## Terms`
 * block into each SRQ's definition hash while ignoring unrelated neighbor rows and notes.
 */

const ANY_HEADING_RE = /^#{1,6}\s+/
const TERMS_HEADING_RE = /^##\s+Terms\b/i
const SRQ_TABLE_HEADER_RE = /^\s*\|\s*ID\s*\|\s*Requirement\b/i
const SRQ_ROW_START_RE = /^\s*\|\s*SRQ-[A-Z0-9]+-\d+\s*\|/

/**
 * Return the normalized non-empty lines of the `## Terms` section, or `""` when the file
 * defines no `## Terms` section. Stops at the next heading or the start of an SRQ table.
 */
export function extractTermsSection(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n")
  const collected: string[] = []
  let inTerms = false

  for (const line of lines) {
    if (ANY_HEADING_RE.test(line)) {
      if (inTerms) break
      if (TERMS_HEADING_RE.test(line)) {
        inTerms = true
        collected.push(line.trimEnd())
      }
      continue
    }
    if (!inTerms) continue
    if (SRQ_TABLE_HEADER_RE.test(line) || SRQ_ROW_START_RE.test(line)) break
    if (line.trim().length > 0) {
      collected.push(line.trimEnd())
    }
  }

  return collected.join("\n")
}
