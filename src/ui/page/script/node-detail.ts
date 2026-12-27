/**
 * The window of a node: the card, the rules that govern it, the actions.
 *
 * The card of a requirement carries its state, its verification, the
 * explanation of the state and the buttons that judge it. The two reviews of
 * a requirement stand in two sections of their own: the requirement review and
 * the alignment review, each of them with the verdict of the human and the
 * verdict of the agent beside each other.
 */
export const SCRIPT_NODE_DETAIL = `function lcSvgIcon(id) {
  return \`<svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#\${id}"/></svg>\`;
}
function alignmentIconId(st) {
  if (st === "aligned") return "ico-st-aligned";
  if (st === "drifted") return "ico-st-drifted";
  if (st === "unimplemented") return "ico-st-planned";
  if (st === "orphan") return "ico-st-unlinked";
  if (st === "ai-generated") return "ico-ai-drafted";
  return "ico-st-stale";
}
function agentIconId(st) {
  if (st === "sound" || st === "aligned") return "ico-st-aligned";
  if (st === "flawed" || st === "drifted") return "ico-st-drifted";
  return "ico-st-planned";
}
function humanIconId(st) {
  if (st === "accepted" || st === "fulfilled") return "ico-hr-fulfilled";
  if (st === "disputed" || st === "violated") return "ico-hr-violated";
  if (st === "unavailable") return "ico-hr-unavailable";
  return "ico-hr-unreviewed";
}
function verdictToneClass(st) {
  if (st === "sound" || st === "aligned" || st === "accepted" || st === "fulfilled") return "rv-good";
  if (st === "flawed" || st === "drifted" || st === "disputed" || st === "violated") return "rv-bad";
  return "rv-muted";
}
function verdictToneAttr(st) {
  if (st === "sound" || st === "aligned" || st === "accepted" || st === "fulfilled") return ' data-tone="good"';
  if (st === "flawed" || st === "drifted" || st === "disputed" || st === "violated") return ' data-tone="bad"';
  return "";
}

function renderFileList(title, files, kind) {
  if (!files || files.length === 0) return \`<h4>\${title}</h4><div class="lc-small-print muted">None linked</div>\`;
  const items = files.map(f => \`
    <li>
      <button type="button" class="lc-row file-item clickable" data-jump-file="\${esc(f.path)}" data-jump-kind="\${esc(kind)}">
        <span class="lc-row-main file-item-body">
          <span class="lc-row-name fname">\${esc(fileName(f.path))}</span>
          <span class="lc-row-detail fdir">\${dirNameHtml(f.path)}</span>
        </span>
        \${f.class ? \`<span class="lc-meta-chip presence-tag">\${esc(f.class)}</span>\` : ""}
        <span class="lc-meta-chip presence-tag \${f.exists ? "" : "missing"}"\${f.exists ? "" : ' data-tone="bad"'}>\${lcSvgIcon(f.exists ? "ico-disk-present" : "ico-disk-missing")}<span>\${f.exists ? "Present" : "Missing"}</span></span>
      </button>
    </li>
  \`).join("");
  return \`<h4>\${title} (\${files.length})</h4><ul class="lc-row-list file-list">\${items}</ul>\`;
}

function renderRequirementReviewSection(targetId, requirement) {
  return \`
    <section class="lc-cell review-section" data-review-kind="requirement">
      <h4>Requirement review</h4>
      <div class="review-grid">
        <div class="lc-verdict-cell review-cell"\${verdictToneAttr(requirement.agentic)}>
          <div class="review-cell-head"><span class="lc-group-label review-origin">Agent</span></div>
          <div class="lc-verdict-line review-verdict-row \${verdictToneClass(requirement.agentic)}">\${lcSvgIcon(agentIconId(requirement.agentic))}<span class="review-verdict">\${esc(requirementAgentLabel(requirement.agentic))}</span></div>
          \${requirement.agenticReview
            ? \`<div class="lc-small-print review-evidence">\${esc(requirement.agenticReview.evidence)}</div>\`
            : '<div class="lc-small-print muted">No audit has reviewed this requirement yet.</div>'}
        </div>
        <div class="lc-verdict-cell review-cell"\${verdictToneAttr(requirement.human)}>
          <div class="review-cell-head"><span class="lc-group-label review-origin">Human</span></div>
          <div class="lc-verdict-line review-verdict-row \${verdictToneClass(requirement.human)}">\${lcSvgIcon(humanIconId(requirement.human))}<span class="review-verdict">\${esc(requirementHumanLabel(requirement.human))}</span></div>
          \${requirement.review
            ? \`<div class="lc-small-print review-evidence">\${esc(requirement.review.reason || "")}</div><div class="lc-small-print muted">Reviewed \${esc(requirement.review.reviewedAt)}\${requirement.stale ? " — text changed (outdated)" : ""}</div>\`
            : '<div class="lc-small-print muted">Not reviewed by you yet.</div>'}
        </div>
      </div>
      \${LIVE ? \`
      <div class="review-actions">
        <button type="button" class="lc-button lc-button-primary primary" data-requirement-review-action="accepted" data-target="\${esc(targetId)}" title="Record that you accept this requirement as it stands.">Accept</button>
        <button type="button" class="lc-button lc-button-danger danger" data-requirement-review-action="disputed" data-target="\${esc(targetId)}" title="Record that you dispute this requirement (review verdict only; never edits .specify/). Needs a reason.">Dispute</button>
        <input type="text" class="lc-input review-reason" maxlength="200" placeholder="Reason for the dispute (one line)" aria-label="Reason for the dispute" />
      </div>
      \` : ""}
    </section>
  \`;
}

function renderSrqOntologyCard(s) {
  const ont = typeof report !== "undefined" && report ? report.ontology : null;
  if (!ont) return "";
  // A broken ontology says so here: the contracts of the requirement cannot be read.
  if (ont.state === "invalid") {
    const problems = (ont.diagnostics || []).map(d => \`<div class="detail-check-line">\${esc(d)}</div>\`).join("");
    return \`<div class="lc-card card" data-srq-ontology="\${esc(s.id)}"><h3>Ontology &amp; Contracts</h3><div class="detail-check-line"><strong>Ontology</strong> invalid</div>\${problems}</div>\`;
  }
  const concepts = (ont.concepts || []).filter(c => (c.srqs || []).includes(s.id));
  const deps = (ont.dependsOn || []).filter(d => d.consumer === s.id);
  const reqBy = (ont.dependsOn || []).filter(d => d.provider === s.id);
  if (!concepts.length && !deps.length && !reqBy.length) return "";
  const tags = concepts.map(c => \`<span class="lc-meta-chip presence-tag" title="\${esc(c.definition)}">\${esc(c.label)}\${c.authority === s.id ? " (authority)" : ""}</span>\`).join(" ");
  const depHtml = deps.map(d => \`<span class="lc-mono mono">\${esc(d.provider)}</span> <span class="lc-small-print muted">[\${esc(d.providerProject)}]</span>\${d.contract ? \` — \${esc(d.contract)}\` : ""}\`).join(", ");
  const reqHtml = reqBy.map(d => \`<span class="lc-mono mono">\${esc(d.consumer)}</span> <span class="lc-small-print muted">[\${esc(d.consumerProject)}]</span>\${d.contract ? \` — \${esc(d.contract)}\` : ""}\`).join(", ");
  return \`<div class="lc-card card" data-srq-ontology="\${esc(s.id)}"><h3>Ontology &amp; Contracts</h3>\${tags ? \`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">\${tags}</div>\` : ""}\${depHtml ? \`<div class="detail-check-line"><strong>Depends on</strong> \${depHtml}</div>\` : ""}\${reqHtml ? \`<div class="detail-check-line"><strong>Required by</strong> \${reqHtml}</div>\` : ""}</div>\`;
}

function rattorneyTasksLink(sys, queryId) {
  if (typeof extVisible !== "undefined" && !extVisible.rattorney) return "";
  const raw = sys && sys.rattorney && sys.rattorney.uiUrl ? String(sys.rattorney.uiUrl) : "";
  const base = raw.split("#")[0].split("?")[0].replace(/\\/+$/, "");
  if (!base || !queryId) return "";
  const href = base + "/?project=" + encodeURIComponent(sys.id) + "&q=" + encodeURIComponent(queryId);
  return \`<a class="lc-docs-link docs-link" href="\${esc(href)}" target="_blank" rel="noopener noreferrer">Tasks in rattorney</a>\`;
}

function renderSrqNodeDetail(sys, s) {
  // The evidence that speaks against a fulfilment is shown next to the button. It never
  // disables it: the decision is the developer's, and the evidence stays visible.
  const contradictions = contradictsFulfilment(s, sys.findings);
  // The two reviews of the requirement. They never stand in for each other, and one
  // never changes the other (SRQ-REQ-070).
  const requirement = s.requirementReview;
  const alignment = s.alignmentReview;

  return \`
    <div class="lc-card card">
      <div class="status-strip">
        <span class="lc-telemetry-tag telemetry-tag st-\${esc(s.alignmentState)}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>\${lcSvgIcon(alignmentIconId(s.alignmentState))}<span>\${esc(alignmentLabel(s.alignmentState))}</span></span>
        \${testStatusPill(s.testStatus)}
        \${s.testClass ? \`<span class="lc-mono lc-small-print quiet-id">\${esc(s.testClass)}</span>\` : ""}
        \${s.isAiDraft ? '<span class="lc-provenance-mark provenance-mark"><svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg><span>AI-drafted</span></span>' : ""}
        <span class="lc-mono lc-small-print quiet-id">\${esc(s.id)}</span>
        \${rattorneyTasksLink(sys, s.id)}
      </div>
      <h3 class="detail-spec-text">\${formatInlineCode(s.requirement)}</h3>
      <div class="detail-check-line"><strong>Verification</strong> \${formatInlineCode(s.verification)}</div>
      \${srqStatusExplanation(s)}

      \${renderProposalSection(sys, s.id, s.requirement)}

      <div class="detail-reviews-grid">
        \${renderRequirementReviewSection(s.id, requirement)}

        <section class="lc-cell review-section" data-review-kind="alignment">
          <h4>Alignment review</h4>
          <div class="review-grid">
            <div class="lc-verdict-cell review-cell"\${verdictToneAttr(alignment.agentic)}>
              <div class="review-cell-head"><span class="lc-group-label review-origin">Agent</span></div>
              <div class="lc-verdict-line review-verdict-row \${verdictToneClass(alignment.agentic)}">\${lcSvgIcon(agentIconId(alignment.agentic))}<span class="review-verdict">\${esc(alignmentAgentLabel(alignment.agentic))}</span></div>
              \${s.semanticAudit
                ? \`<div class="lc-small-print review-evidence">\${esc(s.semanticAudit.reasoning)}\${s.semanticAudit.matchesCurrentHashes ? "" : " (outdated)"}</div>\`
                : '<div class="lc-small-print muted">No audit has looked at this requirement yet.</div>'}
            </div>
            <div class="lc-verdict-cell review-cell"\${verdictToneAttr(alignment.human)}>
              <div class="review-cell-head"><span class="lc-group-label review-origin">Human</span></div>
              <div class="lc-verdict-line review-verdict-row \${verdictToneClass(alignment.human)}">\${lcSvgIcon(humanIconId(alignment.human))}<span class="review-verdict">\${esc(alignmentHumanLabel(alignment.human))}</span></div>
              \${alignment.review
                ? \`<div class="lc-small-print review-evidence">\${esc(alignment.review.note || "")}</div><div class="lc-small-print muted">Reviewed \${esc(alignment.review.reviewedAt)}\${alignment.stale ? " — outdated" : ""}</div>\`
                : '<div class="lc-small-print muted">Not judged by you yet.</div>'}
            </div>
          </div>
          \${LIVE ? \`
          <div class="review-actions">
            <button type="button" class="lc-button lc-button-primary primary" data-review-action="fulfilled" data-srq="\${esc(s.id)}" title="Record that the code as it stands fulfils this requirement.">Mark Fulfilled</button>
            <button type="button" class="lc-button lc-button-danger danger" data-review-action="violated" data-srq="\${esc(s.id)}" title="Record that the code as it stands does not fulfil this requirement.">Mark Violated</button>
            <input type="text" class="lc-input review-note" maxlength="500" placeholder="Optional review note..." aria-label="Optional review note" />
          </div>
          \${contradictions.length ? \`<div class="lc-small-print review-hint">\${esc(contradictions.join(" "))} Your decision is recorded anyway — the evidence stays visible next to it.</div>\` : ""}
          \` : ""}
        </section>
      </div>
    </div>

    \${renderReqoncileAuditCard(s, sys)}

    \${renderSrqOntologyCard(s)}

    \${renderRattorneyWipCard(s)}

    <div class="lc-card card">
      <h3>Connected Files</h3>
      \${renderFileList("Implementation", s.impl, "IMPL")}
      \${renderFileList("Tests", s.tests, "TEST")}
      \${renderFileList("Documentation", s.docs, "DOC")}

      <details class="lc-disclosure tech">
        <summary>Technical IDs &amp; SHA-256 fingerprints</summary>
        <div class="lc-disclosure-body tech-body">
          <div class="lc-small-print muted" style="margin-bottom:5px;">Defined in: <span class="lc-mono mono">\${esc(s.file)}</span></div>
          <div class="lc-small-print muted" style="margin-bottom:8px;">Serves Use Case: \${esc(s.serves.join(", ") || "none")}</div>
          \${alignment.review ? \`<div class="lc-small-print muted" style="margin-bottom:8px;">Last reviewed: \${esc(alignment.review.reviewedAt)}</div>\` : ""}
          <table class="lc-table">
            <tbody>
              <tr><td>Requirement</td><td class="lc-mono mono">\${esc(s.srqHash)}</td></tr>
              <tr><td>Implementation</td><td class="lc-mono mono">\${esc(s.implHash)}</td></tr>
              <tr><td>Tests</td><td class="lc-mono mono">\${esc(s.testHash)}</td></tr>
              <tr><td>Documentation</td><td class="lc-mono mono">\${esc(s.docHash)}</td></tr>
            </tbody>
          </table>
        </div>
      </details>
    </div>
  \`;
}

function renderNodeDetail(sys, kind, id) {
  const node = { kind: kind, id: id };
  if (node.kind === "SRQ") {
    const s = sys.srqs.find(x => x.id === node.id);
    if (!s) return '<div class="lc-small-print muted">Node not found.</div>';
    return renderSrqNodeDetail(sys, s);
  }
  if (node.kind === "IMPL" || node.kind === "TEST" || node.kind === "DOC") {
    return renderFileNodeDetail(sys, node);
  }
  if (node.kind === "VIS") {
    return renderVisionNodeDetail(sys, node.id);
  }
  return renderArtefactNodeDetail(sys, node.kind, node.id);
}
`
