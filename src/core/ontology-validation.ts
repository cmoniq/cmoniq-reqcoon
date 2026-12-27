/**
 * The validation of the workspace ontology.
 *
 * The ontology file is a claim about the workspace: it names the concepts that the projects
 * share and says which requirements belong to them. A claim that names a requirement the
 * workspace does not have is broken, and the reader says where the claim sits in the file —
 * so that the way out is a change of one line.
 *
 * Every problem is collected: a file with three mistakes says three, because the developer
 * who fixes it should not have to run the reader three times to find the third.
 */

import type { OntologyConcept, OntologyScope, RequirementRef } from "./ontology.js"
import { resolveAuthority, resolveConceptUcs, resolveEdgeContract } from "./ontology-contract-validation.js"

/** The requirements the ontology may link to — the ones the workspace itself holds. */
export interface OntologyReferences {
  /** The system requirements of the workspace, by their id — `null` when the id is ambiguous. */
  readonly srqs: ReadonlyMap<string, RequirementRef | null>
  /** The vision statements of the workspace, by their id. */
  readonly visions: ReadonlyMap<string, RequirementRef | null>
  /** The product requirements of the workspace, by their id. */
  readonly prqs: ReadonlyMap<string, RequirementRef | null>
  /** The use cases of the workspace, by their id — `null` when the id is ambiguous. */
  readonly ucs?: ReadonlyMap<string, RequirementRef | null>
  /** Use cases served by each unambiguous system requirement (`Serves` column). */
  readonly srqServes?: ReadonlyMap<string, readonly string[]>
  /** Registered workspace project IDs eligible for project-scoped concepts. */
  readonly projects?: ReadonlySet<string>
}

/** One dependency edge of the ontology: the consumer relies on the provider. */
export interface OntologyEdge {
  readonly consumer: string
  readonly provider: string
  readonly contract?: string
}

/**
 * The index of a valid ontology: what the lookups need.
 *
 * The index lives in the reader and never in the report: a report is read by other
 * programs, and a map of names is of no use to them.
 */
export interface OntologyIndex {
  /** Every name of every concept, normalized, and the concept it names. */
  readonly names: ReadonlyMap<string, string>
  /** The concepts by their id. */
  readonly concepts: ReadonlyMap<string, OntologyConcept>
  /** The requirements of the workspace, by their id — `null` when the id is ambiguous. */
  readonly known: ReadonlyMap<string, RequirementRef | null>
  /** The ids of the requirements the ontology mentions. */
  readonly referenced: ReadonlySet<string>
  /** The dependency edges of the ontology. */
  readonly edges: readonly OntologyEdge[]
}

/** The outcome of the validation: the index of a sound file, the problems of a broken one. */
export type OntologyValidation =
  | { readonly valid: true; readonly index: OntologyIndex }
  | { readonly valid: false; readonly diagnostics: readonly string[] }

const ROOT_FIELDS = ["version", "concepts", "dependsOn"]
const CONCEPT_FIELDS = [
  "id",
  "label",
  "definition",
  "scope",
  "authority",
  "aliases",
  "avoid",
  "broader",
  "ucs",
  "srqs",
  "visions",
  "prqs",
]
const EDGE_FIELDS = ["consumer", "provider", "contract"]
const WORKSPACE_SCOPE = "workspace"

const CONCEPT_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

/** The link kinds whose id carries the prefix of the kind — a vision link names a vision. */
const PREFIXED_KINDS = new Set(["VIS", "PRQ"])

/** A name that two concepts may not share: an id, a label or an alias. */
export const normalizeOntologyName = (value: string): string =>
  value.trim().toLowerCase().replace(/\s+/g, " ")

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0

/** A list of names — the aliases and the avoid terms of a concept. */
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText)

/** The collector of the problems of a file: it names the place and the problem. */
type Diagnostic = (path: string, problem: string) => void

/**
 * Validate the parsed ontology against the requirements of the workspace.
 *
 * The validation never throws: a broken file is a fact about the workspace, and the
 * caller decides what to do with it — the command line refuses, the report publishes it.
 */
export function validateOntology(raw: unknown, references: OntologyReferences): OntologyValidation {
  const diagnostics: string[] = []
  const note = (path: string, problem: string): void => {
    diagnostics.push(path + ": " + problem)
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    note("root", "must be an object")
    return { valid: false, diagnostics }
  }
  const root = raw as Record<string, unknown>
  for (const key of Object.keys(root)) {
    if (!ROOT_FIELDS.includes(key)) note("root", "unknown field " + key)
  }
  if (root.version !== 1) note("root.version", "expected version 1")
  if (!Array.isArray(root.concepts)) {
    note("root.concepts", "expected a concepts array")
    return { valid: false, diagnostics }
  }
  if (root.concepts.length === 0) note("root.concepts", "expected a nonempty concepts array")
  if (!Array.isArray(root.dependsOn)) {
    note("root.dependsOn", "expected a dependsOn array")
    return { valid: false, diagnostics }
  }

  const names = new Map<string, string>()
  const concepts = new Map<string, OntologyConcept>()
  const paths = new Map<string, string>()
  const referenced = new Set<string>()
  const edges: OntologyEdge[] = []
  const edgeKeys = new Set<string>()
  const knownProjects = collectKnownProjects(references)

  for (const [index, rawConcept] of root.concepts.entries()) {
    const path = "concepts[" + index + "]"
    if (!rawConcept || typeof rawConcept !== "object" || Array.isArray(rawConcept)) {
      note(path, "must be an object")
      continue
    }
    const concept = rawConcept as Record<string, unknown>
    for (const key of Object.keys(concept)) {
      if (!CONCEPT_FIELDS.includes(key)) note(path, "unknown field " + key)
    }
    const id = typeof concept.id === "string" ? concept.id : ""
    if (!CONCEPT_ID.test(id)) {
      note(path + ".id", "invalid concept id")
      continue
    }
    if (concepts.has(id)) {
      note(path + ".id", "duplicate concept " + id)
      continue
    }
    const label = concept.label
    const definition = concept.definition
    if (!isText(label) || !isText(definition)) {
      note(path, "missing label or definition for " + id)
      continue
    }
    const aliases = isTextList(concept.aliases) ? concept.aliases : []
    const avoid = isTextList(concept.avoid) ? concept.avoid : []
    const broader = concept.broader
    const srqs = Array.isArray(concept.srqs) ? concept.srqs : []
    const visions = Array.isArray(concept.visions) ? concept.visions : []
    const prqs = Array.isArray(concept.prqs) ? concept.prqs : []
    if (concept.aliases !== undefined && !isTextList(concept.aliases)) note(path + ".aliases", "invalid aliases for " + id)
    if (concept.avoid !== undefined && (!isTextList(concept.avoid) || new Set(avoid).size !== avoid.length)) {
      note(path + ".avoid", "invalid avoid list for " + id)
    }
    const scope = resolveScope(path + ".scope", concept.scope, avoid.length > 0, id, knownProjects, note)
    if (broader !== undefined && !isText(broader)) note(path + ".broader", "invalid broader term for " + id)
    for (const [field, links] of [["srqs", srqs], ["visions", visions], ["prqs", prqs]] as const) {
      if (concept[field] === undefined) continue
      if (!Array.isArray(concept[field])) {
        note(path + "." + field, "expected a " + field + " array for " + id)
      } else if (new Set(links).size !== links.length) {
        note(path + "." + field, "expected unique " + field.toUpperCase() + "s for " + id)
      }
    }

    const ownNames = new Set([label, ...aliases].map(name => name.trim()))
    for (const term of avoid) {
      if (ownNames.has(term.trim())) {
        note(path + ".avoid", "avoid term matches own label or alias for " + id + ": " + term)
      }
    }
    for (const name of [id, label, ...aliases]) {
      const key = normalizeOntologyName(name)
      const reserved =
        key.startsWith("srq-") || key.startsWith("vis-") || key.startsWith("prq-") || key.startsWith("uc-")
      if (reserved || (names.has(key) && names.get(key) !== id)) {
        note(path, "ambiguous term " + key)
        continue
      }
      names.set(key, id)
    }

    const resolvedSrqs = resolveLinks(path + ".srqs", srqs, references.srqs, "SRQ", referenced, note)
    const authority = resolveAuthority(path + ".authority", concept.authority, id, scope, resolvedSrqs, references, note)
    const ucs = resolveConceptUcs(path + ".ucs", concept.ucs, id, resolvedSrqs, references, referenced, note)

    concepts.set(id, {
      id,
      label,
      definition,
      ...(scope !== undefined && { scope }),
      ...(authority !== undefined && { authority }),
      ...(aliases.length && { aliases }),
      ...(avoid.length && { avoid }),
      ...(isText(broader) && { broader }),
      ...(ucs !== undefined && { ucs }),
      // A concept without links is valid: the links are absent, not broken.
      srqs: resolvedSrqs,
      ...(visions.length && { visions: resolveLinks(path + ".visions", visions, references.visions, "VIS", referenced, note) }),
      ...(prqs.length && { prqs: resolveLinks(path + ".prqs", prqs, references.prqs, "PRQ", referenced, note) }),
    })
    paths.set(id, path)
  }

  for (const concept of concepts.values()) {
    const path = paths.get(concept.id)!
    const seen = new Set([concept.id])
    let parent = concept.broader
    while (parent) {
      if (!concepts.has(parent)) {
        note(path + ".broader", "unknown broader term " + parent)
        break
      }
      if (seen.has(parent)) {
        note(path + ".broader", "broader cycle at " + parent)
        break
      }
      seen.add(parent)
      parent = concepts.get(parent)!.broader
    }
  }

  for (const [index, rawEdge] of root.dependsOn.entries()) {
    const path = "dependsOn[" + index + "]"
    if (!rawEdge || typeof rawEdge !== "object" || Array.isArray(rawEdge)) {
      note(path, "must be an object")
      continue
    }
    const edge = rawEdge as Record<string, unknown>
    for (const key of Object.keys(edge)) {
      if (!EDGE_FIELDS.includes(key)) note(path, "unknown field " + key)
    }
    const consumer = resolveRequirement(path + ".consumer", edge.consumer, references.srqs, referenced, note)
    const provider = resolveRequirement(path + ".provider", edge.provider, references.srqs, referenced, note)
    const contract = resolveEdgeContract(path + ".contract", edge.contract, note)
    if (!consumer || !provider) continue
    const key = consumer + " -> " + provider
    if (consumer === provider || edgeKeys.has(key)) {
      note(path, "self or duplicate link " + key)
      continue
    }
    edgeKeys.add(key)
    edges.push({ consumer, provider, ...(contract !== undefined && { contract }) })
  }

  if (diagnostics.length > 0) return { valid: false, diagnostics }
  return {
    valid: true,
    index: { names, concepts, known: references.srqs, referenced, edges },
  }
}

/**
 * Resolve the links of a concept against the requirements of the workspace.
 *
 * A link that is empty or unknown is broken: it is left out of the result and named in
 * the diagnostics, so that the rest of the file is still read.
 */
function resolveLinks(
  path: string,
  links: unknown,
  known: ReadonlyMap<string, RequirementRef | null>,
  kind: string,
  referenced: Set<string>,
  note: Diagnostic,
): string[] {
  if (!Array.isArray(links)) return []
  const resolved: string[] = []
  for (const [index, link] of links.entries()) {
    const where = path + "[" + index + "]"
    if (typeof link !== "string") {
      note(where, "invalid " + kind + " link")
      continue
    }
    if (!link.trim()) {
      note(where, "empty " + kind + " link")
      continue
    }
    if (PREFIXED_KINDS.has(kind) && !link.startsWith(kind + "-")) {
      note(where, "invalid " + kind + " " + link)
      continue
    }
    if (!known.has(link)) {
      note(where, "unknown " + kind + " " + link)
      continue
    }
    if (!known.get(link)) {
      note(where, "ambiguous " + kind + " " + link)
      continue
    }
    referenced.add(link)
    resolved.push(link)
  }
  return resolved
}

/** Resolve one endpoint of a dependency edge against the requirements of the workspace. */
function resolveRequirement(
  path: string,
  value: unknown,
  known: ReadonlyMap<string, RequirementRef | null>,
  referenced: Set<string>,
  note: Diagnostic,
): string | undefined {
  if (typeof value !== "string") {
    note(path, "invalid SRQ link")
    return undefined
  }
  if (!value.trim()) {
    note(path, "empty SRQ link")
    return undefined
  }
  if (!known.has(value)) {
    note(path, "unknown SRQ " + value)
    return undefined
  }
  if (!known.get(value)) {
    note(path, "ambiguous SRQ " + value)
    return undefined
  }
  referenced.add(value)
  return value
}

/** Collect registered project IDs from explicit workspace manifests or referenced requirements. */
function collectKnownProjects(references: OntologyReferences): ReadonlySet<string> {
  if (references.projects) return references.projects
  const projects = new Set<string>()
  for (const map of [references.srqs, references.visions, references.prqs, ...(references.ucs ? [references.ucs] : [])]) {
    for (const ref of map.values()) {
      if (ref) projects.add(ref.project)
    }
  }
  return projects
}

/**
 * Validate a concept's optional `scope` field (`"workspace"` or registered project IDs).
 *
 * Concepts declaring `avoid` must set `scope` explicitly so project-local terminology rules
 * never leak into workspace-wide checks by accident.
 */
function resolveScope(
  path: string,
  rawScope: unknown,
  hasAvoid: boolean,
  id: string,
  knownProjects: ReadonlySet<string>,
  note: Diagnostic,
): OntologyScope | undefined {
  if (rawScope === undefined) {
    if (hasAvoid) {
      note(path, 'explicit scope ("workspace" or registered project IDs) is required when avoid is set for ' + id)
    }
    return undefined
  }
  if (rawScope === WORKSPACE_SCOPE) return WORKSPACE_SCOPE
  if (Array.isArray(rawScope)) {
    if (rawScope.length === 0 || !isTextList(rawScope)) {
      note(path, 'expected "workspace" or a non-empty list of project IDs for ' + id)
      return undefined
    }
    const trimmed = rawScope.map(project => project.trim())
    if (new Set(trimmed).size !== trimmed.length) {
      note(path, "expected unique project IDs in scope for " + id)
      return undefined
    }
    const resolved: string[] = []
    for (const [index, project] of trimmed.entries()) {
      if (!knownProjects.has(project)) {
        note(path + "[" + index + "]", "unknown project " + project)
        continue
      }
      resolved.push(project)
    }
    return resolved.length ? resolved : undefined
  }
  note(path, 'expected "workspace" or a non-empty list of registered project IDs for ' + id)
  return undefined
}
