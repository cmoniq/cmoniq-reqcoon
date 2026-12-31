/**
 * Reqcoon-owned requirement-identification and stale-citation guidance policy
 * (`SRQ-REQ-081`, `SRQ-RIZ-075`).
 *
 * Evaluates whether the agent needs a project-scoped lookup hint, a fresh requirement-context
 * citation block with workspace ontology concepts (and words to avoid), or a stale-citation
 * re-check prompt — respecting Reqcoon's registry enablement and Rattorney's `requests` /
 * `reqcoonLookup` switches at the existing boundary.
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import {
  cmoniqToolsPath,
  isPlainObject,
  readCmoniqToolsRegistry,
  type CmoniqToolEntry,
} from "@cmoniq/cmoniq-config"
import { boundedFactLines, truncateUtf8 } from "./chain-propagation-policy.js"

/** Relative path of the workspace ontology file. */
export const REQUIREMENT_ONTOLOGY_FILE = join(".reqcoon", "ontology.json")

/** One ontology concept rendered with a fresh requirement context. */
export interface RequirementOntologyConcept {
  readonly id: string
  readonly label: string
  readonly definition?: string
  readonly avoid?: readonly string[]
}

/**
 * The requirement context of the claimed task, as published by Rattorney (`SRQ-RIZ-075`).
 */
export interface ContractRequirementContext {
  readonly governing: readonly { readonly id: string; readonly textHash?: string }[]
  readonly concepts: readonly string[]
  readonly fresh: boolean
  readonly changed: readonly string[]
  readonly source: string
}

/**
 * Workspace requirement facts carried on the `contract` state snapshot.
 */
export interface ContractRequirementFacts {
  readonly registered: boolean
  readonly searched: boolean
  readonly projects: readonly string[]
  readonly claimedTask?: { readonly id: string; readonly project?: string }
  readonly context?: ContractRequirementContext
}

/** Part of the `contract` snapshot evaluated by requirement-identification guidance. */
export interface RequirementOpeningSnapshot {
  readonly phase: string
  readonly isChatOnly: boolean
  readonly requirements?: ContractRequirementFacts
}

/** Evaluated requirement-identification guidance ready for contribution publication. */
export interface EvaluatedRequirementIdentification {
  readonly text: string
  readonly lines: readonly string[]
  readonly briefText: string
  readonly nudgeText: string
  readonly projects: readonly string[]
  readonly summary: string
}

function readRegistryTool(name: string, env: NodeJS.ProcessEnv): CmoniqToolEntry | undefined {
  try {
    return readCmoniqToolsRegistry(cmoniqToolsPath(env)).tools[name]
  } catch {
    return undefined
  }
}

/** Whether a Cmoniq tool is registered and enabled in `cmoniq-tools.json`. */
export function isRegisteredToolEnabled(name: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const entry = readRegistryTool(name, env)
  return entry !== undefined && entry.enabled !== false
}

/** Read and shallow-merge JSON config files named by a tool entry (fail-open on missing/broken files). */
function readRegisteredToolConfig(name: string, env: NodeJS.ProcessEnv): Record<string, unknown> {
  const entry = readRegistryTool(name, env)
  const files = Array.isArray(entry?.configFiles) ? entry.configFiles : []
  const merged: Record<string, unknown> = {}
  for (const file of files) {
    if (typeof file !== "string" || !file.trim()) continue
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown
      if (isPlainObject(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (isPlainObject(v) && isPlainObject(merged[k])) {
            merged[k] = { ...(merged[k] as Record<string, unknown>), ...v }
          } else {
            merged[k] = v
          }
        }
      }
    } catch {
      // Unreadable config file changes nothing (fail-open).
    }
  }
  return merged
}

/**
 * Whether requirement-identification guidance is enabled on this machine (`SRQ-REQ-081`).
 *
 * Requires both `reqcoon` and `rattorney` to be registered and enabled in `cmoniq-tools.json`,
 * and respects Rattorney's `features.requests` and `features.reqcoonLookup` switches.
 */
export function isRequirementLookupEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (!isRegisteredToolEnabled("reqcoon", env)) return false
  if (!isRegisteredToolEnabled("rattorney", env)) return false
  const rattorneyConfig = readRegisteredToolConfig("rattorney", env)
  const features = isPlainObject(rattorneyConfig["features"]) ? rattorneyConfig["features"] : {}
  if (features["requests"] === false) return false
  if (features["reqcoonLookup"] === false) return false
  return true
}

/**
 * Read ontology concepts from `.reqcoon/ontology.json` defensively (never throws on missing or
 * unreadable files so broken ontology files never disrupt a session).
 */
export function readRequirementOntologyConcepts(
  workspaceRoot: string | undefined,
): readonly RequirementOntologyConcept[] {
  if (!workspaceRoot) return []
  const path = join(workspaceRoot, REQUIREMENT_ONTOLOGY_FILE)
  if (!existsSync(path)) return []
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { concepts?: unknown }
    if (!Array.isArray(parsed.concepts)) return []
    const out: RequirementOntologyConcept[] = []
    for (const raw of parsed.concepts) {
      if (!raw || typeof raw !== "object") continue
      const entry = raw as Record<string, unknown>
      const id = typeof entry.id === "string" ? entry.id.trim() : ""
      if (!id) continue
      const label = typeof entry.label === "string" && entry.label.trim() ? entry.label.trim() : id
      const avoid = Array.isArray(entry.avoid)
        ? entry.avoid.filter((w): w is string => typeof w === "string" && w.trim() !== "")
        : []
      out.push({
        id,
        label,
        ...(typeof entry.definition === "string" && entry.definition.trim()
          ? { definition: entry.definition.trim() }
          : {}),
        ...(avoid.length > 0 ? { avoid } : {}),
      })
    }
    return out
  } catch {
    return []
  }
}

function conceptLine(concept: RequirementOntologyConcept): string {
  const definition = concept.definition ?? "the ontology holds no definition for this concept"
  const avoid = concept.avoid ?? []
  if (avoid.length === 0) return definition
  const words = avoid.map((word) => `"${word}"`).join(", ")
  return `${definition} Words to avoid: ${words}.`
}

function searchLines(facts: ContractRequirementFacts): string[] {
  const targetProject = facts.claimedTask?.project?.trim()
  const projectLine = targetProject
    ? `- Search the requirements of project \`${targetProject}\` with \`reqcoon search --project ${targetProject} [--path <file>] <query>\`.`
    : `- The requirements of this workspace live in reqcoon - the projects: ${facts.projects.length > 0 ? facts.projects.join(", ") : "(the projects of this workspace)"}.`
  const searched = facts.searched
    ? "A lookup already ran in this turn - name the requirements that govern the work, not every hit."
    : "The claimed task of this session has no requirement context yet."
  return [
    "Requirement identification (before the reading is recorded):",
    `- ${searched}`,
    projectLine,
    ...(targetProject
      ? []
      : ['- 1. Use `reqcoon search --project <id> [--path <file>] <query>` with short keywords or an exact concept or alias.']),
    "- Inspect candidates with `reqcoon show <ID> --chain --tests` for full wording and evidence.",
    '- Record the governing IDs in `requests[].requirements` as a flat array, for example ["SRQ-RAT-002"].',
    "- Cite only what governs the work - never every hit of the search. Leave the list empty only if no requirement applies.",
  ]
}

function staleContextLines(
  facts: ContractRequirementFacts,
  context: ContractRequirementContext,
): string[] {
  const changed = context.changed
  const targetProject = facts.claimedTask?.project?.trim()
  return [
    "Requirement identification (before the reading is recorded):",
    ...(changed.length > 0
      ? [
          `- The requirement context of the claimed task of this session is not fresh - these requirements changed since the context was taken: ${changed.join(", ")}.`,
          "- Show each changed requirement again with `reqcoon show <ID> --chain --tests` before you cite it or edit tracked files.",
        ]
      : [
          "- The requirement context of the claimed task of this session is not fresh.",
          targetProject
            ? `- Re-check project \`${targetProject}\` with \`reqcoon search --project ${targetProject} <query>\`.`
            : "- Re-check governing requirements with `reqcoon search --project <id> <query>`.",
        ]),
    "- Record the governing IDs in `requests[].requirements` as a flat array.",
  ]
}

function freshContextLines(
  context: ContractRequirementContext,
  concepts: readonly RequirementOntologyConcept[],
): string[] {
  const governing = context.governing.map((entry) => entry.id)
  const known = context.concepts
    .map((id) => concepts.find((c) => c.id === id.trim()))
    .filter((concept): concept is RequirementOntologyConcept => concept !== undefined)
  return [
    "Requirement identification (before the reading is recorded):",
    "- The claimed task of this session holds a fresh requirement context - the requirements that govern the work are known, and no search is needed.",
    ...(governing.length > 0
      ? [`- The governing requirements: ${governing.join(", ")}.`]
      : ["- The requirement context names no requirement - no requirement governs the work."]),
    ...(known.length > 0 ? ["- The ontology concepts of the context:"] : []),
    ...known.map((concept) => `  - ${concept.id} (${concept.label}): ${conceptLine(concept)}`),
    "- Record the governing IDs in `requests[].requirements` as a flat array - the context names them, and the search would only add noise.",
  ]
}

/** Pure renderer of requirement-identification guidance text (returns `undefined` when silent). */
export function renderRequirementIdentification(
  snapshot: RequirementOpeningSnapshot | undefined,
  concepts: readonly RequirementOntologyConcept[] = [],
): string | undefined {
  const lines = renderRequirementIdentificationLines(snapshot, concepts)
  return lines ? lines.join("\n") : undefined
}

function renderRequirementIdentificationLines(
  snapshot: RequirementOpeningSnapshot | undefined,
  concepts: readonly RequirementOntologyConcept[],
): string[] | undefined {
  if (!snapshot) return undefined
  const facts = snapshot.requirements
  if (!facts || !facts.registered) return undefined
  if (snapshot.isChatOnly) return undefined
  if (snapshot.phase !== "reading") return undefined

  const context = facts.context
  if (context?.fresh) return freshContextLines(context, concepts)
  if (context) return staleContextLines(facts, context)
  if (!facts.claimedTask) return undefined
  return searchLines(facts)
}

/**
 * Evaluate requirement-identification guidance for one session snapshot, respecting registry
 * and Rattorney toggle switches (`SRQ-REQ-081`, `SRQ-RIZ-075`).
 */
export function evaluateRequirementIdentification(options: {
  readonly snapshot: RequirementOpeningSnapshot | undefined
  readonly workspaceRoot?: string
  readonly env?: NodeJS.ProcessEnv
  /** Bypass registry/toggle checks when caller already gated externally (tests). */
  readonly skipToggleCheck?: boolean
}): EvaluatedRequirementIdentification | undefined {
  if (!options.skipToggleCheck && !isRequirementLookupEnabled(options.env)) return undefined
  const concepts = readRequirementOntologyConcepts(options.workspaceRoot)
  const rawLines = renderRequirementIdentificationLines(options.snapshot, concepts)
  if (!rawLines || rawLines.length === 0) return undefined

  const lines = boundedFactLines(rawLines)
  const target = options.snapshot?.requirements?.claimedTask?.project?.trim()
  const projects = target ? [target] : [...(options.snapshot?.requirements?.projects ?? [])]
  const label = projects.join(", ") || "active project(s)"
  const briefText = truncateUtf8(
    `Identify governing requirements for ${label} before recording the request reading.`,
    440,
  )
  const nudgeText = truncateUtf8(
    `Name governing requirements (${projects.join(", ") || "workspace"}) before proceeding.`,
    440,
  )
  return {
    text: lines.join("\n"),
    lines,
    briefText,
    nudgeText,
    projects,
    summary: `Requirement identification (projects: ${projects.join(", ") || "none"}).`,
  }
}
