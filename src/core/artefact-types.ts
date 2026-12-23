/**
 * The artefacts as the parser reads them, and the hashes of the linked files.
 *
 * They live in a module of their own, because the types of the cockpit are many and a
 * file of them grows; `types.ts` re-exports them, so that every module that reads the
 * types of the cockpit keeps one import.
 */

import type { TestClass } from "./functional-test-types.js"

export interface ParsedArtefact {
  readonly id: string
  readonly kind: "PRQ" | "EPI" | "UC"
  readonly title: string
  readonly file: string
  readonly serves: readonly string[]
  readonly epics: readonly string[]
  /** The vision statements this artefact names — the upward link of a product requirement. */
  readonly visions: readonly string[]
  readonly purpose: string
  readonly realised: readonly string[]
  readonly needs: string
  readonly draftState: string
  readonly aiReason?: string
  readonly verifiedDate: string
  /** Normative reference files declared inline via `ref:<relative-path>`. */
  readonly references: readonly string[]
  /** The stable content hash of the text of the page. */
  readonly contentHash: string
  /** The hash of the id and the wording of the page alone (`requirement-text.ts`). */
  readonly textHash: string
}

/**
 * A vision statement of a project — the page that says what the project is for.
 *
 * It lives above the product requirements: a product requirement names it upward with
 * `**Vision:**`, and a product requirement may name none.
 */
export interface ParsedVision {
  readonly id: string
  readonly title: string
  readonly file: string
  readonly draftState: string
  readonly verifiedDate: string
  /** Normative reference files declared inline via `ref:<relative-path>`. */
  readonly references: readonly string[]
  /** The stable content hash of the text of the page. */
  readonly contentHash: string
}

export interface ParsedSrq {
  readonly id: string
  readonly requirement: string
  readonly verification: string
  readonly serves: readonly string[]
  readonly docState: string
  readonly area: string
  readonly file: string
  readonly draftState: string
  readonly aiReason?: string
  readonly verifiedDate: string
  /** Normalized `## Terms` section of the defining system-requirements file, when present. */
  readonly terms?: string
  /** Normative reference files declared inline via `ref:<relative-path>`. */
  readonly references: readonly string[]
}

export interface FileHashEntry {
  readonly path: string
  readonly exists: boolean
  readonly sha256?: string
  /** The class of a linked test artefact: the code class or the deployment class. */
  readonly class?: TestClass
}
