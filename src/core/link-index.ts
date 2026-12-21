/**
 * The index of the declared links of a project.
 *
 * The manifest declares the links of a requirement one by one; the report needs them
 * the other way round, so the index holds them per requirement.
 */

import type { TestClass } from "./functional-test-types.js"
import type { SystemLinkDeclaration } from "./manifest-types.js"

/** The declared links of one requirement. */
export interface SrqLinkIndexEntry {
  readonly impl: string[]
  readonly tests: string[]
  /** The class of every linked test artefact. */
  readonly testClasses: Map<string, TestClass>
  readonly docs: string[]
}

/** The links of a requirement the manifest does not declare. */
export function emptyLinkIndexEntry(): SrqLinkIndexEntry {
  return { impl: [], tests: [], testClasses: new Map(), docs: [] }
}

/**
 * The declared links of every requirement of a project, by requirement id.
 *
 * A requirement the manifest does not declare is absent from the index; the report reads
 * it as a requirement without links.
 */
export function buildLinkIndex(links: readonly SystemLinkDeclaration[]): Map<string, SrqLinkIndexEntry> {
  const index = new Map<string, SrqLinkIndexEntry>()
  for (const link of links) {
    const existing = index.get(link.srq) ?? emptyLinkIndexEntry()
    const testClasses = new Map(existing.testClasses)
    const impl = [...existing.impl]
    const tests = [...existing.tests]
    const docs = [...existing.docs]

    for (const p of link.impl ?? []) if (!impl.includes(p)) impl.push(p)
    // The older spelling `tests` is the code class: a test without a class runs without
    // a deployment.
    for (const p of link.tests ?? []) {
      if (!tests.includes(p)) tests.push(p)
      testClasses.set(p, "unit_test")
    }
    for (const p of link.unit_tests ?? []) {
      if (!tests.includes(p)) tests.push(p)
      testClasses.set(p, "unit_test")
    }
    for (const p of link.deployment_tests ?? []) {
      if (!tests.includes(p)) tests.push(p)
      testClasses.set(p, "deployment_test")
    }
    for (const p of link.docs ?? []) if (!docs.includes(p)) docs.push(p)

    index.set(link.srq, { impl, tests, testClasses, docs })
  }
  return index
}
