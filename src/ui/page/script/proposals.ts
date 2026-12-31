/**
 * The proposals of a requirement: the card of a proposal and the decision about it.
 *
 * A proposal stands next to the requirement it changes: the card shows the text of today
 * beside the proposed text, the state of the proposal and the buttons that decide it.
 * A stale proposal cannot be accepted — the facts the proposal was made on do not hold
 * any more (SRQ-REQ-074) — but it can still be rejected, because a rejection changes
 * nothing and it is the only way to close a proposal that no longer fits.
 */
export const SCRIPT_PROPOSALS = `function proposalsOfSystem(sysId) {
  const list = (proposals && proposals[sysId]) || [];
  return Array.isArray(list) ? list : [];
}

function proposalsOfTarget(sysId, targetId) {
  return proposalsOfSystem(sysId).filter(p => p.target === targetId);
}

/** What the card says about the state of a proposal. */
function proposalStateLabel(p) {
  if (p.decision) return p.decision.status === "accepted" ? "Accepted" : "Rejected";
  if (p.stale) return "Stale";
  return "Open";
}

/** The mark that carries the state of a proposal. */
function proposalStateClass(p) {
  if (p.decision) return p.decision.status === "accepted" ? "st-aligned" : "st-drifted";
  if (p.stale) return "st-stale";
  return "st-unimplemented";
}

/**
 * The section of the proposals of one requirement.
 *
 * A requirement without a proposal shows nothing: the section is the answer to the
 * question "what did the agents propose about this?", and the answer may be nothing.
 */
function renderProposalSection(sys, targetId, currentText) {
  const list = proposalsOfTarget(sys.id, targetId);
  if (!list.length) return "";
  return \`
    <section class="lc-cell review-section" data-review-kind="proposal">
      <h4>Proposals (\${list.length})</h4>
      \${list.map(p => renderProposalCard(sys, p, currentText)).join("")}
    </section>
  \`;
}

function renderProposalCard(sys, p, currentText) {
  const decision = p.decision;
  const parked = decision && decision.place === "parked";
  const waiting = decision && decision.place === "outbox";
  // A stale proposal keeps the reject button: it may not be accepted any more, but it can
  // be closed (SRQ-REQ-074).
  const canAccept = !decision && !p.stale && LIVE;
  const canReject = !decision && LIVE;
  return \`
    <div class="lc-decision-card proposal-card">
      <div class="lc-decision-main">
        <span class="lc-decision-eyebrow">Requirement proposal</span>
        <div class="status-strip">
          <span class="lc-telemetry-tag telemetry-tag \${esc(proposalStateClass(p))}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>\${esc(proposalStateLabel(p))}</span>
          <span class="lc-mono lc-small-print quiet-id">\${esc(p.id)}</span>
        </div>
        <div class="lc-small-print muted">Proposed by \${esc(p.proposer)} on \${esc(p.proposedAt)} — \${esc(p.reason)}</div>
        <div class="lc-comparison proposal-grid">
          <div class="lc-cell proposal-cell"><span class="lc-group-label review-origin">Current</span><div class="lc-comparison-text proposal-text">\${esc(currentText)}</div></div>
          <div class="lc-cell is-proposed proposal-cell"><span class="lc-group-label review-origin">Proposed</span><div class="lc-comparison-text proposal-text">\${esc(p.newText)}</div></div>
        </div>
        \${p.stale ? '<div class="lc-explain-box explain-box warn"><p><span class="lc-explain-label">Stale:</span> The text of the requirement changed since this proposal was made, so it cannot be accepted — it can still be rejected.</p></div>' : ""}
        \${parked ? \`<div class="lc-explain-box explain-box warn"><p><span class="lc-explain-label">Parked as a conflict:</span> \${esc(decision.parkedReason || "The decision does not fit any more.")}</p></div>\` : ""}
        \${waiting ? '<div class="lc-small-print muted">The decision waits in the local outbox until the service of the records is back.</div>' : ""}
        \${decision && decision.reason ? \`<div class="lc-small-print muted">Reason: \${esc(decision.reason)}</div>\` : ""}
      </div>
      \${canAccept || canReject ? \`
      <aside class="lc-decision-answers" aria-label="Proposal decision">
        \${canAccept ? \`<button type="button" class="lc-button lc-button-primary primary" data-proposal-action="accepted" data-proposal="\${esc(p.id)}" title="Accept the proposed text.">Accept</button>\` : ""}
        \${canReject ? \`<button type="button" class="lc-button lc-button-danger" data-proposal-action="rejected" data-proposal="\${esc(p.id)}" title="Reject the proposal; a rejection needs a reason.">Reject</button>\` : ""}
        \${canReject ? '<input type="text" class="lc-input proposal-reason" maxlength="200" placeholder="Reason for rejection" aria-label="Reason for the rejection" />' : ""}
      </aside>
      \` : ""}
    </div>
  \`;
}

/**
 * Send the decision about a proposal to the server.
 *
 * The decision belongs to one proposal, so the button carries the id of the proposal. The
 * reason of a rejection belongs to the window the button sits in, so that two open
 * windows never send each other's reason — and a rejection without a reason is refused
 * before it is sent.
 */
function wireProposalDecisionButton(button, sys, status) {
  if (!button) return;
  button.addEventListener("click", async () => {
    const proposalId = button.dataset.proposal;
    const reason = (button.closest(".float-win")?.querySelector(".proposal-reason")?.value || "").trim();
    if (status === "rejected" && !reason) {
      toast("A rejected proposal needs a reason.", true);
      return;
    }
    const payload = { systemId: sys.id, proposalId, status, ...(reason ? { reason } : {}) };
    const wasDisabled = button.disabled;
    button.disabled = true;
    button.dataset.pending = "true";
    try {
      const res = await fetch("/api/proposal-decision", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": CSRF }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (res.status === 401 && AUTH_ENABLED && typeof openAuthDialog === "function") {
          openAuthDialog(data.error || "Sign in to save your decision.");
        }
        toast(data.error || "The decision could not be saved.", true);
        return;
      }
      report = data.report;
      proposals = data.proposals || {};
      toast(data.queued
        ? "The decision waits in the local outbox until the service of the records is back."
        : (status === "accepted" ? "Proposal accepted." : "Proposal rejected."));
      renderAll(false);
    } catch (err) {
      toast("The decision could not be sent: " + (err && err.message ? err.message : String(err)), true);
    } finally {
      button.disabled = wasDisabled;
      delete button.dataset.pending;
    }
  });
}

`
