import { hashArtefactText } from "../core/hash.js"
import type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedUcNode,
  SystemAlignmentReport,
} from "../core/types.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../records/model.js"
import type { RecordsHumanRequirementReviewRecord } from "../records/review-model.js"
import { writeRecordsRecord } from "../records/records-connection.js"
import { assertSwitchWindowClosed, switchWindowPath } from "../records/switch-window.js"
import type { RequirementReviewDecision } from "./requirement-review-request.js"

/**
 * Writing the requirement review of the human.
 *
 * The requirement review says whether the requirement itself is good; the alignment
 * review says whether the product fulfils it. They are written apart, and neither one
 * ever refuses the other (SRQ-REQ-070).
 */

/** The kinds of artefact the human may review: a product requirement, an epic, a use case or a requirement. */
type RequirementReviewTargetKind = "PRQ" | "EPI" | "UC" | "SRQ"

/** The artefact the developer reviewed, with the hash of the text he looked at. */
interface RequirementReviewTarget {
  readonly kind: RequirementReviewTargetKind
  readonly id: string
  /** The hash of the text the human looked at — a changed text makes the review outdated (SRQ-REQ-069). */
  readonly hash: string
}

/**
 * Find the artefact the developer wants to review.
 *
 * A requirement review is about the requirement itself, so it applies to the four kinds of
 * artefact that carry requirements: a product requirement, an epic, a use case and a
 * system requirement (SRQ-REQ-067).
 */
export function findRequirementReviewTarget(
  sys: SystemAlignmentReport,
  targetId: string,
): RequirementReviewTarget | undefined {
  const srq = sys.srqs.find((node) => node.id === targetId)
  if (srq) return { kind: "SRQ", id: srq.id, hash: srq.srqHash }
  for (const prq of sys.prqs) {
    const found = findInPrq(sys, prq, targetId)
    if (found) return found
  }
  for (const uc of sys.unattachedUcs) {
    const found = artefactTarget(sys, "UC", uc)
    if (found && found.id === targetId) return found
  }
  return undefined
}

/**
 * Build the record of the requirement review.
 *
 * The hash of the text travels with the review: it is what tells the Cockpit later that
 * the requirement changed under the review (SRQ-REQ-069).
 */
export function buildRequirementReviewRecord(options: {
  readonly system: string
  readonly target: RequirementReviewTarget
  readonly status: RequirementReviewDecision
  readonly reason?: string
  readonly reviewedAt: string
  readonly reviewer: string
}): RecordsHumanRequirementReviewRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "human-requirement-review" as const,
    system: options.system,
    srq: options.target.id,
    status: options.status,
    ...(options.reason ? { reason: options.reason } : {}),
    reviewedAt: options.reviewedAt,
    reviewer: options.reviewer,
    srqHash: options.target.hash,
  }
  return { id: expectedRecordId(content), ...content }
}

/**
 * Write the requirement review into the records of the workspace.
 *
 * Without a service of the records the review goes into the local store of the workspace,
 * and a service that is away takes it into the local outbox until it is back.
 */
export async function writeRequirementReview(options: {
  readonly record: RecordsHumanRequirementReviewRecord
  readonly endpoint?: string
  readonly access?: string
  readonly workspaceRoot: string
}): Promise<{ readonly queued: number }> {
  // The window of the switch stops the writers: while it is open, no review is written.
  assertSwitchWindowClosed(switchWindowPath())
  const result = await writeRecordsRecord("developer", options.record, {
    ...(options.endpoint ? { endpoint: options.endpoint } : {}),
    ...(options.access ? { access: options.access } : {}),
    workspaceRoot: options.workspaceRoot,
  })
  return { queued: result.outcome === "queued" ? 1 : 0 }
}

/** The artefact of a product requirement, of its epics and of their use cases. */
function findInPrq(
  sys: SystemAlignmentReport,
  prq: EvaluatedPrqNode,
  targetId: string,
): RequirementReviewTarget | undefined {
  const prqTarget = artefactTarget(sys, "PRQ", prq)
  if (prqTarget && prqTarget.id === targetId) return prqTarget
  for (const epic of prq.epics) {
    const epicTarget = artefactTarget(sys, "EPI", epic)
    if (epicTarget && epicTarget.id === targetId) return epicTarget
    for (const uc of epic.ucs) {
      const ucTarget = artefactTarget(sys, "UC", uc)
      if (ucTarget && ucTarget.id === targetId) return ucTarget
    }
  }
  for (const uc of prq.directUcs) {
    const ucTarget = artefactTarget(sys, "UC", uc)
    if (ucTarget && ucTarget.id === targetId) return ucTarget
  }
  return undefined
}

/**
 * The target of an artefact that lives in a file.
 *
 * The hash of the file is the hash of the text the human looked at: the artefacts carry
 * their requirements in a file, not in a row of a table.
 */
function artefactTarget(
  sys: SystemAlignmentReport,
  kind: RequirementReviewTargetKind,
  node: EvaluatedPrqNode | EvaluatedEpicNode | EvaluatedUcNode,
): RequirementReviewTarget | undefined {
  if (!node.file) return undefined
  return { kind, id: node.id, hash: hashArtefactText(sys.rootDir, node.file) }
}
