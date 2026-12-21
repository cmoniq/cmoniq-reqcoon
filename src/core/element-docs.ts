/**
 * The parts of a project that its documentation names (`coverage.element_docs`).
 *
 * A project that is built from configuration files has parts — a skill, a tool, a cron
 * job, a channel. Its documentation is the list of those parts that a reader can trust,
 * and it names every part by its exact id (`skill:calendar-and-preparation`). This module
 * reads the pages that the registration names and finds the ids they write.
 *
 * The module stays small and pure: `node:fs`, `node:path`, no dependencies, no Markdown
 * parser. A page is read as text, and the ids are found in that text — a Markdown parser
 * would only add a dependency to answer a question the text already answers.
 */

import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

/** What the documentation pages of a project name. */
export interface ElementDocumentation {
  /** The parts the pages name, with the page that names each of them. */
  readonly named: ReadonlyMap<string, string>
  /** The declared pages that are not on disk. */
  readonly missingPages: readonly string[]
}

/**
 * Find the parts of a project that its documentation names.
 *
 * A page names a part by its exact id, so `skill:calendar-and-preparation` names that
 * skill and nothing else. The id must stand on its own: a letter, a digit, an underscore
 * or a hyphen next to it means that the page writes a longer name — the id
 * `skill:calendar` inside `skill:calendar-and-preparation` is a different part.
 *
 * A page that is not on disk names nothing, and it is reported as missing: a page that
 * cannot be read would otherwise make every part of the project look unnamed.
 */
export function readElementDocumentation(
  rootDir: string,
  pages: readonly string[],
  elementIds: readonly string[],
): ElementDocumentation {
  const named = new Map<string, string>()
  const missingPages: string[] = []

  for (const page of pages) {
    const text = readPage(resolve(rootDir, page))
    if (text === undefined) {
      missingPages.push(page)
      continue
    }
    for (const id of elementIds) {
      if (named.has(id)) continue
      if (namesElement(text, id)) named.set(id, page)
    }
  }

  return { named, missingPages }
}

/** The text of a page, or `undefined` when it cannot be read. */
function readPage(absPath: string): string | undefined {
  if (!existsSync(absPath)) return undefined
  try {
    return readFileSync(absPath, "utf8")
  } catch {
    return undefined
  }
}

/**
 * Whether a page writes the exact id of a part.
 *
 * The id is escaped, so a name with a dot or a bracket in it is found as it is written.
 */
function namesElement(text: string, id: string): boolean {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const pattern = new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_-])`)
  return pattern.test(text)
}
