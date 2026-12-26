/**
 * Inline normative reference file extraction (`ref:<relative-path>`).
 *
 * Requirements (VIS, PRQ, EPI, UC, SRQ) declare normative reference files inline so
 * active configuration files (such as JSON catalogs) stay live single sources of truth
 * tracked by `reqcoon` (SRQ-REQ-087).
 */

/** Inline normative reference file declarations (`ref:<relative-path>`). */
const INLINE_REF_RE = /(?:^|[\s`(["'])ref:([^\s`)\]"',;]+)/g

/** Placeholder syntax (e.g. `ref:<relative-path>`) used in documentation and spec rules. */
const PLACEHOLDER_RE = /[<>]/

/**
 * Extract deduplicated inline normative reference file paths (`ref:<relative-path>`)
 * from Markdown requirement text, preserving declaration order and ignoring angle-bracket
 * template placeholders such as `ref:<relative-path>`.
 */
export function extractInlineReferences(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const match of text.matchAll(INLINE_REF_RE)) {
    const raw = (match[1] ?? "").replace(/[.:?!]+$/, "").trim()
    if (!raw || PLACEHOLDER_RE.test(raw) || seen.has(raw)) continue
    seen.add(raw)
    out.push(raw)
  }
  return out
}
