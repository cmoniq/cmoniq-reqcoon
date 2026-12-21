/**
 * The types of the parts of a project.
 *
 * A project that is built from configuration files has parts — a skill, a tool, a cron
 * job, a channel. The declaration of a part and its state in the report are the types of
 * this module, so that the types of the whole engine keep to one concern each.
 */

/**
 * Declarative sub-file / config element extractor under `[[coverage.elements]]`.
 *
 * An element is a named part of a project that a use case may claim: a skill, a tool,
 * a cron job, a channel. Code files keep whole-file hashing; this spec is the way to
 * name the parts of a *structured* file (JSON, YAML, Markdown) without a language parser.
 */
export interface ElementExtractorSpec {
  /** Logical element kind prefix (e.g. "skill", "tool", "cron", "channel", "prompt"). */
  readonly kind: string
  /** Optional relative glob pattern for file-based elements (supports `**` and `*`, e.g. "home/skills/<any>/SKILL.md"). */
  readonly glob?: string
  /** How to derive the element name when `glob` is used: "parent_dir" | "file_stem" | "basename". Default: "file_stem". */
  readonly nameFrom?: "parent_dir" | "file_stem" | "basename"
  /** Optional single relative file path (used with `jsonPath`, or alone for a single named config element like `SOUL.md`). */
  readonly file?: string
  /**
   * Minimal zero-dependency JSON extraction path over `file`:
   * - `"tools[]"`         -> string array at `obj.tools` (element name = string item, hashed value = JSON item)
   * - `"jobs[].name"`     -> object array at `obj.jobs` (element name = `item.name ?? item.id`, hashed value = canonical JSON of item)
   * - `"platforms.*"`     -> object keys at `obj.platforms` (element name = key, hashed value = canonical JSON of `obj.platforms[key]`)
   */
  readonly jsonPath?: string
  /** Optional explicit element name when `file` is used without `jsonPath` (defaults to basename of `file`). */
  readonly name?: string
}

/**
 * One discovered element of a project.
 *
 * The id is `${kind}:${name}` — the exact syntax a use case writes in its `Realised by:`
 * list, so a claim is a plain string comparison and needs no index.
 */
export interface DiscoveredElementRow {
  /** Canonical element id: `${kind}:${name}` (matches UC `Realised by:` syntax, e.g. "skill:kanban", "tool:web_search"). */
  readonly id: string
  readonly kind: string
  readonly name: string
  /** Relative source file path inside project root. */
  readonly sourceFile: string
  /** SHA-256 of the individual element slice (JSON entry or matched file). */
  readonly sha256: string
  /** UC ids whose `realised` list claims this element id (or whose linked SRQs claim `sourceFile`). */
  readonly claimedBy: readonly string[]
  readonly orphan: boolean
  /**
   * Whether a declared documentation page names this part by its exact id.
   *
   * It is absent when the project names no documentation page: the check does not run
   * then, and nothing is known about the documentation of this part.
   */
  readonly documented?: boolean
}
