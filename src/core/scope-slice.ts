/**
 * The semantic slice of a shared requirement tree.
 *
 * A manifest may name the epics or the areas that belong to a project; the slice cuts
 * the tree of the workspace down to that part, so that a monorepo holds one tree and
 * every project reads its own part of it.
 */

import type { ParsedArtefact, ParsedSrq } from "./artefact-types.js"
import type { SystemScopeConfig } from "./manifest-types.js"

/** The requirement tree of a project after the slice of its manifest. */
export interface ScopeSlice {
  readonly prqs: Map<string, ParsedArtefact>
  readonly epics: Map<string, ParsedArtefact>
  readonly ucs: Map<string, ParsedArtefact>
  readonly srqs: readonly ParsedSrq[]
}

/**
 * Cut the requirement tree down to the part the manifest names.
 *
 * The slice by epics keeps the epics that are named, the use cases that belong to them
 * and the product requirements those serve. The slice by areas keeps the requirements
 * of the named areas and drops their links to the use cases outside the slice.
 */
export function applyScopeSlice(
  prqs: Map<string, ParsedArtefact>,
  epics: Map<string, ParsedArtefact>,
  ucs: Map<string, ParsedArtefact>,
  srqs: readonly ParsedSrq[],
  scope: SystemScopeConfig,
): ScopeSlice {
  const scopedPrqs = new Map(prqs)
  const scopedEpics = new Map(epics)
  const scopedUcs = new Map(ucs)

  const includeEpics = scope.epics?.length ? new Set(scope.epics) : null
  const excludeEpics = scope.excludeEpics?.length ? new Set(scope.excludeEpics) : null
  const includeAreas = scope.areas?.length ? new Set(scope.areas) : null
  const excludeAreas = scope.excludeAreas?.length ? new Set(scope.excludeAreas) : null

  if (includeEpics || excludeEpics) {
    for (const epiId of [...scopedEpics.keys()]) {
      if (includeEpics && !includeEpics.has(epiId)) scopedEpics.delete(epiId)
      else if (excludeEpics && excludeEpics.has(epiId)) scopedEpics.delete(epiId)
    }

    for (const [ucId, uc] of [...scopedUcs.entries()]) {
      if (includeEpics) {
        if (!uc.epics.some((e) => includeEpics.has(e))) scopedUcs.delete(ucId)
      } else if (excludeEpics) {
        if (uc.epics.length > 0 && uc.epics.every((e) => excludeEpics.has(e))) scopedUcs.delete(ucId)
      }
    }

    if (includeEpics) {
      const neededPrqs = new Set<string>()
      for (const epi of scopedEpics.values()) for (const p of epi.serves) neededPrqs.add(p)
      for (const uc of scopedUcs.values()) for (const p of uc.serves) neededPrqs.add(p)
      for (const prqId of [...scopedPrqs.keys()]) {
        if (!neededPrqs.has(prqId)) scopedPrqs.delete(prqId)
      }
    }
  }

  const scopedSrqs = srqs.flatMap((srq) => {
    if (includeAreas && !includeAreas.has(srq.area)) return []
    if (excludeAreas && excludeAreas.has(srq.area)) return []
    if (includeEpics || excludeEpics) {
      const inScopeServes = srq.serves.filter((u) => scopedUcs.has(u))
      if (inScopeServes.length === 0) return []
      return [{ ...srq, serves: inScopeServes }]
    }
    return [srq]
  })

  return { prqs: scopedPrqs, epics: scopedEpics, ucs: scopedUcs, srqs: scopedSrqs }
}
