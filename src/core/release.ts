import { existsSync, readFileSync } from "node:fs"
import type { JudgedRelease } from "./types.js"

/**
 * The record of the release the copy of the workspace holds.
 *
 * The refresh of the copy writes the record after it moved the copy: the tag is the
 * name the release is fetched by, the revision is the commit the copy holds. The
 * cockpit reads it and names the release it judged — a report that does not say which
 * release it looked at says nothing about the code it judged.
 *
 * A record that cannot be read is no record: the report then names no release, which
 * is the truth — nothing is known about the copy.
 */
export function readReleaseRecord(filePath: string | undefined): JudgedRelease | undefined {
  if (!filePath || !existsSync(filePath)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as Partial<JudgedRelease>
    const tag = typeof parsed.tag === "string" ? parsed.tag.trim() : ""
    const revision = typeof parsed.revision === "string" ? parsed.revision.trim() : ""
    const name = typeof parsed.name === "string" ? parsed.name.trim() : ""
    if (!tag || !revision) return undefined
    return { tag, revision, ...(name ? { name } : {}) }
  } catch {
    return undefined
  }
}
