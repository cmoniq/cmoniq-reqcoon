import type { HealthRollup } from "./rollup.js"

/**
 * The lines of a rollup, as the command line prints them.
 *
 * The four kinds of review are named apart: the requirement review and the alignment
 * review, each of them once by the human and once by the agent. The lines live in their
 * own module, because the command line is long enough without them.
 */
export function rollupReviewLines(rollup: HealthRollup): string[] {
  return [
    `Requirement review: ${rollup.humanRequirementAccepted} accepted, ${rollup.humanRequirementDisputed} disputed, ` +
      `${rollup.humanRequirementUnreviewed} unreviewed, ${rollup.humanRequirementUnavailable} unavailable | ` +
      `agent: ${rollup.agenticRequirementSound} sound, ${rollup.agenticRequirementFlawed} flawed, ${rollup.agenticRequirementUnaudited} unaudited`,
    `Alignment review: ${rollup.humanAlignmentFulfilled} fulfilled, ${rollup.humanAlignmentViolated} violated, ` +
      `${rollup.humanAlignmentUnreviewed} unreviewed, ${rollup.humanAlignmentUnavailable} unavailable | ` +
      `agent: ${rollup.agenticAlignmentAligned} aligned, ${rollup.agenticAlignmentDrifted} drifted, ${rollup.agenticAlignmentUnaudited} unaudited`,
  ]
}
