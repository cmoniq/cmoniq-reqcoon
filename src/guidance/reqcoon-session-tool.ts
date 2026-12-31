/**
 * IDE-agnostic Reqcoon session hook tool publishing `reqcoon/requirement-identification`,
 * `reqcoon/chain-propagation-instruction` and `reqcoon/workflow-steps` contributions to
 * `rizzstructions` (`SRQ-REQ-081`, `SRQ-REQ-098`, `SRQ-RIZ-009`, `SRQ-RIZ-075`, `SRQ-RIZ-040`).
 */
import { isAbsolute } from "node:path"
import { isWritingTool, type Action, type Event, type Tool, type ToolHost } from "@cmoniq/cmoniq-ide-adapter"
import { publishOrWithdrawChainBatch, recordPendingChainTouch } from "./chain-batch-publish.js"
import {
  indexWorkspaceSystems,
  resolveTouchedPathForIndexes,
  type SystemIndex,
} from "./chain-index.js"
import { TouchedFiles, type ChainTouchMode } from "./chain-propagation-policy.js"
import {
  clearChainPropagationState,
  loadChainPropagationState,
  reconcileChainDelivery,
  saveChainPropagationState,
} from "./chain-propagation-state.js"
import {
  findReqcoonWorkspace,
  loadLocalChainReport,
  parseReport,
  workspaceChainFingerprint,
  type ChainReport,
} from "./chain-report.js"
import {
  buildRequirementIdentificationContributionRequest,
  CHAIN_PROPAGATION_CONTRIBUTION_REF,
  createReqcoonContributionPublisher,
  loadBundledReqcoonContributionRefs,
  type ReqcoonContributionPublisher,
  type ReqcoonContributionRefs,
} from "./reqcoon-contributions.js"
import {
  evaluateRequirementIdentification,
  isRegisteredToolEnabled,
  type RequirementOpeningSnapshot,
} from "./requirement-identification-policy.js"
import {
  forgetGivenWorkflowSteps,
  forgetWorkflowStepsSession,
  publishStartedWorkflowSteps,
} from "./workflow-steps-publish.js"

/** Runs after Rattorney (`0`) publishes `contract` state and before Rizzstructions (`10`) evaluates. */
export const REQCOON_TOOL_ORDER = 5

const READ_TOOLS = new Set(["read", "read_file", "view_file"])

export interface ReqcoonSessionToolOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly workspaceRoot?: string
  readonly report?: ChainReport | string | (() => ChainReport | string | undefined)
  readonly stateDir?: string
  readonly serviceUrl?: string
  readonly publisher?: ReqcoonContributionPublisher
  readonly contentRefs?: ReqcoonContributionRefs
  readonly now?: () => string
  readonly readContract?: (program: string, session: string) => Promise<RequirementOpeningSnapshot | undefined>
}

interface CachedWorkspaceReport {
  readonly root: string
  readonly fingerprint: string
  readonly report: ChainReport | undefined
  readonly indexes: readonly SystemIndex[]
}

interface RequirementIdSessionTracker {
  revision: number
  lastSignature?: string
  active: boolean
}

function isTurnOnlyEnd(reason: string | undefined): boolean {
  return reason === "turn-complete" || reason === "subagent-stop"
}

function extractTouchPath(event: Extract<Event, { kind: "tool.after" }>): string | undefined {
  const input = event.input
  if (!input || typeof input !== "object") return undefined
  for (const key of ["filePath", "path", "file", "Path", "TargetFile"]) {
    const val = input[key]
    if (typeof val === "string" && val.trim().length > 0) return val.trim()
  }
  return undefined
}

function extractTouchMode(toolName: string): ChainTouchMode | undefined {
  if (isWritingTool(toolName)) return "edit"
  if (READ_TOOLS.has(toolName.trim().toLowerCase())) return "read"
  return undefined
}

/** Build the IDE-agnostic Reqcoon session guidance tool. */
export function createReqcoonSessionTool(options: ReqcoonSessionToolOptions = {}): Tool {
  const env = options.env ?? process.env
  const publisher =
    options.publisher ??
    createReqcoonContributionPublisher({
      env,
      ...(options.serviceUrl ? { serviceUrl: options.serviceUrl } : {}),
    })
  const refs = options.contentRefs ?? loadBundledReqcoonContributionRefs()
  const nowIso = () => options.now?.() ?? new Date().toISOString()
  const reqIdTrackers = new Map<string, RequirementIdSessionTracker>()
  let cachedReport: CachedWorkspaceReport | undefined
  let host: ToolHost | undefined

  async function resolveBaseDir(sessionId: string, explicitCwd?: string): Promise<string | undefined> {
    if (explicitCwd && isAbsolute(explicitCwd)) return explicitCwd
    try {
      const resolved = await host?.resolveSessionDirectory(sessionId)
      if (resolved && isAbsolute(resolved)) return resolved
    } catch {
      // Fail open when host cannot resolve session directory.
    }
    return explicitCwd || undefined
  }

  async function resolveWorkspace(sessionId: string, explicitCwd?: string): Promise<string | undefined> {
    if (options.workspaceRoot) return options.workspaceRoot
    const start = (await resolveBaseDir(sessionId, explicitCwd)) || process.cwd()
    return findReqcoonWorkspace(start)
  }

  function loadCurrentReport(workspaceRoot: string | undefined): {
    readonly report: ChainReport | undefined
    readonly indexes: readonly SystemIndex[]
  } {
    if (options.report !== undefined) {
      const raw = typeof options.report === "function" ? options.report() : options.report
      if (!raw) return { report: undefined, indexes: [] }
      const parsed = parseReport(raw)
      return { report: parsed, indexes: indexWorkspaceSystems(parsed.systems ?? []) }
    }
    if (!workspaceRoot) return { report: undefined, indexes: [] }
    const fingerprint = workspaceChainFingerprint(workspaceRoot)
    if (cachedReport && cachedReport.root === workspaceRoot && cachedReport.fingerprint === fingerprint) {
      return { report: cachedReport.report, indexes: cachedReport.indexes }
    }
    const report = loadLocalChainReport(workspaceRoot, env)
    const indexes = report ? indexWorkspaceSystems(report.systems ?? []) : []
    cachedReport = { root: workspaceRoot, fingerprint, report, indexes }
    return { report, indexes }
  }

  async function syncRequirementIdentification(
    program: string,
    session: string,
    workspaceRoot: string | undefined,
  ): Promise<void> {
    const contentRef = refs.requirementIdentification
    if (!contentRef) return
    const key = `${program}\0${session}`
    let tracker = reqIdTrackers.get(key)
    if (!tracker) {
      tracker = { revision: 0, active: false }
      reqIdTrackers.set(key, tracker)
    }
    const snapshot = options.readContract
      ? await options.readContract(program, session)
      : await publisher.readHeldContract(program, session)
    const evaluated = evaluateRequirementIdentification({ snapshot, workspaceRoot, env })
    if (!evaluated) {
      if (tracker.active) {
        tracker.revision += 1
        tracker.active = false
        tracker.lastSignature = undefined
        await publisher.publishContribution(
          buildRequirementIdentificationContributionRequest({
            program,
            session,
            revision: tracker.revision,
            contentRef,
          }),
        )
      }
      return
    }
    const signature = JSON.stringify([evaluated.lines, evaluated.briefText, evaluated.nudgeText])
    if (tracker.active && tracker.lastSignature === signature) return
    tracker.revision += 1
    tracker.active = true
    tracker.lastSignature = signature
    await publisher.publishContribution(
      buildRequirementIdentificationContributionRequest({
        program,
        session,
        revision: tracker.revision,
        contentRef,
        facts: {
          lines: evaluated.lines,
          briefText: evaluated.briefText,
          nudgeText: evaluated.nudgeText,
        },
        observedAt: nowIso(),
      }),
    )
  }

  async function syncChainPropagation(
    program: string,
    session: string,
    workspaceRoot: string | undefined,
    touch?: { readonly mode: ChainTouchMode; readonly rawPath: string; readonly baseDir?: string },
  ): Promise<void> {
    const contentRef = refs.chainPropagation
    if (!contentRef) return
    if (!isRegisteredToolEnabled("reqcoon", env)) return

    const { report, indexes } = loadCurrentReport(workspaceRoot)
    const stateOpts = { env, ...(options.stateDir ? { stateDir: options.stateDir } : {}) }
    const state = loadChainPropagationState(program, session, stateOpts)
    const files = new TouchedFiles(indexes, report?.workspaceRoot)

    const status =
      Object.keys(state.inFlightBatches).length > 0
        ? await publisher.readContributionStatus(program, session, CHAIN_PROPAGATION_CONTRIBUTION_REF)
        : undefined
    const reconciled = reconcileChainDelivery(state, status?.deliveredRevision, (f) => files.key(f))

    if (touch && report && (report.systems ?? []).length > 0) {
      const resolvedPath = resolveTouchedPathForIndexes(
        touch.rawPath,
        touch.baseDir,
        indexes,
        report.workspaceRoot,
      )
      recordPendingChainTouch(state, touch.mode, resolvedPath, report, files)
    }

    if (!report || (report.systems ?? []).length === 0) {
      if (reconciled) saveChainPropagationState(program, session, state, stateOpts)
      return
    }

    await publishOrWithdrawChainBatch({
      program,
      session,
      state,
      report,
      files,
      contentRef,
      publisher,
      nowIso,
      stateOpts,
    })
  }

  const stepsLocation = { env, ...(options.stateDir ? { stateDir: options.stateDir } : {}) }

  async function syncWorkflowSteps(event: Extract<Event, { kind: "tool.before" }>): Promise<void> {
    if (!refs.workflowSteps || !isRegisteredToolEnabled("reqcoon", env)) return
    const workspaceRoot = await resolveWorkspace(event.sessionId, event.cwd)
    if (!workspaceRoot) return
    await publishStartedWorkflowSteps({
      program: event.ide,
      session: event.sessionId,
      tool: event.tool,
      ...(event.command === undefined ? {} : { command: event.command }),
      workspaceRoot,
      contentRef: refs.workflowSteps,
      publisher,
      location: stepsLocation,
      observedAt: nowIso(),
    })
  }

  return {
    id: "reqcoon",
    order: REQCOON_TOOL_ORDER,
    attach(toolHost) {
      host = toolHost
    },
    async handle(event): Promise<readonly Action[]> {
      try {
        if (event.kind === "session.end") {
          if (!isTurnOnlyEnd(event.reason)) {
            reqIdTrackers.delete(`${event.ide}\0${event.sessionId}`)
            clearChainPropagationState(event.ide, event.sessionId, {
              env,
              ...(options.stateDir ? { stateDir: options.stateDir } : {}),
            })
            forgetWorkflowStepsSession(event.ide, event.sessionId, stepsLocation)
          }
          return []
        }

        if (event.kind === "compaction.after") {
          forgetGivenWorkflowSteps(event.ide, event.sessionId, stepsLocation)
          return []
        }

        if (event.kind === "tool.before") {
          await syncWorkflowSteps(event)
          return []
        }

        if (event.kind === "prompt") {
          const ws = await resolveWorkspace(event.sessionId, event.cwd)
          await syncRequirementIdentification(event.ide, event.sessionId, ws)
          await syncChainPropagation(event.ide, event.sessionId, ws)
          return []
        }

        if (event.kind === "tool.after") {
          const ws = await resolveWorkspace(event.sessionId, event.cwd)
          const mode = extractTouchMode(event.tool)
          const rawPath = mode ? extractTouchPath(event) : undefined
          const baseDir = await resolveBaseDir(event.sessionId, event.cwd)
          if (mode && rawPath) {
            await syncChainPropagation(event.ide, event.sessionId, ws, { mode, rawPath, baseDir })
          }
          if (reqIdTrackers.get(`${event.ide}\0${event.sessionId}`)?.active) {
            await syncRequirementIdentification(event.ide, event.sessionId, ws)
          }
          return []
        }
      } catch {
        // Fail-open: Reqcoon live guidance never blocks or breaks IDE events.
      }
      return []
    },
  }
}

/** Zero-arg default IDE hook factory registered in `cmoniq-tools.json`. */
export function createDefaultReqcoonSessionTool(): Tool {
  return createReqcoonSessionTool()
}
