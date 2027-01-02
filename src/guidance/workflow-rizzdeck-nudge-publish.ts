/**
 * Publishes or withdraws the low-priority `reqcoon/workflow-rizzdeck-nudge` contribution
 * when an agent reads or edits a declared `WORKFLOWS.md` holding unwired `Step commands`
 * (`SRQ-REQ-102`). Runs strictly on `tool.after` (zero `tool.before` scanning).
 */

import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { xdgStateHome } from "@cmoniq/cmoniq-config"
import { readActiveWorkflowNudgeDismissals } from "../core/workflow-nudge-dismissals.js"
import {
  collectUnwiredWorkflowNudgesForFile,
  type UnwiredWorkflowNudge,
} from "../core/workflow-rizzdeck-nudge.js"
import {
  buildWorkflowRizzdeckNudgeContributionRequest,
  type ReqcoonContributionContentRef,
  type ReqcoonContributionPublisher,
} from "./reqcoon-contributions.js"

const MAX_CONTRIBUTION_LINES = 24

interface WorkflowNudgeSessionState {
  readonly revision: number
  readonly active: boolean
  readonly lastSignature?: string
}

const EMPTY_SESSION_STATE: WorkflowNudgeSessionState = { revision: 0, active: false }

/** Where per-session workflow nudge state and local dismissals live. */
export interface WorkflowRizzdeckNudgeLocation {
  readonly env: NodeJS.ProcessEnv
  readonly stateDir?: string
}

function sessionStatePath(
  program: string,
  session: string,
  location: WorkflowRizzdeckNudgeLocation,
): string {
  const base = location.stateDir ?? join(xdgStateHome(location.env), "reqcoon")
  const hash = createHash("sha256").update(`${program}\0${session}`).digest("hex")
  return join(base, "workflow-rizzdeck-nudge", `nudge-${hash}.json`)
}

function loadSessionState(file: string): WorkflowNudgeSessionState {
  if (!existsSync(file)) return EMPTY_SESSION_STATE
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<WorkflowNudgeSessionState>
    if (!Number.isInteger(parsed.revision) || typeof parsed.active !== "boolean") return EMPTY_SESSION_STATE
    return {
      revision: parsed.revision as number,
      active: parsed.active,
      ...(typeof parsed.lastSignature === "string" ? { lastSignature: parsed.lastSignature } : {}),
    }
  } catch {
    return EMPTY_SESSION_STATE
  }
}

function saveSessionState(file: string, state: WorkflowNudgeSessionState): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(state)}\n`, "utf8")
}

/** Drop per-session nudge tracking state when a session ends. */
export function forgetWorkflowRizzdeckNudgeSession(
  program: string,
  session: string,
  location: WorkflowRizzdeckNudgeLocation,
): void {
  rmSync(sessionStatePath(program, session, location), { force: true })
}

/** Fast pre-filter before inspecting registered workspace workflow manifests. */
export function isCandidateWorkflowPath(rawPath: string): boolean {
  return rawPath.trim().toLowerCase().endsWith(".md")
}

function renderSessionNudgeFacts(
  project: string,
  place: string,
  nudges: readonly UnwiredWorkflowNudge[],
): { readonly lines: readonly string[]; readonly briefText: string; readonly nudgeText: string } {
  const ids = nudges.map((item) => item.workflow).join(", ")
  const first = nudges[0]!
  const lines: string[] = [
    `Rizzdeck nudge (non-blocking): ${place} (${project}) declares Step commands not yet compiled by any workspace rizzdeck:`,
  ]
  for (const item of nudges) {
    if (lines.length >= MAX_CONTRIBUTION_LINES - 2) {
      lines.push(`- ... (${nudges.length} unwired workflow(s) total; run reqcoon workflows --project ${project})`)
      break
    }
    const cmds = item.stepCommands.map((cmd) => `\`${cmd}\``).join(", ")
    lines.push(
      `- ${item.workflow} (${cmds}) — declare in a rizzdeck to compile into rizzplay/SKILL.md, or dismiss: \`${item.snoozeCommand}\` / \`${item.silenceCommand}\``,
    )
  }
  lines.push(`To silence all nudges for project ${project}: \`${first.silenceProjectCommand}\``)

  return {
    lines,
    briefText: `Non-blocking rizzdeck nudge: ${ids} in ${place} declares Step commands not compiled by any rizzdeck. Declare it in a rizzdeck or run \`${first.snoozeCommand}\` / \`${first.silenceCommand}\`.`,
    nudgeText: `Unwired workflow Step commands (${ids} in ${place}); dismiss with \`${first.snoozeCommand}\` or \`${first.silenceCommand}\`.`,
  }
}

/**
 * Inspect a read/edited file on `tool.after` and publish or withdraw the low-priority
 * `reqcoon/workflow-rizzdeck-nudge` contribution when applicable.
 */
export async function syncWorkflowRizzdeckNudgeForTouch(input: {
  readonly program: string
  readonly session: string
  readonly rawPath: string
  readonly baseDir?: string
  readonly workspaceRoot: string
  readonly contentRef: ReqcoonContributionContentRef
  readonly publisher: ReqcoonContributionPublisher
  readonly location: WorkflowRizzdeckNudgeLocation
  readonly observedAt: string
  readonly now?: Date
}): Promise<void> {
  if (!isCandidateWorkflowPath(input.rawPath)) return
  const now = input.now ?? new Date()
  const dismissals = readActiveWorkflowNudgeDismissals(input.location, now)
  const matched = collectUnwiredWorkflowNudgesForFile({
    workspaceRoot: input.workspaceRoot,
    rawPath: input.rawPath,
    ...(input.baseDir ? { baseDir: input.baseDir } : {}),
    dismissals,
    now,
  })
  if (!matched) return

  const stateFile = sessionStatePath(input.program, input.session, input.location)
  const state = loadSessionState(stateFile)

  if (matched.nudges.length === 0) {
    if (!state.active) return
    const nextRevision = state.revision + 1
    const withdrawn = await input.publisher.publishContribution(
      buildWorkflowRizzdeckNudgeContributionRequest({
        program: input.program,
        session: input.session,
        revision: nextRevision,
        contentRef: input.contentRef,
      }),
    )
    if (withdrawn) saveSessionState(stateFile, { revision: nextRevision, active: false })
    return
  }

  const facts = renderSessionNudgeFacts(matched.project, matched.place, matched.nudges)
  const signature = JSON.stringify([matched.project, matched.place, matched.nudges.map((n) => n.workflow)])
  if (state.active && state.lastSignature === signature) return

  const nextRevision = state.revision + 1
  const published = await input.publisher.publishContribution(
    buildWorkflowRizzdeckNudgeContributionRequest({
      program: input.program,
      session: input.session,
      revision: nextRevision,
      contentRef: input.contentRef,
      facts,
      observedAt: input.observedAt,
    }),
  )
  if (published) {
    saveSessionState(stateFile, { revision: nextRevision, active: true, lastSignature: signature })
  }
}
