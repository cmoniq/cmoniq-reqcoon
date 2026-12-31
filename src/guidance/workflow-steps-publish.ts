/**
 * Publishes the steps of a workflow when an agent starts one of its step commands (SRQ-REQ-098).
 *
 * A session gets the same steps once, and again after a summary, because the summary drops them. What
 * was given counts only once rizzstructions confirms the delivery, so a lost text comes again.
 */
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { xdgStateHome } from "@cmoniq/cmoniq-config"
import {
  buildWorkflowStepsContributionRequest,
  WORKFLOW_STEPS_CONTRIBUTION_REF,
  type ReqcoonContributionContentRef,
  type ReqcoonContributionPublisher,
} from "./reqcoon-contributions.js"
import {
  findStartedWorkflows,
  loadWorkspaceWorkflows,
  renderWorkflowSteps,
  startedActions,
  type LocatedWorkflow,
  type StartedWorkflow,
} from "./workflow-steps.js"

/** Steps of one workflow, as a session remembers them. */
interface RememberedSteps {
  readonly workflow: string
  readonly steps: readonly string[]
}

interface WorkflowStepsState {
  readonly revision: number
  /** Published with `revision`, delivery not confirmed yet. */
  readonly pending: readonly RememberedSteps[]
  readonly given: readonly RememberedSteps[]
}

const EMPTY_STATE: WorkflowStepsState = { revision: 0, pending: [], given: [] }

/** Where the memory of the sessions lies. */
export interface WorkflowStepsStateLocation {
  readonly env: NodeJS.ProcessEnv
  readonly stateDir?: string
}

function stateFilePath(program: string, session: string, location: WorkflowStepsStateLocation): string {
  const dir = location.stateDir ?? join(xdgStateHome(location.env), "reqcoon", "workflow-steps")
  const hash = createHash("sha256").update(`${program}\0${session}`).digest("hex")
  return join(dir, `workflow-steps-${hash}.json`)
}

function loadState(file: string): WorkflowStepsState {
  if (!existsSync(file)) return EMPTY_STATE
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<WorkflowStepsState>
    if (!Number.isInteger(parsed.revision) || !Array.isArray(parsed.pending) || !Array.isArray(parsed.given)) {
      return EMPTY_STATE
    }
    return parsed as WorkflowStepsState
  } catch {
    return EMPTY_STATE
  }
}

function saveState(file: string, state: WorkflowStepsState): void {
  mkdirSync(join(file, ".."), { recursive: true })
  writeFileSync(file, `${JSON.stringify(state)}\n`, "utf8")
}

/** Drop the memory of a session that ended. */
export function forgetWorkflowStepsSession(program: string, session: string, location: WorkflowStepsStateLocation): void {
  rmSync(stateFilePath(program, session, location), { force: true })
}

/** Give every step again after a summary. The revision stays, so that a new text counts as newer. */
export function forgetGivenWorkflowSteps(program: string, session: string, location: WorkflowStepsStateLocation): void {
  const file = stateFilePath(program, session, location)
  const state = loadState(file)
  if (state.revision > 0) saveState(file, { ...EMPTY_STATE, revision: state.revision })
}

function holds(list: readonly RememberedSteps[], { section, steps }: StartedWorkflow): boolean {
  return steps.every((step) => list.some((entry) => entry.workflow === section.id && entry.steps.includes(step)))
}

/** The steps to publish: the started ones together with those whose delivery is still open. */
function joinPending(
  started: readonly StartedWorkflow[],
  pending: readonly RememberedSteps[],
  workflows: readonly LocatedWorkflow[],
): StartedWorkflow[] {
  const wanted = new Map<string, Set<string>>()
  for (const { workflow, steps } of [...pending, ...started.map(remember)]) {
    wanted.set(workflow, new Set([...(wanted.get(workflow) ?? []), ...steps]))
  }
  return workflows.flatMap((located): StartedWorkflow[] => {
    const steps = located.section.steps.map((row) => row.step).filter((step) => wanted.get(located.section.id)?.has(step))
    return steps.length > 0 ? [{ ...located, steps }] : []
  })
}

function remember({ section, steps }: StartedWorkflow): RememberedSteps {
  return { workflow: section.id, steps }
}

/** Publish the steps that a tool call starts, unless the session already has them. */
export async function publishStartedWorkflowSteps(input: {
  readonly program: string
  readonly session: string
  readonly tool: string
  readonly command?: string
  readonly workspaceRoot: string
  readonly contentRef: ReqcoonContributionContentRef
  readonly publisher: ReqcoonContributionPublisher
  readonly location: WorkflowStepsStateLocation
  readonly observedAt: string
}): Promise<void> {
  const { program, session, publisher } = input
  const actions = startedActions(input.tool, input.command)
  if (actions.length === 0) return
  const workflows = loadWorkspaceWorkflows(input.workspaceRoot)
  const started = findStartedWorkflows(workflows, actions)
  if (started.length === 0) return

  const file = stateFilePath(program, session, input.location)
  let state = loadState(file)
  if (state.pending.length > 0) {
    const status = await publisher.readContributionStatus(program, session, WORKFLOW_STEPS_CONTRIBUTION_REF)
    if ((status?.deliveredRevision ?? 0) >= state.revision) {
      state = { ...state, pending: [], given: [...state.given, ...state.pending] }
      saveState(file, state)
    }
  }
  const fresh = started.filter((workflow) => !holds(state.given, workflow))
  if (fresh.length === 0) return

  const batch = joinPending(fresh, state.pending, workflows)
  const facts = renderWorkflowSteps(batch, workflows)
  if (!facts) return
  const revision = state.revision + 1
  const published = await publisher.publishContribution(
    buildWorkflowStepsContributionRequest({
      program,
      session,
      revision,
      contentRef: input.contentRef,
      facts,
      observedAt: input.observedAt,
    }),
  )
  if (published) saveState(file, { revision, pending: batch.map(remember), given: state.given })
}
