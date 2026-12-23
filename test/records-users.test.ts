import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The users of Reqcoon: the conditional instruction of the instruction injection and the
 * attorney.
 *
 * Both name the commands of Reqcoon that their agents need — the search and the show —
 * and both read the fields of the report of Reqcoon that the instruction injection builds
 * its index of the report from. The sources of the two live in their own packages: a
 * checkout of this package alone holds no sibling, and the tests that read them are
 * skipped with the reason in the report of the run — never passed without a proof.
 */

/**
 * The source of a sibling package, when the checkout holds it.
 *
 * A checkout of the package alone holds no sibling: the sources of the attorney and of
 * the instruction injection live in their own packages. The helper says so with
 * `undefined`, so that a test knows that it may not prove anything about them — and says
 * it out loud, instead of passing as if it had.
 */
function readSibling(packageName: string, relative: string): string | undefined {
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "..",
    packageName,
    relative,
  )
  if (!existsSync(path)) return undefined
  return readFileSync(path, "utf8")
}

/**
 * The sources of the siblings that the users of Reqcoon are.
 *
 * They are read once, when the file is loaded: a checkout that holds the siblings proves
 * what they say, and a checkout that holds none skips the tests that read them — with
 * the reason in the report of the run, never as a test that passed without a proof.
 */
const SIBLING = {
  chainIndex: readSibling("rizzstructions", "src/conditional-instructions/chain-index.ts"),
  requirementSearch: readSibling("rattorney", "src/core/requirement-search.ts"),
  requirementIdentification: readSibling(
    "rizzstructions",
    "src/conditional-instructions/requirement-identification.ts",
  ),
} as const

test(
  "the conditional instruction of the instruction injection reads the fields of the report",
  { skip: SIBLING.chainIndex === undefined ? "the package rizzstructions is not part of this checkout" : false },
  () => {
    const instruction = SIBLING.chainIndex ?? ""
    for (const field of ["prqs", "unattachedUcs", "srqs", "reverseImpl"]) {
      assert.match(instruction, new RegExp(`\\.${field}\\b`), `the conditional instruction must read the field "${field}"`)
    }
  },
)

test(
  "the attorney and the conditional instruction tell their agents to run the commands of Reqcoon",
  {
    skip:
      SIBLING.requirementSearch === undefined && SIBLING.requirementIdentification === undefined
        ? "the packages rattorney and rizzstructions are not part of this checkout"
        : false,
  },
  () => {
    for (const source of [SIBLING.requirementSearch, SIBLING.requirementIdentification].filter(
      (text): text is string => text !== undefined,
    )) {
      assert.match(source, /reqcoon\s+search\b/, "the source must name the search of Reqcoon")
      assert.match(source, /reqcoon\s+show\b/, "the source must name the show of Reqcoon")
    }
  },
)
