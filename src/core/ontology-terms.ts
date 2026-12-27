/**
 * Parity checks between local `## Terms` tables in `.specify/system-requirements/*.md`
 * and in-scope canonical concepts in `.reqcoon/ontology.json` (`SRQ-REQ-094`).
 */

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import type { AlignmentFinding } from "./findings.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import type { OntologyConcept, WorkspaceOntologyView } from "./ontology.js"
import { normalizeOntologyName } from "./ontology-validation.js"
import { splitRowCells } from "./parser.js"
import { extractTermsSection } from "./srq-terms.js"
import type { SystemManifest } from "./types.js"

/** One parsed row from a local `## Terms` Markdown table. */
export interface LocalTermRow {
  readonly term: string
  readonly meaning: string
}

/** One local `## Terms` row that shadows an in-scope workspace ontology concept. */
export interface ShadowedOntologyTerm {
  readonly projectId: string
  readonly file: string
  readonly workspaceFile: string
  readonly term: string
  readonly conceptId: string
  readonly conceptLabel: string
  readonly wording: "matches" | "diverges"
}

const SEPARATOR_CELL_RE = /^[-\s:]+$/

function cleanTermCell(raw: string): string {
  let current = raw.trim()
  while (current.length > 0) {
    if (current.startsWith("**") && current.endsWith("**") && current.length > 4) {
      const inner = current.slice(2, -2)
      if (!inner.includes("**")) {
        current = inner.trim()
        continue
      }
    }
    if (current.startsWith("`") && current.endsWith("`") && current.length > 2) {
      const inner = current.slice(1, -1)
      if (!inner.includes("`")) {
        current = inner.trim()
        continue
      }
    }
    if (current.startsWith("*") && current.endsWith("*") && !current.startsWith("**") && current.length > 2) {
      const inner = current.slice(1, -1)
      if (!inner.includes("*")) {
        current = inner.trim()
        continue
      }
    }
    break
  }
  return current
}

function normalizeDefinitionText(text: string): string {
  return text.trim().replace(/\s+/g, " ").replace(/\.$/, "").toLowerCase()
}

function isConceptInScope(concept: OntologyConcept, projectId: string): boolean {
  if (concept.scope === undefined || concept.scope === "workspace") return true
  return concept.scope.includes(projectId)
}

function inScopeConceptsByName(
  ontology: WorkspaceOntologyView,
  projectId: string,
): Map<string, OntologyConcept> {
  const index = new Map<string, OntologyConcept>()
  if (ontology.state !== "valid") return index
  for (const concept of ontology.concepts) {
    if (!isConceptInScope(concept, projectId)) continue
    for (const name of [concept.id, concept.label, ...(concept.aliases ?? [])]) {
      index.set(normalizeOntologyName(name), concept)
    }
  }
  return index
}

/**
 * Parse every `| Term | Meaning |` data row inside a Markdown file's `## Terms` section.
 */
export function parseLocalTermsRows(markdown: string): LocalTermRow[] {
  const section = extractTermsSection(markdown)
  if (!section) return []
  const rows: LocalTermRow[] = []

  for (const line of section.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("|")) continue
    const rawCells = splitRowCells(trimmed)
    if (rawCells[0] === "") rawCells.shift()
    if (rawCells[rawCells.length - 1] === "") rawCells.pop()
    const cells = rawCells.map((cell) => cell.trim())
    if (cells.length < 2) continue
    const first = cells[0]!
    if (!first || first.toLowerCase() === "term" || SEPARATOR_CELL_RE.test(first)) continue
    const term = cleanTermCell(first)
    if (!term) continue
    rows.push({ term, meaning: cells[1]! })
  }

  return rows
}

/**
 * Find every local `## Terms` row in a project's system-requirements files that shadows
 * an in-scope concept of a valid workspace ontology.
 */
export function findProjectShadowedOntologyTerms(
  manifest: Pick<SystemManifest, "id" | "rootDir" | "paths">,
  ontology: WorkspaceOntologyView,
  workspaceRoot?: string,
): ShadowedOntologyTerm[] {
  if (ontology.state !== "valid") return []
  const byName = inScopeConceptsByName(ontology, manifest.id)
  if (byName.size === 0) return []

  const hits: ShadowedOntologyTerm[] = []
  for (const dir of manifest.paths.requirements) {
    if (!existsSync(dir)) continue
    const files = readdirSync(dir)
      .filter((name) => name.endsWith(".md"))
      .sort()
    for (const name of files) {
      const full = join(dir, name)
      const text = readFileSync(full, "utf8")
      const file = relative(manifest.rootDir, full).replace(/\\/g, "/")
      const workspaceFile = workspaceRoot
        ? relative(workspaceRoot, full).replace(/\\/g, "/")
        : file
      for (const row of parseLocalTermsRows(text)) {
        const concept = byName.get(normalizeOntologyName(row.term))
        if (!concept) continue
        const wording =
          normalizeDefinitionText(row.meaning) === normalizeDefinitionText(concept.definition)
            ? "matches"
            : "diverges"
        hits.push({
          projectId: manifest.id,
          file,
          workspaceFile,
          term: row.term,
          conceptId: concept.id,
          conceptLabel: concept.label,
          wording,
        })
      }
    }
  }
  return hits
}

/**
 * Emit report-only `shadowed-ontology-term` alignment findings for one registered project.
 */
export function checkShadowedOntologyTerms(
  manifest: Pick<SystemManifest, "id" | "rootDir" | "paths">,
  ontology: WorkspaceOntologyView,
  workspaceRoot?: string,
): AlignmentFinding[] {
  return findProjectShadowedOntologyTerms(manifest, ontology, workspaceRoot).map((hit) => {
    const relation = hit.wording === "matches" ? "matches" : "diverges from"
    return {
      severity: "warning",
      kind: "shadowed-ontology-term",
      nodeId: hit.conceptId,
      path: hit.file,
      message: `${hit.file}: local ## Terms row "${hit.term}" shadows in-scope ontology concept "${hit.conceptId}" (local wording ${relation} ontology definition)`,
    }
  })
}

/**
 * Find every shadowed local `## Terms` row across all registered projects in a workspace.
 */
export function findWorkspaceShadowedOntologyTerms(
  workspaceRoot: string,
  ontology: WorkspaceOntologyView,
): ShadowedOntologyTerm[] {
  if (ontology.state !== "valid") return []
  const hits: ShadowedOntologyTerm[] = []
  for (const manifestPath of discoverWorkspaceManifests(workspaceRoot)) {
    const manifest = loadSystemManifest(manifestPath)
    hits.push(...findProjectShadowedOntologyTerms(manifest, ontology, workspaceRoot))
  }
  return hits
}

/**
 * Format the CLI refusal message for `reqcoon ontology --check` when shadowed local terms exist.
 */
export function formatShadowedOntologyTermsRefusal(hits: readonly ShadowedOntologyTerm[]): string {
  const lines = hits.map(
    (hit) =>
      `  ${hit.workspaceFile}: local term "${hit.term}" shadows ontology concept "${hit.conceptId}" (${hit.wording})`,
  )
  return `Ontology: ${hits.length} local ## Terms row(s) shadow in-scope workspace ontology concepts:\n${lines.join("\n")}`
}
