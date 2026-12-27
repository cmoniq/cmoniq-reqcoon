/**
 * Validation helpers for workspace ontology contract extensions (`SRQ-REQ-082`):
 * canonical `authority`, linked `ucs` with `Serves` alignment, and `dependsOn[].contract`.
 *
 * Kept separate from `ontology-validation.ts` so every validation module stays compact
 * and well within the file-size budget.
 */

import type { OntologyScope, RequirementRef } from "./ontology.js"
import type { OntologyReferences } from "./ontology-validation.js"

/** Diagnostic callback recording the JSON path and human-readable problem. */
export type OntologyDiagnostic = (path: string, problem: string) => void

/**
 * Validate a concept's optional `authority` field.
 *
 * When present, `authority` must name one registered, unambiguous system requirement
 * listed in `concept.srqs` and belonging to `concept.scope` when `scope` is a project list.
 */
export function resolveAuthority(
  path: string,
  rawAuthority: unknown,
  conceptId: string,
  scope: OntologyScope | undefined,
  resolvedSrqs: readonly string[],
  references: OntologyReferences,
  note: OntologyDiagnostic,
): string | undefined {
  if (rawAuthority === undefined) return undefined
  if (typeof rawAuthority !== "string" || !rawAuthority.trim()) {
    note(path, "invalid authority for " + conceptId)
    return undefined
  }
  const authority = rawAuthority.trim()
  if (!references.srqs.has(authority)) {
    note(path, "unknown authority SRQ " + authority)
    return undefined
  }
  const ref = references.srqs.get(authority)
  if (!ref) {
    note(path, "ambiguous authority SRQ " + authority)
    return undefined
  }
  if (!resolvedSrqs.includes(authority)) {
    note(path, "authority " + authority + " must be present in srqs for " + conceptId)
    return undefined
  }
  if (Array.isArray(scope) && !scope.includes(ref.project)) {
    note(
      path,
      "authority " + authority + " belongs to project " + ref.project + " outside scope for " + conceptId,
    )
    return undefined
  }
  return authority
}

/**
 * Validate a concept's optional `ucs` field and enforce `Serves` alignment (`1A`).
 *
 * Every entry in `ucs` must be a unique, unambiguous registered `UC-*` identifier, and
 * every SRQ in `concept.srqs` must serve at least one UC in `concept.ucs`.
 */
export function resolveConceptUcs(
  path: string,
  rawUcs: unknown,
  conceptId: string,
  resolvedSrqs: readonly string[],
  references: OntologyReferences,
  referenced: Set<string>,
  note: OntologyDiagnostic,
): string[] | undefined {
  if (rawUcs === undefined) return undefined
  if (!Array.isArray(rawUcs) || rawUcs.length === 0) {
    note(path, "expected a non-empty ucs array for " + conceptId)
    return undefined
  }
  if (new Set(rawUcs).size !== rawUcs.length) {
    note(path, "expected unique UCs for " + conceptId)
  }

  const knownUcs: ReadonlyMap<string, RequirementRef | null> = references.ucs ?? new Map()
  const resolved: string[] = []
  for (const [index, entry] of rawUcs.entries()) {
    const where = path + "[" + index + "]"
    if (typeof entry !== "string") {
      note(where, "invalid UC link")
      continue
    }
    if (!entry.trim()) {
      note(where, "empty UC link")
      continue
    }
    if (!entry.startsWith("UC-")) {
      note(where, "invalid UC " + entry)
      continue
    }
    if (!knownUcs.has(entry)) {
      note(where, "unknown UC " + entry)
      continue
    }
    if (!knownUcs.get(entry)) {
      note(where, "ambiguous UC " + entry)
      continue
    }
    referenced.add(entry)
    resolved.push(entry)
  }

  if (resolved.length > 0 && resolvedSrqs.length > 0) {
    const allowedUcs = new Set(resolved)
    const srqServes = references.srqServes
    for (const srqId of resolvedSrqs) {
      const serves = srqServes?.get(srqId) ?? []
      if (!serves.some((ucId) => allowedUcs.has(ucId))) {
        note(
          path,
          "SRQ " + srqId + " serves none of the declared ucs (" + resolved.join(", ") + ") for " + conceptId,
        )
      }
    }
  }

  return resolved.length ? resolved : undefined
}

/**
 * Validate an optional `contract` invariant string on a `dependsOn` edge.
 */
export function resolveEdgeContract(
  path: string,
  rawContract: unknown,
  note: OntologyDiagnostic,
): string | undefined {
  if (rawContract === undefined) return undefined
  if (typeof rawContract !== "string" || rawContract.trim().length === 0) {
    note(path, "expected a non-empty contract string")
    return undefined
  }
  return rawContract.trim()
}
