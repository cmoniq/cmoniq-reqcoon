/**
 * The steps of a workflow for an agent that starts one of its step commands (SRQ-REQ-098).
 *
 * The text comes word for word from the workflow files: the title, the steps that the workflow names
 * for the command, the steps of other workflows that these steps point to, and every recovery branch.
 */
import { join, relative } from "node:path"
import { executedCommandsOf } from "@cmoniq/cmoniq-ide-adapter"
import { discoverWorkspaceManifests, loadSystemManifest } from "../core/manifest.js"
import { parseWorkflowFile } from "../core/workflow-parser.js"
import { readStepReferences, readWorkflowMentions, stepCells } from "../core/workflow-step-commands.js"
import type { ParsedWorkflowSection, WorkflowStepReference } from "../core/workflow-types.js"

/** A line of a contribution may hold 512 bytes; the rest of a longer one goes on the next line. */
const MAX_LINE_BYTES = 480
/** A contribution takes at most 32 lines. */
const MAX_LINES = 32
/** Room for the lines within the 8192 bytes of a contribution, beside its brief and its nudge. */
const MAX_LINES_BYTES = 7000

/** A workflow section and its place, as `<path from the workspace root>:<line>`. */
export interface LocatedWorkflow {
  readonly section: ParsedWorkflowSection
  readonly place: string
}

/** The steps of one workflow that a command starts. */
export interface StartedWorkflow extends LocatedWorkflow {
  /** The step ids in the order of the workflow. */
  readonly steps: readonly string[]
}

/** The delivery text for the workflows that a command starts. */
export interface WorkflowStepsText {
  readonly lines: readonly string[]
  readonly briefText: string
  readonly nudgeText: string
}

/** Read every workflow that the project manifests of a workspace declare. A broken manifest declares none. */
export function loadWorkspaceWorkflows(workspaceRoot: string): LocatedWorkflow[] {
  return discoverWorkspaceManifests(workspaceRoot).flatMap((manifestPath) => {
    try {
      const { rootDir, paths } = loadSystemManifest(manifestPath)
      return paths.workflows.flatMap((file) =>
        parseWorkflowFile(rootDir, file).sections.map((section) => ({
          section,
          place: `${relative(workspaceRoot, join(rootDir, section.file))}:${section.startLine}`,
        })),
      )
    } catch {
      return []
    }
  })
}

/** What a tool call starts: the commands of its shell command, or the tool of an MCP server. */
export function startedActions(tool: string, command: string | undefined): string[] {
  if (command?.trim()) return [...executedCommandsOf(command)]
  return tool.startsWith("mcp__") ? [tool] : []
}

function startsStepCommand(action: string, stepCommand: string): boolean {
  return action === stepCommand || action.startsWith(`${stepCommand} `)
}

function stepsPointedTo({ section, steps }: StartedWorkflow): WorkflowStepReference[] {
  return section.steps
    .filter((row) => steps.includes(row.step))
    .flatMap((row) => readStepReferences(stepCells(row).join(" | ")))
    .filter((reference) => reference.workflow !== section.id)
}

/**
 * The workflows whose step commands an action starts.
 *
 * A workflow to which another started workflow points is left out, because its steps come with that one.
 */
export function findStartedWorkflows(
  workflows: readonly LocatedWorkflow[],
  actions: readonly string[],
): StartedWorkflow[] {
  const started = workflows.flatMap(({ section, place }): StartedWorkflow[] => {
    const named = new Set(
      section.stepCommands
        .filter((entry) => entry.commands.some((command) => actions.some((action) => startsStepCommand(action, command))))
        .flatMap((entry) => entry.steps),
    )
    const steps = section.steps.map((row) => row.step).filter((step) => named.has(step))
    return steps.length > 0 ? [{ section, place, steps }] : []
  })
  const pointedTo = new Set(started.flatMap(stepsPointedTo).map((reference) => reference.workflow))
  return started.filter(({ section }) => !pointedTo.has(section.id))
}

function stepLines(section: ParsedWorkflowSection, steps: ReadonlySet<string>): string[] {
  return section.steps
    .filter((row) => steps.has(row.step))
    .map((row) => `${row.step}. ${stepCells(row).join(" | ")}`)
}

function recoveryLines(section: ParsedWorkflowSection): string[] {
  return [`If something goes wrong (${section.id}):`, ...section.recoveryBranches.map((branch) => `- ${branch}`)]
}

function renderStartedWorkflow(
  started: StartedWorkflow,
  byId: ReadonlyMap<string, ParsedWorkflowSection>,
): string[] {
  const { section, steps } = started
  const pointed = new Map<string, Set<string>>()
  for (const reference of stepsPointedTo(started)) {
    pointed.set(reference.workflow, new Set([...(pointed.get(reference.workflow) ?? []), ...reference.steps]))
  }
  const pointedSteps = [...pointed].flatMap(([id, ids]) => {
    const target = byId.get(id)
    return target ? [`${id} — ${target.title}`, ...stepLines(target, ids)] : []
  })
  const pointedRecovery = [...new Set(section.recoveryBranches.flatMap(readWorkflowMentions))]
    .filter((id) => id !== section.id)
    .flatMap((id) => (byId.has(id) ? recoveryLines(byId.get(id)!) : []))
  return [
    `${section.id} — ${section.title}`,
    ...stepLines(section, new Set(steps)),
    ...pointedSteps,
    ...recoveryLines(section),
    ...pointedRecovery,
  ]
}

/** Break a line at its spaces, so that every word of it arrives. */
function wrapLine(line: string): string[] {
  const wrapped: string[] = []
  let current = ""
  for (const word of line.split(" ")) {
    const next = current ? `${current} ${word}` : word
    if (current && Buffer.byteLength(next, "utf8") > MAX_LINE_BYTES) {
      wrapped.push(current)
      current = word
    } else current = next
  }
  return [...wrapped, current]
}

/** Keep the lines within the room of a contribution; the last line then names the way to the rest. */
function fitLines(lines: readonly string[], places: string): string[] {
  const rest = `The text goes on in ${places}`
  const kept: string[] = []
  let bytes = Buffer.byteLength(rest, "utf8")
  for (const [index, line] of lines.entries()) {
    bytes += Buffer.byteLength(line, "utf8")
    const isLast = index === lines.length - 1
    if (bytes > MAX_LINES_BYTES || (kept.length === MAX_LINES - 1 && !isLast)) return [...kept, rest]
    kept.push(line)
  }
  return kept
}

/** Render the steps of the started workflows, or nothing when none is started. */
export function renderWorkflowSteps(
  started: readonly StartedWorkflow[],
  workflows: readonly LocatedWorkflow[],
): WorkflowStepsText | undefined {
  if (started.length === 0) return undefined
  const byId = new Map(workflows.map(({ section }) => [section.id, section]))
  const places = started.map(({ place }) => place).join(", ")
  const names = started
    .map(({ section, steps }) => `${section.id} step${steps.length > 1 ? "s" : ""} ${steps.join(", ")}`)
    .join("; ")
  return {
    lines: fitLines(started.flatMap((workflow) => renderStartedWorkflow(workflow, byId)).flatMap(wrapLine), places),
    briefText: `This command starts ${names}. Read the steps and the recovery branches in ${places}.`,
    nudgeText: `This command starts ${names} (${places}).`,
  }
}
