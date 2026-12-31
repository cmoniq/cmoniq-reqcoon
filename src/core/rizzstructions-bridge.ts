import { existsSync, readFileSync } from "node:fs"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { connectFrom } from "@cmoniq/cmoniq-logging"
import { loadWorkspaceRizzstructionsConfig } from "./manifest.js"
import type {
  DomainInstructionSetReport,
  InstructionScopeReport,
  InstructionSkillEntry,
  ProjectInstructionSetReport,
  SystemAlignmentReport,
  SystemManifest,
  WorkspaceGeneralInstructionsReport,
  WorkspaceInstructionsReport,
  WorkspaceRizzstructionsConfig,
} from "./types.js"

/**
 * Read-only view on the project handbooks of `rizzstructions`.
 *
 * The bridge never writes: it reads the registry (`targets.json`) and checks that every
 * declared rules file and skill exists on disk. A workspace that does not declare the
 * `[rizzstructions]` section is not connected at all, and the bridge returns `undefined`.
 */

/** The registry is edited by hand, so every field is read defensively. */
interface RawScopeSpec {
  readonly name?: unknown
  readonly rules?: unknown
  readonly skills?: unknown
  readonly conditionalInstructions?: unknown
  readonly mcpServers?: unknown
}

interface RawTargetSpec {
  readonly rules?: unknown
  readonly skills?: unknown
  readonly conditionalInstructions?: unknown
  readonly mcpServers?: unknown
  readonly domains?: unknown
  readonly scopes?: {
    readonly develop?: RawScopeSpec
    readonly use?: RawScopeSpec
  }
}

/** One domain of the registry, read defensively. */
interface RawDomainSpec {
  readonly description?: unknown
  readonly rules?: unknown
  readonly skills?: unknown
  readonly conditionalInstructions?: unknown
}

/** The always-on layer of the registry, read defensively. */
interface RawGeneralSpec {
  readonly description?: unknown
  readonly alwaysSkills?: unknown
  readonly reminders?: readonly { readonly enabled?: unknown }[]
}

interface RegistryFile {
  readonly general?: RawGeneralSpec
  readonly targets?: Record<string, RawTargetSpec>
  readonly domains?: Record<string, RawDomainSpec>
}

/** One scope after the flat/scope fields have been resolved. */
interface NormalizedScope {
  readonly name?: string
  readonly rules?: string
  readonly skills: readonly string[]
  readonly instructionCount: number
  readonly mcpServerCount: number
}

/**
 * The scope report with the name of the scope.
 *
 * The name is how a named scope is addressed (`use <set> <name>`), so the card that shows
 * the scope must show it — the name is part of the scope, not of the card.
 */
export interface NamedInstructionScopeReport extends InstructionScopeReport {
  readonly name?: string
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined
}

function asStringArray(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []
}

function countEntries(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function dedupe(items: readonly string[]): string[] {
  return [...new Set(items)]
}

/**
 * Resolve the `develop` and `use` scopes of a project handbook.
 *
 * Mirrors the rules of `rizzstructions`: a target without `scopes` is the legacy form
 * whose flat fields are its `develop` scope; a `scopes.develop` replaces the flat fields
 * one by one; a `scopes.use` exists only when the target declares it.
 */
function normalizeScopes(spec: RawTargetSpec): { develop: NormalizedScope; use?: NormalizedScope } {
  const develop = spec.scopes?.develop
  const use = spec.scopes?.use

  const developSkills = dedupe([
    ...asStringArray(develop?.skills),
    // The flat skills only count when the scope does not name its own.
    ...(develop?.skills === undefined ? asStringArray(spec.skills) : []),
  ])

  const developRules = asString(develop?.rules ?? spec.rules)
  const developName = asString(develop?.name)
  const normalizedDevelop: NormalizedScope = {
    ...(developName ? { name: developName } : {}),
    ...(developRules ? { rules: developRules } : {}),
    skills: developSkills,
    instructionCount: countEntries(develop?.conditionalInstructions ?? spec.conditionalInstructions),
    mcpServerCount: countEntries(develop?.mcpServers ?? spec.mcpServers),
  }

  if (!use) return { develop: normalizedDevelop }

  const useRules = asString(use.rules)
  const useName = asString(use.name)
  return {
    develop: normalizedDevelop,
    use: {
      ...(useName ? { name: useName } : {}),
      ...(useRules ? { rules: useRules } : {}),
      skills: dedupe(asStringArray(use.skills)),
      instructionCount: countEntries(use.conditionalInstructions),
      mcpServerCount: countEntries(use.mcpServers),
    },
  }
}

/** Workspace-relative path with forward slashes — the one base every report path uses. */
function toWorkspacePath(workspaceRoot: string, absolutePath: string): string {
  return relative(workspaceRoot, absolutePath).replace(/\\/g, "/")
}

/**
 * A skill lives either in the project handbook that owns it or in the shared `skills/` folder.
 * The project handbook-specific path wins when both exist.
 */
function findSkillFile(configDir: string, targetId: string, skillId: string): { path: string; exists: boolean } {
  const scoped = join("targets", targetId, "skills", skillId, "SKILL.md")
  const shared = join("skills", skillId, "SKILL.md")
  if (existsSync(join(configDir, scoped))) return { path: scoped, exists: true }
  if (existsSync(join(configDir, shared))) return { path: shared, exists: true }
  return { path: scoped, exists: false }
}

function findRulesFile(configDir: string, rulesPath: string): { path: string; exists: boolean } {
  const absolute = isAbsolute(rulesPath) ? rulesPath : join(configDir, rulesPath)
  return { path: absolute, exists: existsSync(absolute) }
}

function buildScopeReport(
  scope: "develop" | "use",
  normalized: NormalizedScope,
  configDir: string,
  targetId: string,
  workspaceRoot: string,
  missingFiles: string[],
): NamedInstructionScopeReport {
  const skills: InstructionSkillEntry[] = normalized.skills.map((skillId) => {
    const found = findSkillFile(configDir, targetId, skillId)
    const path = toWorkspacePath(workspaceRoot, join(configDir, found.path))
    if (!found.exists) missingFiles.push(path)
    return { id: skillId, path, exists: found.exists }
  })

  let rulesPath: string | undefined
  let rulesExists: boolean | undefined
  if (normalized.rules) {
    const found = findRulesFile(configDir, normalized.rules)
    rulesPath = toWorkspacePath(workspaceRoot, found.path)
    rulesExists = found.exists
    if (!found.exists) missingFiles.push(rulesPath)
  }

  return {
    scope,
    ...(normalized.name ? { name: normalized.name } : {}),
    ...(rulesPath !== undefined ? { rulesPath } : {}),
    ...(rulesExists !== undefined ? { rulesExists } : {}),
    skills,
    instructionCount: normalized.instructionCount,
    mcpServerCount: normalized.mcpServerCount,
  }
}

/**
 * Read the project handbook that belongs to a project.
 *
 * Returns `undefined` when the workspace declares no `[rizzstructions]` section — the
 * whole surface stays switched off then, and nothing about Reqcoon changes.
 */
export function loadProjectInstructionSet(
  workspaceRoot: string,
  manifest: SystemManifest,
): ProjectInstructionSetReport | undefined {
  const workspaceConfig = loadWorkspaceRizzstructionsConfig(workspaceRoot)
  if (!workspaceConfig) return undefined
  return readInstructionSet(workspaceConfig, workspaceRoot, manifest)
}

function readInstructionSet(
  workspaceConfig: WorkspaceRizzstructionsConfig,
  workspaceRoot: string,
  manifest: SystemManifest,
): ProjectInstructionSetReport {
  const targetId = manifest.rizzstructions?.target ?? manifest.id
  const targetsFile = resolve(workspaceRoot, workspaceConfig.targetsFile)
  const configDir = dirname(targetsFile)

  let registry: RegistryFile
  try {
    connectFrom("rizzstructions", "file")
    registry = JSON.parse(readFileSync(targetsFile, "utf8")) as RegistryFile
  } catch {
    return { targetId, linked: false, missingFiles: [workspaceConfig.targetsFile] }
  }

  const uiUrl = workspaceConfig.uiUrl
    ? `${workspaceConfig.uiUrl.replace(/\/$/, "")}/#target=${encodeURIComponent(targetId)}`
    : undefined

  const spec = registry.targets?.[targetId]
  if (!spec) {
    return {
      targetId,
      linked: false,
      ...(uiUrl ? { uiUrl } : {}),
      missingFiles: [],
    }
  }

  const scopes = normalizeScopes(spec)
  const missingFiles: string[] = []
  const develop = buildScopeReport("develop", scopes.develop, configDir, targetId, workspaceRoot, missingFiles)
  const use = scopes.use
    ? buildScopeReport("use", scopes.use, configDir, targetId, workspaceRoot, missingFiles)
    : undefined
  const domains = dedupe(asStringArray(spec.domains))

  return {
    targetId,
    linked: true,
    ...(uiUrl ? { uiUrl } : {}),
    develop,
    ...(use ? { use } : {}),
    ...(domains.length ? { domains } : {}),
    missingFiles,
  }
}

/**
 * The instructions of the workspace itself: the always-on layer and the domains.
 *
 * Returns `undefined` when the workspace declares no `[rizzstructions]` section — the
 * surface stays switched off then, and a standalone Reqcoon knows nothing of it.
 *
 * The bridge only reads. `rizzstructions` owns the registry; Reqcoon never writes it.
 */
export function loadWorkspaceInstructions(
  workspaceRoot: string,
  systems: readonly SystemAlignmentReport[],
): WorkspaceInstructionsReport | undefined {
  const workspaceConfig = loadWorkspaceRizzstructionsConfig(workspaceRoot)
  if (!workspaceConfig) return undefined

  const targetsFile = resolve(workspaceRoot, workspaceConfig.targetsFile)
  const configDir = dirname(targetsFile)

  let registry: RegistryFile
  try {
    connectFrom("rizzstructions", "file")
    registry = JSON.parse(readFileSync(targetsFile, "utf8")) as RegistryFile
  } catch {
    return undefined
  }

  const uiBase = workspaceConfig.uiUrl?.replace(/\/$/, "")
  const general = readGeneralLayer(registry.general, configDir, workspaceRoot)

  const domains: DomainInstructionSetReport[] = []
  for (const [id, spec] of Object.entries(registry.domains ?? {})) {
    domains.push(readDomain(id, spec, { configDir, workspaceRoot, uiBase, systems }))
  }

  return {
    ...(uiBase ? { uiUrl: uiBase } : {}),
    ...(general ? { general } : {}),
    domains,
  }
}

/** The always-on layer: the skills every session starts with and the reminders it carries. */
function readGeneralLayer(
  general: RawGeneralSpec | undefined,
  configDir: string,
  workspaceRoot: string,
): WorkspaceGeneralInstructionsReport | undefined {
  if (!general) return undefined

  const alwaysSkills: InstructionSkillEntry[] = asStringArray(general.alwaysSkills).map((skillId) => {
    const relativePath = join("skills", skillId, "SKILL.md")
    const exists = existsSync(join(configDir, relativePath))
    return {
      id: skillId,
      path: toWorkspacePath(workspaceRoot, join(configDir, relativePath)),
      exists,
    }
  })

  const reminders = Array.isArray(general.reminders) ? general.reminders : []
  const description = asString(general.description)

  return {
    ...(description ? { description } : {}),
    alwaysSkills,
    reminderCount: reminders.length,
    enabledReminderCount: reminders.filter((reminder) => reminder?.enabled !== false).length,
  }
}

/** One domain: its rules, its skills and the projects that bring it along. */
function readDomain(
  id: string,
  spec: RawDomainSpec,
  context: {
    configDir: string
    workspaceRoot: string
    uiBase?: string
    systems: readonly SystemAlignmentReport[]
  },
): DomainInstructionSetReport {
  const missingFiles: string[] = []
  const description = asString(spec.description)

  let rulesPath: string | undefined
  let rulesExists: boolean | undefined
  const rules = asString(spec.rules)
  if (rules) {
    const found = findRulesFile(context.configDir, rules)
    rulesPath = toWorkspacePath(context.workspaceRoot, found.path)
    rulesExists = found.exists
    if (!found.exists) missingFiles.push(rulesPath)
  }

  const skills: InstructionSkillEntry[] = asStringArray(spec.skills).map((skillId) => {
    const scoped = join("domains", id, "skills", skillId, "SKILL.md")
    const shared = join("skills", skillId, "SKILL.md")
    const relativePath = existsSync(join(context.configDir, scoped)) ? scoped : shared
    const exists = existsSync(join(context.configDir, relativePath))
    const path = toWorkspacePath(context.workspaceRoot, join(context.configDir, relativePath))
    if (!exists) missingFiles.push(path)
    return { id: skillId, path, exists }
  })

  const usedByProjects = context.systems
    .filter((system) => system.instructionSet?.domains?.includes(id))
    .map((system) => system.id)
    .sort()

  return {
    id,
    ...(description ? { description } : {}),
    ...(context.uiBase ? { uiUrl: `${context.uiBase}/#domain=${encodeURIComponent(id)}` } : {}),
    ...(rulesPath !== undefined ? { rulesPath } : {}),
    ...(rulesExists !== undefined ? { rulesExists } : {}),
    skills,
    instructionCount: countEntries(spec.conditionalInstructions),
    usedByProjects,
    missingFiles,
  }
}
