import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * Loads canonical 32x32 project brand-mark SVGs (free-standing, boxed favicons,
 * and standalone vector-path lockups) from
 * `05_documentation/00_site/static/img/brand-marks/` and exposes helpers for
 * `#lc-icon-sprite`, `<link rel="icon">`, and login/header plaques.
 *
 * Single source of truth: editing any SVG under `brand-marks/` updates the
 * Projects Drawer plaques, overview strip, favicon, and login screen
 * automatically, with zero raw hex colors inside `<style>` or `<script>`.
 */

const HERE = dirname(fileURLToPath(import.meta.url))

/** Self-contained fallback of `boxed/reqcoon.svg` when running outside the monorepo (e.g. Docker). */
const FALLBACK_REQCOON_BOXED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" role="img" aria-label="Reqcoon (boxed)"><rect x="1.25" y="1.25" width="29.5" height="29.5" rx="6.8" ry="6.8" fill="#ECE3D0" stroke="#2A221B" stroke-width="1.8" /><rect x="2.6" y="2.6" width="26.8" height="26.8" rx="5.5" ry="5.5" fill="none" stroke="#FAF5E8" stroke-width="0.9" /><g transform="translate(1.60 1.60) scale(0.90)"><polygon fill="#7C7469" stroke="#2A221B" stroke-width="2" stroke-linejoin="round" points="5,13 8,4 14,9" /><polygon fill="#7C7469" stroke="#2A221B" stroke-width="2" stroke-linejoin="round" points="27,13 24,4 18,9" /><polygon fill="#E2DCCF" stroke="#2A221B" stroke-width="2" stroke-linejoin="round" points="5,14 9,9 23,9 27,14 25,23 16,28 7,23" /><polygon fill="#1F1D1A" stroke="#2A221B" stroke-width="1.5" stroke-linejoin="round" points="6,15 14,14 14,20 8,20" /><polygon fill="#1F1D1A" stroke="#2A221B" stroke-width="1.5" stroke-linejoin="round" points="26,15 18,14 18,20 24,20" /><circle fill="#F4F0E8" cx="11" cy="17" r="1.5" /><circle fill="#F4F0E8" cx="21" cy="17" r="1.5" /><polygon fill="#2A221B" points="14,22 18,22 16,25" /></g></svg>`

function findBrandMarksRootDir(): string | null {
  const candidates = [
    resolve(HERE, "../../../../../05_documentation/00_site/static/img/brand-marks"),
    resolve(HERE, "../../../../../../05_documentation/00_site/static/img/brand-marks"),
    resolve(process.cwd(), "05_documentation/00_site/static/img/brand-marks"),
  ]
  for (const dir of candidates) {
    if (existsSync(dir)) return dir
  }
  return null
}

function findBrandMarksDir(): string | null {
  const root = findBrandMarksRootDir()
  if (!root) return null
  const boxed = join(root, "boxed")
  return existsSync(boxed) ? boxed : root
}

function findWordmarksTsPath(): string | null {
  const candidates = [
    resolve(HERE, "../../../../../05_documentation/00_site/static/design-system/brand-marks/wordmarks.ts"),
    resolve(HERE, "../../../../../../05_documentation/00_site/static/design-system/brand-marks/wordmarks.ts"),
    resolve(process.cwd(), "05_documentation/00_site/static/design-system/brand-marks/wordmarks.ts"),
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return null
}

let cachedSpriteHtml: string | null = null
let cachedLockupTemplatesHtml: string | null = null
const cachedFavicons = new Map<string, string>()
const cachedLockups = new Map<string, string>()
const cachedMarkSvgs = new Map<string, string | null>()
const SAFE_MARK_SLUG_RE = /^[a-z0-9-]+$/

/**
 * Load one 32x32 boxed brand-mark SVG for `/assets/brands/mark-<slug>.svg`.
 * Returns `null` when the slug is invalid or no mark asset exists for it.
 */
export function readBrandMarkSvg(slug: string): string | null {
  if (!SAFE_MARK_SLUG_RE.test(slug)) return null
  if (cachedMarkSvgs.has(slug)) return cachedMarkSvgs.get(slug) ?? null

  let svg: string | null = null
  const root = findBrandMarksRootDir()
  if (root) {
    const boxedPath = join(root, "boxed", `${slug}.svg`)
    const flatPath = join(root, `${slug}.svg`)
    if (existsSync(boxedPath)) {
      svg = readFileSync(boxedPath, "utf8").trim()
    } else if (existsSync(flatPath)) {
      svg = readFileSync(flatPath, "utf8").trim()
    }
  }
  if (!svg && slug === "reqcoon") {
    svg = FALLBACK_REQCOON_BOXED_SVG
  }
  cachedMarkSvgs.set(slug, svg)
  return svg
}

/** True when `/assets/brands/mark-<slug>.svg` can serve a real brand mark for `slug`. */
export function hasBrandMarkAsset(slug: string): boolean {
  return readBrandMarkSvg(slug) !== null
}

export function buildBrandMarksSpriteHtml(): string {
  if (cachedSpriteHtml !== null) return cachedSpriteHtml
  const dir = findBrandMarksDir()
  if (!dir) {
    cachedSpriteHtml = ""
    return cachedSpriteHtml
  }

  const defsChunks: string[] = []
  const symbolChunks: string[] = []
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".svg"))
    .sort()

  for (const file of files) {
    const slug = file.slice(0, -".svg".length)
    const raw = readFileSync(join(dir, file), "utf8")
    const openMatch = raw.match(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/i)
    if (!openMatch) continue

    const attrs = openMatch[1] ?? ""
    let inner = (openMatch[2] ?? "").trim()
    const viewBoxMatch = attrs.match(/\bviewBox="([^"]+)"/i)
    const viewBox = viewBoxMatch ? viewBoxMatch[1] : "0 0 32 32"
    const crispMatch = attrs.match(/\bshape-rendering="([^"]+)"/i)
    const shapeRendering = crispMatch ? ` shape-rendering="${crispMatch[1]}"` : ""

    // Namespace any internal <defs> IDs and hoist them into the sprite's top-level <defs>
    // so <use href="#bm-..."> renders cleanly across all browsers (e.g. quotapus #q-arm).
    const idPrefix = `bm-${slug}-`
    const defsMatch = inner.match(/<defs\b[^>]*>([\s\S]*?)<\/defs>/i)
    if (defsMatch) {
      let defsBody = defsMatch[1] ?? ""
      const localIds: string[] = []
      defsBody = defsBody.replace(/\bid="([^"]+)"/g, (_m, id: string) => {
        localIds.push(id)
        return `id="${idPrefix}${id}"`
      })
      defsChunks.push(defsBody.trim())
      inner = inner.replace(defsMatch[0], "").trim()
      for (const id of localIds) {
        inner = inner
          .replaceAll(`href="#${id}"`, `href="#${idPrefix}${id}"`)
          .replaceAll(`xlink:href="#${id}"`, `href="#${idPrefix}${id}"`)
          .replaceAll(`url(#${id})`, `url(#${idPrefix}${id})`)
      }
    }

    symbolChunks.push(
      `  <symbol id="bm-${slug}" viewBox="${viewBox}"${shapeRendering}>${inner}</symbol>`,
    )
  }

  const defsBlock = defsChunks.length ? `  <defs>\n${defsChunks.join("\n")}\n  </defs>\n` : ""
  cachedSpriteHtml = `${defsBlock}${symbolChunks.join("\n")}`
  return cachedSpriteHtml
}

/**
 * Returns an inline `data:image/svg+xml` favicon URI for a project mark
 * (defaults to `boxed/reqcoon.svg` with an embedded fallback outside the monorepo).
 */
export function buildBrandFaviconDataUri(
  slug = "reqcoon",
  variant: "boxed" | "original" = "boxed",
): string {
  const key = `${variant}:${slug}`
  const existing = cachedFavicons.get(key)
  if (existing !== undefined) return existing

  let svg = ""
  const root = findBrandMarksRootDir()
  if (root) {
    const filePath = variant === "boxed" ? join(root, "boxed", `${slug}.svg`) : join(root, `${slug}.svg`)
    if (existsSync(filePath)) {
      svg = readFileSync(filePath, "utf8").trim()
    }
  }
  if (!svg) svg = FALLBACK_REQCOON_BOXED_SVG

  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  cachedFavicons.set(key, uri)
  return uri
}

/**
 * Loads the transparent theme-paired vector lockup SVG from
 * `brand-marks/lockups/{dark,light}/<slug>.svg` (falling back to the legacy
 * `brand-marks/lockups/<slug>.svg` or empty string if unavailable outside the monorepo).
 */
export function buildBrandLockupSvg(slug = "reqcoon", theme: "dark" | "light" = "dark"): string {
  const key = `${theme}:${slug}`
  const existing = cachedLockups.get(key)
  if (existing !== undefined) return existing

  let svg = ""
  const root = findBrandMarksRootDir()
  if (root) {
    const themedPath = join(root, "lockups", theme, `${slug}.svg`)
    const fallbackPath = join(root, "lockups", `${slug}.svg`)
    if (existsSync(themedPath)) {
      svg = readFileSync(themedPath, "utf8").trim()
    } else if (existsSync(fallbackPath)) {
      svg = readFileSync(fallbackPath, "utf8").trim()
    }
  }
  if (!svg && /^[a-z0-9-]+$/.test(slug)) {
    const bundledCandidates = [
      resolve(HERE, `../../../design-system/brands/lockup-${slug}-${theme}.svg`),
      resolve(HERE, `../../../../design-system/brands/lockup-${slug}-${theme}.svg`),
    ]
    for (const candidate of bundledCandidates) {
      if (existsSync(candidate)) {
        svg = readFileSync(candidate, "utf8").trim()
        break
      }
    }
  }
  cachedLockups.set(key, svg)
  return svg
}

/**
 * Returns a `data:image/svg+xml` URI for the transparent theme-paired lockup SVG,
 * or empty string when unavailable outside the monorepo.
 */
export function buildBrandLockupDataUri(slug = "reqcoon", theme: "dark" | "light" = "dark"): string {
  const svg = buildBrandLockupSvg(slug, theme)
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : ""
}

/**
 * Emits `<template id="lc-lockup-tpl-<slug>">` elements for all finalized HTML/CSS
 * project wordmark lockups (including `redactor` and `taskybara`) from
 * `05_documentation/00_site/static/design-system/brand-marks/wordmarks.ts`.
 */
export function buildBrandLockupsTemplatesHtml(): string {
  if (cachedLockupTemplatesHtml !== null) return cachedLockupTemplatesHtml
  const wmPath = findWordmarksTsPath()
  if (!wmPath) {
    cachedLockupTemplatesHtml = ""
    return cachedLockupTemplatesHtml
  }
  const raw = readFileSync(wmPath, "utf8")
  const match = raw.match(/export const BRAND_WORDMARKS_HTML\b[^=]*=\s*(\{[\s\S]*\})\s*$/)
  if (!match?.[1]) {
    cachedLockupTemplatesHtml = ""
    return cachedLockupTemplatesHtml
  }
  let wordmarks: Record<string, { label: string; html: string }>
  try {
    wordmarks = JSON.parse(match[1]) as Record<string, { label: string; html: string }>
  } catch {
    cachedLockupTemplatesHtml = ""
    return cachedLockupTemplatesHtml
  }
  const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")
  const chunks: string[] = []
  for (const [slug, entry] of Object.entries(wordmarks)) {
    const markSvg = `<svg class="lc-lockup__mark" viewBox="0 0 32 32" aria-hidden="true"><use href="#bm-${escAttr(slug)}"/></svg>`
    chunks.push(
      `  <template id="lc-lockup-tpl-${escAttr(slug)}"><span class="lc-lockup" aria-label="${escAttr(entry.label)}">${markSvg}<span class="lc-lockup__word">${entry.html}</span></span></template>`,
    )
  }
  cachedLockupTemplatesHtml = `<div id="brandLockupsCatalog" hidden aria-hidden="true">\n${chunks.join("\n")}\n</div>`
  return cachedLockupTemplatesHtml
}
