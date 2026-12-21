/**
 * The report of the parts of a project.
 *
 * A project that is built from configuration files has parts — a skill, a tool, a cron
 * job, a channel. This module says what the report makes of them: which use case claims
 * each part, and which of them the documentation of the project names.
 */

import { discoverProjectElements } from "./elements.js"
import { readElementDocumentation } from "./element-docs.js"
import { rollupFromSrqs } from "./rollup.js"
import type { DiscoveredElementRow } from "./element-types.js"
import type {
  AlignmentFinding,
  EvaluatedUcNode,
  SystemAlignmentReport,
  SystemManifest,
} from "./types.js"

/**
 * The UC ids that claim each element id, taken from the `Realised by:` lists.
 *
 * The claim syntax is the element id itself (`skill:kanban`, `tool:web_search`), so a
 * claim is a plain string comparison — no index, no second language.
 */
function collectElementClaims(system: SystemAlignmentReport): Map<string, string[]> {
  const claims = new Map<string, string[]>()
  const add = (uc: EvaluatedUcNode) => {
    for (const token of uc.realised) {
      const list = claims.get(token) ?? []
      list.push(uc.id)
      claims.set(token, list)
    }
  }
  for (const prq of system.prqs) {
    for (const epic of prq.epics) for (const uc of epic.ucs) add(uc)
    for (const uc of prq.directUcs) add(uc)
  }
  for (const uc of system.unattachedUcs) add(uc)
  return claims
}

/**
 * The declarative elements of a project, with their claim state and their documentation.
 *
 * An element that no use case names is an orphan: a part of the project the requirements
 * do not talk about. An element that the documentation of the project does not name is
 * missing from the list that the reader trusts. Both are warnings and never incidents —
 * Reqcoon reports the truth and never blocks a commit (SRQ-REQ-011).
 *
 * A part is shown once: the documentation is the list that misses it, so the finding
 * about the use cases stays for the parts that the documentation names.
 */
export function evaluateElements(
  manifest: SystemManifest,
  system: SystemAlignmentReport,
): SystemAlignmentReport {
  if (!manifest.elements || manifest.elements.length === 0) return system
  // An external project is a read-only contribution slice: what its files hold is not
  // this project's business, so nothing of it is reported as an orphan.
  if (manifest.mode !== "internal") return system

  const claims = collectElementClaims(system)
  const discovered = discoverProjectElements(manifest.rootDir, manifest.elements)
  // A project that names no documentation page is not checked against one: there is no
  // list to compare the parts with, and no part is called unnamed without one.
  const documentation = manifest.elementDocs?.length
    ? readElementDocumentation(
        manifest.rootDir,
        manifest.elementDocs,
        discovered.map((elem) => elem.id),
      )
    : undefined

  const elements: DiscoveredElementRow[] = discovered.map((elem) => {
    const claimedBy = claims.get(elem.id) ?? []
    return {
      id: elem.id,
      kind: elem.kind,
      name: elem.name,
      sourceFile: elem.sourceFile,
      sha256: elem.sha256,
      claimedBy,
      orphan: claimedBy.length === 0,
      ...(documentation ? { documented: documentation.named.has(elem.id) } : {}),
    }
  })

  const findings: AlignmentFinding[] = []
  for (const page of documentation?.missingPages ?? []) {
    // A page that cannot be read names no part: the parts of the project would all look
    // unnamed, so the reason is named instead.
    findings.push({
      severity: "warning",
      kind: "broken-link",
      path: page,
      message: `The documentation page that lists the parts of this project is missing: ${page}`,
    })
  }
  for (const elem of elements) {
    if (documentation && elem.documented === false) {
      findings.push({
        severity: "warning",
        kind: "undocumented-element",
        nodeId: elem.id,
        path: elem.sourceFile,
        message: `Element "${elem.id}" in ${elem.sourceFile} is not named in the documentation of this project`,
      })
      continue
    }
    if (!elem.orphan) continue
    findings.push({
      severity: "warning",
      kind: "orphan-impl",
      nodeId: elem.id,
      path: elem.sourceFile,
      message: `Element "${elem.id}" in ${elem.sourceFile} is not claimed by any UC`,
    })
  }

  // The rollup counts every part that no use case claims, also the ones that the findings
  // show as undocumented: the count is the truth about the use cases, the findings show
  // each part once.
  const orphanCount = elements.filter((e) => e.orphan).length
  return {
    ...system,
    elements,
    rollup: rollupFromSrqs(system.srqs, {
      orphanImpl: system.rollup.orphanImpl + orphanCount,
      incidents: system.rollup.incidents,
    }),
    findings: [...system.findings, ...findings],
  }
}
