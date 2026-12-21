/**
 * The health of a set of requirements, rolled up into one row of numbers.
 *
 * The rollup is the truth that the Cockpit and the command line show for a project, an
 * epic or the whole workspace. It lives in a module of its own, because every part of
 * the report needs it and the report is long enough without it.
 */

import type { EvaluatedSrqNode } from "./evaluated-nodes.js"
import type { AlignmentState } from "./types.js"

/**
 * The summary of the state of a set of requirements.
 *
 * The four kinds of review are counted apart: the requirement review and the alignment
 * review, each of them once by the human and once by the agent. A requirement that is
 * aligned, accepted by the human and found flawed by the agent is all three at once —
 * the numbers never stand in for one another.
 */
export interface HealthRollup {
  readonly total: number
  readonly aligned: number
  readonly stale: number
  readonly drifted: number
  readonly unimplemented: number
  /** Requirements that an AI drafted and no human has accepted (provenance, not a state). */
  readonly aiGenerated: number
  /** The human requirement review: the requirements the developer accepted. */
  readonly humanRequirementAccepted: number
  /** The human requirement review: the requirements the developer disputed. */
  readonly humanRequirementDisputed: number
  /** The human requirement review: the requirements the developer has not looked at. */
  readonly humanRequirementUnreviewed: number
  /** The human requirement review: the requirements the records could not answer for. */
  readonly humanRequirementUnavailable: number
  /** The agentic requirement review: the requirements the agent found sound. */
  readonly agenticRequirementSound: number
  /** The agentic requirement review: the requirements the agent found flawed. */
  readonly agenticRequirementFlawed: number
  /** The agentic requirement review: the requirements no agent reviewed. */
  readonly agenticRequirementUnaudited: number
  /** The human alignment review: the requirements the developer found fulfilled. */
  readonly humanAlignmentFulfilled: number
  /** The human alignment review: the requirements the developer found violated. */
  readonly humanAlignmentViolated: number
  /** The human alignment review: the requirements the developer has not looked at. */
  readonly humanAlignmentUnreviewed: number
  /** The human alignment review: the requirements the records could not answer for. */
  readonly humanAlignmentUnavailable: number
  /** The agentic alignment review: the requirements the audit found aligned. */
  readonly agenticAlignmentAligned: number
  /** The agentic alignment review: the requirements the audit found drifted. */
  readonly agenticAlignmentDrifted: number
  /** The agentic alignment review: the requirements no audit looked at. */
  readonly agenticAlignmentUnaudited: number
  readonly brokenLinks: number
  readonly orphanImpl: number
  readonly incidents: number
  /** Percentage of total SRQs currently `aligned` (0-100). */
  readonly alignedPct: number
  /** Worst-case summary state rolled up from children. */
  readonly state: AlignmentState
}

/**
 * Roll the states of the requirements up into one summary.
 *
 * The kinds of state stay apart: the alignment of the machine, the two reviews of the
 * human, the two reviews of the agent, the provenance of the draft and the findings of
 * the files. A requirement that is aligned but unreviewed is aligned and unreviewed.
 */
export function rollupFromSrqs(
  srqs: readonly EvaluatedSrqNode[],
  extra?: { orphanImpl?: number; incidents?: number },
): HealthRollup {
  const total = srqs.length
  let aligned = 0
  let stale = 0
  let drifted = 0
  let unimplemented = 0
  let aiGenerated = 0
  let humanRequirementAccepted = 0
  let humanRequirementDisputed = 0
  let humanRequirementUnreviewed = 0
  let humanRequirementUnavailable = 0
  let agenticRequirementSound = 0
  let agenticRequirementFlawed = 0
  let agenticRequirementUnaudited = 0
  let humanAlignmentFulfilled = 0
  let humanAlignmentViolated = 0
  let humanAlignmentUnreviewed = 0
  let humanAlignmentUnavailable = 0
  let agenticAlignmentAligned = 0
  let agenticAlignmentDrifted = 0
  let agenticAlignmentUnaudited = 0
  let brokenLinks = 0

  for (const s of srqs) {
    if (s.alignmentState === "aligned") aligned++
    else if (s.alignmentState === "stale") stale++
    else if (s.alignmentState === "drifted") drifted++
    else if (s.alignmentState === "unimplemented") unimplemented++
    // The provenance of a requirement is counted, never used as a state: an AI draft is
    // `stale`, `unimplemented` or `drifted` like every other requirement.
    if (s.isAiDraft) aiGenerated++
    if (s.requirementReview.human === "accepted") humanRequirementAccepted++
    else if (s.requirementReview.human === "disputed") humanRequirementDisputed++
    else if (s.requirementReview.human === "unavailable") humanRequirementUnavailable++
    else humanRequirementUnreviewed++
    if (s.requirementReview.agentic === "sound") agenticRequirementSound++
    else if (s.requirementReview.agentic === "flawed") agenticRequirementFlawed++
    else agenticRequirementUnaudited++
    if (s.alignmentReview.human === "fulfilled") humanAlignmentFulfilled++
    else if (s.alignmentReview.human === "violated") humanAlignmentViolated++
    else if (s.alignmentReview.human === "unavailable") humanAlignmentUnavailable++
    else humanAlignmentUnreviewed++
    if (s.alignmentReview.agentic === "aligned") agenticAlignmentAligned++
    else if (s.alignmentReview.agentic === "drifted") agenticAlignmentDrifted++
    else agenticAlignmentUnaudited++
    for (const f of [...s.impl, ...s.tests, ...s.docs]) {
      if (!f.exists) brokenLinks++
    }
  }

  const orphanImpl = extra?.orphanImpl ?? 0
  const incidents = extra?.incidents ?? srqs.filter((s) => s.unalignedChangeIncident).length
  const alignedPct = total === 0 ? 100 : Math.round((aligned / total) * 100)

  let state: AlignmentState = "aligned"
  if (drifted > 0 || brokenLinks > 0) state = "drifted"
  else if (stale > 0) state = "stale"
  else if (unimplemented > 0) state = "unimplemented"
  else if (orphanImpl > 0) state = "orphan"

  return {
    total,
    aligned,
    stale,
    drifted,
    unimplemented,
    aiGenerated,
    humanRequirementAccepted,
    humanRequirementDisputed,
    humanRequirementUnreviewed,
    humanRequirementUnavailable,
    agenticRequirementSound,
    agenticRequirementFlawed,
    agenticRequirementUnaudited,
    humanAlignmentFulfilled,
    humanAlignmentViolated,
    humanAlignmentUnreviewed,
    humanAlignmentUnavailable,
    agenticAlignmentAligned,
    agenticAlignmentDrifted,
    agenticAlignmentUnaudited,
    brokenLinks,
    orphanImpl,
    incidents,
    alignedPct,
    state,
  }
}
