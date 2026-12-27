/**
 * The ontology of the workspace: the concepts the projects share and the contracts between
 * them.
 *
 * This module is the one reader of `.reqcoon/ontology.json`. It answers with one truth about
 * the file: it is absent, it is invalid, or it is valid. Every surface that speaks of the
 * ontology — the report, the show, the search, the Cockpit — takes what this reader says,
 * so that a workspace never contradicts itself about its own concepts.
 */

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import { readArtefactDir, readSrqDir, readVisionDir } from "./parser.js"
import {
  normalizeOntologyName,
  validateOntology,
  type OntologyEdge,
  type OntologyIndex,
  type OntologyReferences,
} from "./ontology-validation.js"

/** A requirement of the workspace: its id and the project that holds it. */
export interface RequirementRef {
  readonly id: string
  readonly project: string
}

/** A direct ontology neighbor of a system requirement, with any declared edge contract. */
export interface OntologyNeighborRef extends RequirementRef {
  readonly contract?: string
}

/** A concept for which a system requirement serves as canonical authority. */
export interface OntologyAuthorityRef {
  readonly id: string
  readonly label: string
}

/** Where an ontology concept and its `avoid` rules apply: workspace-wide or listed registered projects. */
export type OntologyScope = "workspace" | readonly string[]

/** One concept of the ontology: a name the projects share and the requirements behind it. */
export interface OntologyConcept {
  readonly id: string
  readonly label: string
  readonly definition: string
  readonly scope?: OntologyScope
  /** The single canonical system requirement owning this concept's definition, when designated. */
  readonly authority?: string
  readonly aliases?: readonly string[]
  readonly avoid?: readonly string[]
  readonly broader?: string
  /** Registered use cases linked to this concept (`SRQ-REQ-082`). */
  readonly ucs?: readonly string[]
  /** The system requirements of the concept — empty when the concept has no links yet. */
  readonly srqs: readonly string[]
  readonly visions?: readonly string[]
  readonly prqs?: readonly string[]
}

/** One validated dependency of the ontology: the consumer relies on the provider. */
export interface OntologyDependency {
  readonly consumer: string
  readonly consumerProject: string
  readonly provider: string
  readonly providerProject: string
  readonly contract?: string
}

/** The state of the ontology of a workspace: absent, invalid or valid. */
export type OntologyState = "absent" | "invalid" | "valid"

/** What the reader knows about the ontology: the state and the problems of a broken file. */
export interface OntologyValidity {
  readonly state: OntologyState
  /** One line per problem — empty when the ontology is valid or absent. */
  readonly diagnostics: readonly string[]
}

/** What the report publishes about the ontology of the workspace. */
export interface WorkspaceOntologyView extends OntologyValidity {
  readonly concepts: readonly OntologyConcept[]
  readonly dependsOn: readonly OntologyDependency[]
}

/** What the reader knows: the published view and the index the lookups use. */
export interface WorkspaceOntology extends WorkspaceOntologyView {
  /** The index of the lookups — the reader keeps it, the report does not publish it. */
  readonly index: OntologyIndex
}

/** The answer of a query in the ontology: the concepts, the requirements and the links. */
export interface OntologyQuery {
  readonly concepts: readonly OntologyConcept[]
  readonly requirements: readonly RequirementRef[]
  readonly dependsOn: readonly OntologyEdge[]
}

/** The place of the ontology file of a workspace. */
export const ontologyPath = (root: string): string => join(root, ".reqcoon", "ontology.json")

/**
 * Read the ontology of the workspace and say whether it is absent, invalid or valid.
 *
 * The reader never throws: an ontology that cannot be read is a fact about the workspace,
 * and the caller decides what to do with it — the command line refuses, the report
 * publishes the state and the diagnostics.
 */
export function readWorkspaceOntology(root: string): WorkspaceOntology {
  const path = ontologyPath(root)
  if (!existsSync(path)) return { state: "absent", diagnostics: [], concepts: [], dependsOn: [], index: emptyIndex() }

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, "utf8"))
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return invalidOntology(["root: not a JSON document: " + reason])
  }

  const validation = validateOntology(raw, workspaceReferences(root))
  if (!validation.valid) return invalidOntology(validation.diagnostics)
  const { index } = validation
  return {
    state: "valid",
    diagnostics: [],
    concepts: [...index.concepts.values()],
    dependsOn: dependenciesOf(index),
    index,
  }
}

/** The published view of the ontology — the reader's answer without its index. */
export const ontologyView = (ontology: WorkspaceOntology): WorkspaceOntologyView => ({
  state: ontology.state,
  diagnostics: ontology.diagnostics,
  concepts: ontology.concepts,
  dependsOn: ontology.dependsOn,
})

/**
 * The concept a query names, if the ontology knows one.
 *
 * The names of a valid ontology are unambiguous, so the first match is the match.
 */
export function ontologyConcept(view: WorkspaceOntologyView, query: string): OntologyConcept | undefined {
  const key = normalizeOntologyName(query)
  if (!key) return undefined
  return view.concepts.find(
    (concept) =>
      normalizeOntologyName(concept.id) === key ||
      normalizeOntologyName(concept.label) === key ||
      (concept.aliases ?? []).some((alias) => normalizeOntologyName(alias) === key),
  )
}

/**
 * The direct dependencies and dependents of a requirement, within the visible projects.
 *
 * The scope decides what a client sees: an edge whose other end lives outside the scope
 * stays out of the answer.
 */
export function ontologyNeighbors(
  view: WorkspaceOntologyView,
  id: string,
  visible: ReadonlySet<string>,
): {
  authorityFor?: readonly OntologyAuthorityRef[]
  dependsOn?: readonly OntologyNeighborRef[]
  requiredBy?: readonly OntologyNeighborRef[]
} {
  const authorityFor: OntologyAuthorityRef[] = view.concepts
    .filter((concept) => concept.authority === id)
    .map((concept) => ({ id: concept.id, label: concept.label }))
  const dependsOn: OntologyNeighborRef[] = []
  const requiredBy: OntologyNeighborRef[] = []
  for (const edge of view.dependsOn) {
    if (edge.consumer !== id && edge.provider !== id) continue
    const other: OntologyNeighborRef =
      edge.consumer === id
        ? { id: edge.provider, project: edge.providerProject, ...(edge.contract ? { contract: edge.contract } : {}) }
        : { id: edge.consumer, project: edge.consumerProject, ...(edge.contract ? { contract: edge.contract } : {}) }
    if (!visible.has(other.project)) continue
    if (edge.consumer === id) dependsOn.push(other)
    else requiredBy.push(other)
  }
  return {
    ...(authorityFor.length && { authorityFor }),
    ...(dependsOn.length && { dependsOn }),
    ...(requiredBy.length && { requiredBy }),
  }
}

/**
 * The warning about the ontology of a workspace — what is wrong and the way out.
 *
 * A missing ontology is no warning: the keyword search works without it. A broken one is
 * a warning, because the answers are thinner than they look.
 */
export const ontologyWarning = (view: OntologyValidity): string | undefined => {
  if (view.state !== "invalid") return undefined
  return (
    "Ontology invalid: " + view.diagnostics.join("; ") +
    ". Run reqcoon ontology --check in the workspace."
  )
}

/**
 * The answer of a query in the ontology of a workspace.
 *
 * The legacy entry point of the reader: it throws when the ontology cannot be trusted, so
 * that a caller that asks for a graph gets a refusal instead of half a graph.
 */
export function workspaceOntology(root: string, query = ""): OntologyQuery {
  const ontology = readWorkspaceOntology(root)
  if (ontology.state !== "valid") throw new Error("Ontology: " + ontologyRefusal(root, ontology))
  return queryOntology(ontology.index, query)
}

/** The refusal of an ontology that cannot be trusted: what is wrong and the way out. */
export function ontologyRefusal(root: string, ontology: WorkspaceOntology): string {
  if (ontology.state === "absent") return "no ontology file at " + ontologyPath(root)
  return "the file is invalid:\n" + ontology.diagnostics.map(diagnostic => "  " + diagnostic).join("\n")
}

/**
 * The answer of a query in a valid ontology: the concepts it names, the requirements
 * behind them and the direct links between them.
 */
export function queryOntology(index: OntologyIndex, query = ""): OntologyQuery {
  const key = normalizeOntologyName(query)
  const nodeId = key.toUpperCase()
  if (key && !index.names.has(key) && !index.referenced.has(nodeId)) {
    throw new Error("unknown term or linked SRQ " + query)
  }
  const concepts = [...index.concepts.values()].filter(
    (concept) =>
      !key ||
      index.names.get(key) === concept.id ||
      concept.srqs.includes(nodeId) ||
      (concept.ucs ?? []).includes(nodeId) ||
      (concept.visions ?? []).includes(nodeId) ||
      (concept.prqs ?? []).includes(nodeId),
  )
  const ids = new Set<string>(index.referenced.has(nodeId) && nodeId.startsWith("SRQ-") ? [nodeId] : [])
  for (const concept of concepts) {
    for (const id of concept.srqs) ids.add(id)
  }
  const dependsOn = index.edges.filter((edge) => !key || ids.has(edge.consumer) || ids.has(edge.provider))
  for (const edge of dependsOn) {
    ids.add(edge.consumer)
    ids.add(edge.provider)
  }
  const requirements = [...index.known.values()].filter(
    (ref): ref is RequirementRef => ref !== null && ids.has(ref.id),
  )
  return { concepts, requirements, dependsOn }
}

/** The requirements the ontology may link to: the ones the registered projects declare. */
function workspaceReferences(root: string): OntologyReferences {
  const srqs = new Map<string, RequirementRef | null>()
  const visions = new Map<string, RequirementRef | null>()
  const prqs = new Map<string, RequirementRef | null>()
  const ucs = new Map<string, RequirementRef | null>()
  const srqServes = new Map<string, readonly string[]>()
  const projects = new Set<string>()
  for (const manifestPath of discoverWorkspaceManifests(root)) {
    const project = loadSystemManifest(manifestPath)
    projects.add(project.id)
    for (const row of readSrqDir(project.paths.requirements, project.rootDir)) {
      const had = srqs.has(row.id)
      addReference(srqs, { id: row.id, project: project.id })
      if (had) srqServes.delete(row.id)
      else srqServes.set(row.id, row.serves)
    }
    for (const id of readVisionDir(project.paths.vision, project.rootDir).items.keys()) {
      addReference(visions, { id, project: project.id })
    }
    for (const id of readArtefactDir(project.paths.intent, "PRQ", project.rootDir).items.keys()) {
      addReference(prqs, { id, project: project.id })
    }
    for (const id of readArtefactDir(project.paths.useCases, "UC", project.rootDir).items.keys()) {
      addReference(ucs, { id, project: project.id })
    }
  }
  return { srqs, visions, prqs, ucs, srqServes, projects }
}

/**
 * Add a requirement to the references.
 *
 * An id that two projects hold is ambiguous, and an ambiguous id is no reference at all.
 */
function addReference(references: Map<string, RequirementRef | null>, ref: RequirementRef): void {
  references.set(ref.id, references.has(ref.id) ? null : ref)
}

/** The dependencies of a valid ontology, each with the project of both of its ends. */
function dependenciesOf(index: OntologyIndex): OntologyDependency[] {
  return index.edges.map((edge) => ({
    consumer: edge.consumer,
    consumerProject: index.known.get(edge.consumer)!.project,
    provider: edge.provider,
    providerProject: index.known.get(edge.provider)!.project,
    ...(edge.contract ? { contract: edge.contract } : {}),
  }))
}

/** The answer for a workspace without an ontology file. */
function emptyIndex(): OntologyIndex {
  return { names: new Map(), concepts: new Map(), known: new Map(), referenced: new Set(), edges: [] }
}

/** The answer for a workspace whose ontology file cannot be trusted. */
function invalidOntology(diagnostics: readonly string[]): WorkspaceOntology {
  return { state: "invalid", diagnostics, concepts: [], dependsOn: [], index: emptyIndex() }
}
