import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * Self-hosted SIL OFL 1.1 typography for Reqcoon (`Space Grotesk`, `Lexend`, `IBM Plex Mono`).
 *
 * Eliminates external CDN requests so offline Cockpit sessions and static HTML snapshots
 * render identical typography with zero network or console errors.
 */

const HERE = dirname(fileURLToPath(import.meta.url))

interface FontFaceSpec {
  readonly file: string
  readonly family: string
  readonly weight: string
}

const FONT_SPECS: readonly FontFaceSpec[] = [
  { file: "space-grotesk.woff2", family: "Space Grotesk", weight: "300 700" },
  { file: "lexend.woff2", family: "Lexend", weight: "100 900" },
  { file: "plex-mono-500.woff2", family: "IBM Plex Mono", weight: "400 500" },
  { file: "plex-mono-700.woff2", family: "IBM Plex Mono", weight: "600 700" },
]

const ALLOWED_FONT_FILES = new Set(FONT_SPECS.map((spec) => spec.file))
const cachedFontBytes = new Map<string, Buffer | null>()

function resolveFontsDir(): string | null {
  const candidates = [
    resolve(HERE, "../../assets/fonts"),
    resolve(HERE, "../../../assets/fonts"),
    resolve(HERE, "../../../../assets/fonts"),
    resolve(HERE, "../../../converseal/page"),
    resolve(HERE, "../../../../converseal/page"),
  ]
  for (const dir of candidates) {
    if (existsSync(join(dir, "lexend.woff2"))) return dir
  }
  return null
}

/** Read one self-hosted `.woff2` font file by exact filename (returns null for unknown names). */
export function readSelfHostedFont(fileName: string): Buffer | null {
  if (!ALLOWED_FONT_FILES.has(fileName)) return null
  if (cachedFontBytes.has(fileName)) return cachedFontBytes.get(fileName) ?? null
  const dir = resolveFontsDir()
  if (!dir) {
    cachedFontBytes.set(fileName, null)
    return null
  }
  const full = join(dir, fileName)
  const data = existsSync(full) ? readFileSync(full) : null
  cachedFontBytes.set(fileName, data)
  return data
}

/**
 * Build `@font-face` declarations for Reqcoon's self-hosted fonts.
 *
 * Live server responses reference `/fonts/<file>.woff2` (cached locally over loopback);
 * static standalone HTML exports inline base64 `data:font/woff2` URIs so they stay 100% offline.
 */
export function buildFontFacesCss(liveMode: boolean): string {
  const lines: string[] = []
  for (const spec of FONT_SPECS) {
    if (liveMode) {
      lines.push(
        `@font-face { font-family: "${spec.family}"; src: url("/fonts/${spec.file}") format("woff2"); font-weight: ${spec.weight}; font-display: swap; }`,
      )
      continue
    }
    const bytes = readSelfHostedFont(spec.file)
    if (!bytes) continue
    lines.push(
      `@font-face { font-family: "${spec.family}"; src: url("data:font/woff2;base64,${bytes.toString("base64")}") format("woff2"); font-weight: ${spec.weight}; font-display: swap; }`,
    )
  }
  return lines.join("\n")
}
