import { canonicalJson, sha256Hex } from "../core/elements.js"
import type { RecordsRecordBase } from "./record-kinds.js"
import { PROMPT_VERSIONS_CAPABILITY } from "./protocol.js"
import type { RecordsServiceVersion } from "./service.js"

/**
 * Immutable `prompt-version` record model and identity rules (SRQ-REQ-090).
 *
 * A prompt version is addressed by the SHA-256 hash of its semantic content (excluding
 * wall-clock `createdAt`), so repeated lockfile ingestion is deterministic and idempotent
 * while any change to prompt text, version, profile, IDE, or promises produces a new ID.
 */

/** Schema version for `prompt-version` records. */
export const PROMPT_VERSION_SCHEMA_VERSION = 1

/** Pattern of a `prompt-version` record identifier. */
export const PROMPT_VERSION_ID_PATTERN = /^prompt-version:[a-f0-9]{64}$/

/** SemVer pattern required for `prompt-version.version`. */
export const PROMPT_SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

/** An immutable, versioned prompt definition stored in reqcoon records. */
export interface RecordsPromptVersionRecord extends RecordsRecordBase {
  readonly kind: "prompt-version"
  /** System the prompt belongs to (for example `cmoniq-site` or `benchhound`). */
  readonly system: string
  /** Logical prompt identifier (for example `discover-cmoniq`). */
  readonly promptId: string
  /** Classification of the prompt (for example `discover`, `install-single`). */
  readonly promptClass: string
  /** SemVer version of the prompt (for example `1.0.0`). */
  readonly version: string
  /** Prompt variant/profile (for example `default`, `strict`). */
  readonly profile: string
  /** Target IDE/runtime (for example `auto`, `claude-code`, `opencode`, `codex`). */
  readonly ide: string
  /** Ordered non-empty list of prompt turns (single-turn prompts hold one entry). */
  readonly turns: readonly string[]
  /** SHA-256 hex digest of `canonicalJson(turns)`. */
  readonly contentHash: string
  /** Optional expected promise IDs asserted by functional trials. */
  readonly expectedPromises?: readonly string[]
  /** Optional map of tool versions rendered into this prompt snapshot. */
  readonly toolVersions?: Readonly<Record<string, string>>
  /** Previous prompt-version ID in the lineage, or null for the first version. */
  readonly previous: string | null
  /** ISO-8601 UTC creation timestamp (non-identity metadata). */
  readonly createdAt: string
}

/** A `prompt-version` record without its derived content-addressed ID. */
export type RecordsPromptVersionContent = Omit<RecordsPromptVersionRecord, "id">

/** Compute the canonical SHA-256 digest of ordered prompt turns. */
export function promptTurnsHash(turns: readonly string[]): string {
  return sha256Hex(canonicalJson(turns))
}

/**
 * Extract the semantic identity payload of a `prompt-version` record.
 *
 * Excludes `id` and `createdAt` so the same prompt ingested at different times yields
 * the identical deterministic `prompt-version:<sha256>` identifier.
 */
export function promptVersionIdentityContent(record: RecordsPromptVersionContent): unknown {
  return {
    schemaVersion: record.schemaVersion,
    kind: record.kind,
    system: record.system,
    promptId: record.promptId,
    promptClass: record.promptClass,
    version: record.version,
    profile: record.profile,
    ide: record.ide,
    turns: record.turns,
    contentHash: record.contentHash,
    ...(record.expectedPromises !== undefined ? { expectedPromises: record.expectedPromises } : {}),
    ...(record.toolVersions !== undefined ? { toolVersions: record.toolVersions } : {}),
    previous: record.previous,
  }
}

/** Build a complete `prompt-version` record with computed `contentHash` and `id`. */
export function buildPromptVersionRecord(
  input: Omit<RecordsPromptVersionContent, "schemaVersion" | "kind" | "contentHash">,
): RecordsPromptVersionRecord {
  const contentHash = promptTurnsHash(input.turns)
  const content: RecordsPromptVersionContent = {
    schemaVersion: PROMPT_VERSION_SCHEMA_VERSION,
    kind: "prompt-version",
    system: input.system,
    promptId: input.promptId,
    promptClass: input.promptClass,
    version: input.version,
    profile: input.profile,
    ide: input.ide,
    turns: input.turns,
    contentHash,
    ...(input.expectedPromises !== undefined ? { expectedPromises: input.expectedPromises } : {}),
    ...(input.toolVersions !== undefined ? { toolVersions: input.toolVersions } : {}),
    previous: input.previous,
    createdAt: input.createdAt,
  }
  const id = `prompt-version:${sha256Hex(canonicalJson(promptVersionIdentityContent(content)))}`
  return { ...content, id }
}

/** Whether a records service peer advertises `promptVersionsV1`. */
export function supportsPromptVersions(version: RecordsServiceVersion): boolean {
  return (version.capabilities ?? []).includes(PROMPT_VERSIONS_CAPABILITY)
}
