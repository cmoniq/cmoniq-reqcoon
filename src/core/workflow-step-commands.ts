/**
 * Step commands of a workflow and the steps of other workflows that a workflow names
 * (SRQ-REQ-099, SRQ-REQ-102).
 *
 * - `- **Step commands:** \`git commit\`, \`rattorney commit\` -> steps 1-2; \`rattorney land\` -> steps 3-4`
 *   names the commands, or the tools of an MCP server (`mcp__<server>__<tool>`), that start steps.
 * - "Steps 2-4 of `WF-RAT-07`" in a step, and `WF-RAT-07` in a recovery branch, point to another workflow.
 */
import type { AlignmentFinding } from "./findings.js"
import type {
  ParsedWorkflowSection,
  WorkflowStepCommand,
  WorkflowStepReference,
  WorkflowStepRow,
} from "./workflow-types.js"

/** The optional metadata field that names the step commands of a workflow. */
export const STEP_COMMANDS_FIELD = "Step commands"

const STEP_COMMAND_ENTRY = /^((?:`[^`]+`)(?:\s*,\s*`[^`]+`)*)\s*(?:->|→)\s*steps?\s+(\d+)(?:\s*[-–]\s*(\d+))?$/i
const STEP_REFERENCE = /\bsteps?\s+(\d+)(?:\s*[-–]\s*(\d+))?\s+of\s+`?(WF-[A-Z]{2,4}-[0-9]{2,3})\b`?/gi
const WORKFLOW_MENTION = /\bWF-[A-Z]{2,4}-[0-9]{2,3}\b/g

/** The step ids of every known workflow, by workflow id. */
export type WorkflowStepIndex = ReadonlyMap<string, ReadonlySet<string>>

function stepRange(first: string, last: string | undefined): string[] {
  const from = Number(first)
  const to = last === undefined ? from : Number(last)
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, offset) => String(from + offset))
}

function finding(nodeId: string, path: string, message: string): AlignmentFinding {
  return { severity: "warning", kind: "workflow-contract", nodeId, path, message: `${nodeId}: ${message}` }
}

/** Parse the `Step commands` field of a workflow; a malformed entry becomes a finding. */
export function parseStepCommandsField(
  raw: string,
  workflowId: string,
  file: string,
  findings: AlignmentFinding[],
): WorkflowStepCommand[] {
  const parsed: WorkflowStepCommand[] = []
  for (const entry of raw.split(";").map((part) => part.trim()).filter(Boolean)) {
    const match = STEP_COMMAND_ENTRY.exec(entry)
    const steps = match ? stepRange(match[2]!, match[3]) : []
    if (!match || steps.length === 0) {
      findings.push(
        finding(workflowId, file, `malformed ${STEP_COMMANDS_FIELD} entry "${entry}" (expected "\`<command>\` -> steps <n>-<m>")`),
      )
      continue
    }
    const commands = [...match[1]!.matchAll(/`([^`]+)`/g)].map((token) => token[1]!.trim().replace(/\s+/g, " "))
    parsed.push({ commands, steps })
  }
  return parsed
}

/** The words of a step row, without its number. */
export function stepCells(row: WorkflowStepRow): readonly string[] {
  return "action" in row
    ? [row.surface, row.action, row.stateOutput]
    : [row.place, row.affordance, row.uiState]
}

/** The steps of workflows that a text names, as in "Steps 2-4 of `WF-RAT-07`". */
export function readStepReferences(text: string): WorkflowStepReference[] {
  return [...text.matchAll(STEP_REFERENCE)].map((match) => ({
    workflow: match[3]!.toUpperCase(),
    steps: stepRange(match[1]!, match[2]),
  }))
}

/** The workflows that a recovery branch names. */
export function readWorkflowMentions(text: string): string[] {
  return [...new Set(text.match(WORKFLOW_MENTION) ?? [])]
}

/** Index the step ids of parsed workflow sections. */
export function indexWorkflowSteps(sections: readonly ParsedWorkflowSection[]): Map<string, ReadonlySet<string>> {
  return new Map(sections.map((section) => [section.id, new Set(section.steps.map((row) => row.step))]))
}

/** Report every step command and every pointer that names a step or a workflow that does not exist. */
export function checkWorkflowSteps(
  section: ParsedWorkflowSection,
  file: string,
  known: WorkflowStepIndex,
): AlignmentFinding[] {
  const findings: AlignmentFinding[] = []
  const own = new Set(section.steps.map((row) => row.step))
  for (const entry of section.stepCommands) {
    const missing = entry.steps.filter((step) => !own.has(step))
    if (missing.length > 0) {
      findings.push(finding(section.id, file, `${STEP_COMMANDS_FIELD} "${entry.commands.join(", ")}" names step ${missing.join(", ")}, which the workflow does not have`))
    }
  }

  const reportUnknown = (workflow: string, place: string): void => {
    findings.push(finding(section.id, file, `${place} points to ${workflow}, which no workflow file of the workspace defines`))
  }
  for (const row of section.steps) {
    for (const reference of readStepReferences(stepCells(row).join(" | "))) {
      const target = known.get(reference.workflow)
      const missing = target ? reference.steps.filter((step) => !target.has(step)) : []
      if (!target) reportUnknown(reference.workflow, `step ${row.step}`)
      else if (missing.length > 0) {
        findings.push(finding(section.id, file, `step ${row.step} points to step ${missing.join(", ")} of ${reference.workflow}, which that workflow does not have`))
      }
    }
  }
  for (const branch of section.recoveryBranches) {
    for (const workflow of readWorkflowMentions(branch)) {
      if (!known.has(workflow)) reportUnknown(workflow, "a recovery branch")
    }
  }
  return findings
}
