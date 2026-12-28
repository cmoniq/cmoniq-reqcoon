import type { HealthRollup } from "./rollup.js"

/**
 * The lines of a rollup, as the command line prints them.
 *
 * The four kinds of review, documented states, and test results are named apart: the
 * requirement review and the alignment review, each of them once by the human and once
 * by the agent, plus documented-state and test-result summaries (SRQ-REQ-041).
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

/** Documented-state summary line for CLI reports (SRQ-REQ-041). */
export function rollupDocumentedStateLine(rollup: HealthRollup): string {
  const d = rollup.documentedStates
  const entries = [
    ["verified", d.verified],
    ["implemented", d.implemented],
    ["partial", d.partial],
    ["open", d.open],
    ["planned", d.planned],
    ["proposed", d.proposed],
    ["blocked", d.blocked],
    ["violated", d.violated],
    ["declined", d.declined],
    ...(d.aiGenerated > 0 ? [["ai-generated", d.aiGenerated] as const] : []),
    ...(d.other > 0 ? [["other", d.other] as const] : []),
  ] as const
  const summary = entries.map(([label, count]) => `${count} ${label}`).join(", ")
  return `Documented states: ${summary}`
}

/** Test-result summary line (overall + unit/deployment split) for CLI reports (SRQ-REQ-041). */
export function rollupTestResultLine(rollup: HealthRollup): string {
  const t = rollup.testResults
  return (
    `Test results: ${t.passed} passed, ${t.failed} failed, ${t.unknown} unknown | ` +
    `unit: ${t.unit.passed} passed, ${t.unit.failed} failed, ${t.unit.unknown} unknown | ` +
    `deployment: ${t.deployment.passed} passed, ${t.deployment.failed} failed, ${t.deployment.unknown} unknown`
  )
}
