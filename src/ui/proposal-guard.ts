import { currentTargetHashes } from "../core/target-hashes.js"
import type { RecordsReplayGuard } from "../records/offline-cache.js"

/**
 * The guard that holds a queued acceptance back when it no longer fits.
 *
 * The service cannot know that the text of a requirement changed while the decision was
 * waiting: it holds the proposal and the decision, not the workspace of the developer.
 * The client knows both, so the client is the one that refuses the delivery — and a
 * refused delivery is parked as a conflict and shown to the developer (SRQ-REQ-079).
 *
 * Only the **acceptance** is held back: it is the one decision that leads to a change.
 * A rejection changes nothing, so it reaches the service even when the text moved on
 * (the wording of SRQ-REQ-079, approved on 2026-12-04).
 *
 * The hashes are read once and then kept: the texts of a workspace do not change while
 * a request is answered.
 */
export function proposalReplayGuard(workspaceRoot: string): RecordsReplayGuard {
  let hashes: Map<string, string> | undefined
  return async (record) => {
    if (record.kind !== "proposal-decision") return { ok: true }
    if (record.status !== "accepted") return { ok: true }
    hashes ??= currentTargetHashes(workspaceRoot)
    const current = hashes.get(record.target)
    // A target that the workspace does not know has no facts to compare with: the
    // service judges the decision, not the guard.
    if (current === undefined || current === record.facts) return { ok: true }
    return {
      ok: false,
      reason: `the facts of ${record.target} have changed since the acceptance was made`,
    }
  }
}
