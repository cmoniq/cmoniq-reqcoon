/**
 * Pending-touch recording and revision-paced batch publication for Reqcoon chain propagation
 * (`SRQ-RIZ-009`).
 */
import {
  boundedFactLines,
  buildChainPropagationInstruction,
  TouchedFiles,
  truncateUtf8,
  type ChainPropagationInstruction,
  type ChainTouchMode,
} from "./chain-propagation-policy.js"
import {
  saveChainPropagationState,
  type ChainPropagationSessionState,
} from "./chain-propagation-state.js"
import type { ChainReport } from "./chain-report.js"
import {
  buildChainPropagationContributionRequest,
  type ReqcoonContributionPublisher,
  type ReqcoonContributionRefs,
} from "./reqcoon-contributions.js"
import { workflowSessionKey } from "./workflow-hints.js"

/** Record a newly read or edited tracked file into session pending queues if still unsurfaced. */
export function recordPendingChainTouch(
  state: ChainPropagationSessionState,
  mode: ChainTouchMode,
  resolvedPath: string,
  report: ChainReport,
  files: TouchedFiles,
): void {
  const excluded = new Set<string>(state.surfacedWorkflows)
  if (mode === "read") {
    if (files.holds(state.pendingReads, resolvedPath)) return
    const preview = buildChainPropagationInstruction(resolvedPath, report, {
      mode: "read",
      excludeWorkflowKeys: excluded,
    })
    if (!preview) return
    const needsLink = preview.links.length > 0 && !files.holds(state.surfacedLinked, resolvedPath)
    const needsWorkflow = preview.workflows.length > 0
    if (needsLink || needsWorkflow) state.pendingReads.push(resolvedPath)
    return
  }
  if (files.holds(state.pendingEdits, resolvedPath)) return
  const preview = buildChainPropagationInstruction(resolvedPath, report, {
    mode: "edit",
    excludeWorkflowKeys: excluded,
  })
  if (!preview) return
  const needsLink = preview.links.length > 0 && !files.holds(state.surfacedLinked, resolvedPath)
  const needsWorkflow = preview.workflows.length > 0
  const needsOrphan = preview.orphans.length > 0 && !files.holds(state.warnedOrphans, resolvedPath)
  if (needsLink || needsWorkflow || needsOrphan) state.pendingEdits.push(resolvedPath)
}

/** Build and publish the current pending chain batch, or withdraw when nothing remains pending. */
export async function publishOrWithdrawChainBatch(input: {
  readonly program: string
  readonly session: string
  readonly state: ChainPropagationSessionState
  readonly report: ChainReport
  readonly files: TouchedFiles
  readonly contentRef: NonNullable<ReqcoonContributionRefs["chainPropagation"]>
  readonly publisher: ReqcoonContributionPublisher
  readonly nowIso: () => string
  readonly stateOpts: { readonly env: NodeJS.ProcessEnv; readonly stateDir?: string }
}): Promise<void> {
  const { program, session, state, report, files, contentRef, publisher, nowIso, stateOpts } = input
  const edits = [...state.pendingEdits]
  const editKeys = new Set(edits.map((f) => files.key(f)))
  const reads = state.pendingReads.filter((f) => !editKeys.has(files.key(f)))
  const batchExcluded = new Set<string>(state.surfacedWorkflows)

  const filterActive = (candidates: readonly string[], mode: ChainTouchMode): string[] =>
    candidates.filter((file) => {
      const preview = buildChainPropagationInstruction(file, report, {
        mode,
        excludeWorkflowKeys: batchExcluded,
      })
      if (!preview) return false
      const hasLink = preview.links.length > 0 && !files.holds(state.surfacedLinked, file)
      const hasWorkflow = preview.workflows.length > 0
      const hasOrphan =
        mode === "edit" && preview.orphans.length > 0 && !files.holds(state.warnedOrphans, file)
      return hasLink || hasWorkflow || hasOrphan
    })

  const sections: ChainPropagationInstruction[] = []
  const linkedKeys = new Set<string>()
  const orphanKeys = new Set<string>()
  const workflowKeys = new Set<string>()
  const activeEditKeys = new Set<string>()
  const activeReadKeys = new Set<string>()

  const activeEdits = filterActive(edits, "edit")
  if (activeEdits.length > 0) {
    const inst = buildChainPropagationInstruction(activeEdits, report, {
      mode: "edit",
      excludeWorkflowKeys: batchExcluded,
    })
    if (inst) {
      for (const file of activeEdits) {
        activeEditKeys.add(files.key(file))
        const single = buildChainPropagationInstruction(file, report, {
          mode: "edit",
          excludeWorkflowKeys: batchExcluded,
        })
        if (single && single.links.length > 0) linkedKeys.add(files.key(file))
        if (single && single.orphans.length > 0) orphanKeys.add(files.key(file))
      }
      for (const wf of inst.workflows) {
        const key = workflowSessionKey(wf)
        batchExcluded.add(key)
        workflowKeys.add(key)
      }
      sections.push(inst)
    }
  }

  const activeReads = filterActive(reads, "read")
  if (activeReads.length > 0) {
    const inst = buildChainPropagationInstruction(activeReads, report, {
      mode: "read",
      excludeWorkflowKeys: batchExcluded,
    })
    if (inst && (inst.links.length > 0 || inst.workflows.length > 0)) {
      for (const file of activeReads) {
        activeReadKeys.add(files.key(file))
        const single = buildChainPropagationInstruction(file, report, {
          mode: "read",
          excludeWorkflowKeys: batchExcluded,
        })
        if (single && single.links.length > 0) linkedKeys.add(files.key(file))
      }
      for (const wf of inst.workflows) {
        const key = workflowSessionKey(wf)
        batchExcluded.add(key)
        workflowKeys.add(key)
      }
      sections.push(inst)
    }
  }

  if (sections.length === 0) {
    state.pendingEdits.length = 0
    state.pendingReads.length = 0
    if (state.revision > 0 && state.withdrawnRevision !== state.revision) {
      state.revision += 1
      state.withdrawnRevision = state.revision
      await publisher.publishContribution(
        buildChainPropagationContributionRequest({
          program,
          session,
          revision: state.revision,
          contentRef,
        }),
      )
    }
    saveChainPropagationState(program, session, state, stateOpts)
    return
  }

  const rawLines = sections.flatMap((section, idx) => (idx > 0 ? ["", ...section.lines] : [...section.lines]))
  const lines = boundedFactLines(rawLines)
  const summary = sections.map((s) => s.summary).join("; ")
  const briefText = truncateUtf8(
    `${summary} Check governing requirements and propagate changes across linked tests and docs.`,
    440,
  )
  const nudgeText = truncateUtf8(
    `Requirement chain touched (${summary}) — align with governing requirements, tests, and docs.`,
    440,
  )
  const signature = JSON.stringify([lines, briefText, nudgeText])
  const existingBatch = state.inFlightBatches[String(state.revision)]
  if (existingBatch && existingBatch.signature === signature) {
    saveChainPropagationState(program, session, state, stateOpts)
    return
  }

  state.revision += 1
  state.withdrawnRevision = undefined
  state.inFlightBatches[String(state.revision)] = {
    revision: state.revision,
    signature,
    editKeys: [...activeEditKeys],
    readKeys: [...activeReadKeys],
    linkedKeys: [...linkedKeys],
    orphanKeys: [...orphanKeys],
    workflowKeys: [...workflowKeys],
  }
  saveChainPropagationState(program, session, state, stateOpts)
  await publisher.publishContribution(
    buildChainPropagationContributionRequest({
      program,
      session,
      revision: state.revision,
      contentRef,
      facts: { lines, briefText, nudgeText },
      observedAt: nowIso(),
    }),
  )
}
