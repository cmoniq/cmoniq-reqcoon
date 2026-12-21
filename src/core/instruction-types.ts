/**
 * The project handbook of `rizzstructions` as the report shows it.
 *
 * The types live in a module of their own, because the types of the cockpit are many and
 * a file of them grows; `types.ts` re-exports them, so that every module that reads the
 * types of the cockpit keeps one import.
 */

/** One skill of an instruction scope and whether its `SKILL.md` exists on disk. */
export interface InstructionSkillEntry {
  readonly id: string
  /** Workspace-relative path of the skill file. */
  readonly path: string
  readonly exists: boolean
}

/** What one instruction scope (`develop` or `use`) of a project handbook contains on disk. */
export interface InstructionScopeReport {
  readonly scope: "develop" | "use"
  /** Workspace-relative path of the rules file of this scope, if it declares one. */
  readonly rulesPath?: string
  readonly rulesExists?: boolean
  readonly skills: readonly InstructionSkillEntry[]
  readonly instructionCount: number
  readonly mcpServerCount: number
}

/**
 * The project handbook of `rizzstructions` that belongs to one project.
 *
 * `linked` is false when the project names a project handbook that the registry does not hold;
 * `missingFiles` then lists the declared files that are not on disk.
 */
export interface ProjectInstructionSetReport {
  readonly targetId: string
  readonly linked: boolean
  /** Deep link into the Rizzstructions studio, when the workspace configures one. */
  readonly uiUrl?: string
  readonly develop?: InstructionScopeReport
  readonly use?: InstructionScopeReport
  /** The ids of the domains this project handbook brings along while it is worked on. */
  readonly domains?: readonly string[]
  /** Workspace-relative paths of the declared files that do not exist. */
  readonly missingFiles: readonly string[]
}

/**
 * The always-on layer of the workspace: the general rules and the skills every session
 * starts with.
 */
export interface WorkspaceGeneralInstructionsReport {
  readonly description?: string
  /** The skills of the general layer and whether their file exists on disk. */
  readonly alwaysSkills: readonly InstructionSkillEntry[]
  /** How many reminders the general layer holds. */
  readonly reminderCount: number
  /** How many of those reminders are enabled. */
  readonly enabledReminderCount: number
}

/**
 * One domain of the workspace: an overlay that crosses the projects.
 *
 * A domain is not a project — it is never listed among the systems of the workspace. It
 * sits beside them and is used by the projects that name it.
 */
export interface DomainInstructionSetReport {
  readonly id: string
  readonly description?: string
  /** Deep link into the Rizzstructions studio, when the workspace configures one. */
  readonly uiUrl?: string
  readonly rulesPath?: string
  readonly rulesExists?: boolean
  readonly skills: readonly InstructionSkillEntry[]
  readonly instructionCount: number
  /** The ids of the projects that bring this domain along. */
  readonly usedByProjects: readonly string[]
  /** Workspace-relative paths of the declared files that do not exist. */
  readonly missingFiles: readonly string[]
}

/** The instructions of the workspace itself: the always-on layer and the domains. */
export interface WorkspaceInstructionsReport {
  readonly uiUrl?: string
  readonly general?: WorkspaceGeneralInstructionsReport
  readonly domains: readonly DomainInstructionSetReport[]
}
