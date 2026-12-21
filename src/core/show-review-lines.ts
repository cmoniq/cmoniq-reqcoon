import type { AlignmentReviewView, RequirementReviewView } from "./review-states.js"

/**
 * The lines of the reviews of a requirement, as `reqcoon show` prints them.
 *
 * The four kinds of review are named apart: the requirement review and the alignment
 * review, each of them once by the human and once by the agent. A line names the human
 * and the agent of its kind, so that no reader mistakes one review for another.
 */
export function showReviewLines(reviews: {
  readonly requirement?: RequirementReviewView
  readonly alignment?: AlignmentReviewView
}): string[] {
  const lines: string[] = []
  const requirement = reviews.requirement
  if (requirement) {
    lines.push(
      `Requirement review: human=${requirement.human}, agent=${requirement.agentic}, state=${requirement.state}` +
        (requirement.stale ? " (outdated)" : ""),
    )
  }
  const alignment = reviews.alignment
  if (alignment) {
    lines.push(
      `Alignment review: human=${alignment.human}, agent=${alignment.agentic}, state=${alignment.state}` +
        (alignment.stale ? " (outdated)" : ""),
    )
  }
  return lines
}
