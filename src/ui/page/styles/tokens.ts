/**
 * Canonical Ligne Claire design-system stylesheets shipped with reqcoon.
 *
 * `tokens.css`, `core.css`, `components.css`, `reqcoon.css` (from `projects/reqcoon.css`), and
 * `lockups.css` are exact copies synced from `05_documentation/00_site/static/`. All visual surfaces,
 * contours, typography, shadows, and tones live in those stylesheets; reqcoon's own style modules
 * hold only layout, positioning, and responsive geometry.
 */
import { existsSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

function resolveDesignDir(): string {
  for (const rel of ["../../../../../design-system", "../../../../design-system", "../../../design-system"]) {
    const candidate = fileURLToPath(new URL(rel, import.meta.url))
    if (existsSync(`${candidate}/tokens.css`)) return candidate
  }
  throw new Error("reqcoon design-system stylesheets not found.")
}

function readShared(name: string): string {
  return readFileSync(`${resolveDesignDir()}/${name}`, "utf8")
}

export const TOKENS_CSS = `/* TOKEN TABLE START */\n${readShared("tokens.css")}\n/* TOKEN TABLE END */\n`

export const SHARED_STYLES_CSS = `/* SHARED DESIGN SYSTEM START */\n${[
  readShared("core.css"),
  readShared("components.css"),
  readShared("reqcoon.css"),
  readShared("cmoniq-map.css"),
  readShared("lockups.css"),
].join("\n")}\n/* SHARED DESIGN SYSTEM END */\n`
