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

function renderFileList(title, files, kind) {
  if (!files || files.length === 0) return \`<h4>\${title}</h4><div class="muted">None linked</div>\`;
  const items = files.map(f => \`
    <li>
      <button type="button" class="file-item clickable" data-jump-file="\${esc(f.path)}" data-jump-kind="\${esc(kind)}">
        <span class="file-item-body">
          <span class="fname">\${esc(fileName(f.path))}</span>
          <span class="fdir">\${dirNameHtml(f.path)}</span>
        </span>
        \${f.class ? \`<span class="presence-tag">\${esc(f.class)}</span>\` : ""}
        <span class="presence-tag \${f.exists ? "" : "missing"}">\${lcSvgIcon(f.exists ? "ico-disk-present" : "ico-disk-missing")}<span>\${f.exists ? "Present" : "Missing"}</span></span>
      </button>
    </li>
  \`).join("");
  return \`<h4>\${title} (\${files.length})</h4><ul class="file-list">\${items}</ul>\`;
}

function findArtefact(sys, kind, id) {
  for (const vis of sys.visions || []) {
    if (kind === "VIS" && vis.id === id) return vis;
  }
  for (const prq of sys.prqs || []) {
    if (kind === "PRQ" && prq.id === id) return prq;
    for (const epi of prq.epics || []) {
      if (kind === "EPI" && epi.id === id) return epi;
      for (const uc of epi.ucs || []) if (kind === "UC" && uc.id === id) return uc;
    }
    for (const uc of prq.directUcs || []) if (kind === "UC" && uc.id === id) return uc;
  }
  for (const uc of sys.unattachedUcs || []) if (kind === "UC" && uc.id === id) return uc;
  return null;
}

function renderSrqOntologyCard(s) {
  const ont = typeof report !== "undefined" && report ? report.ontology : null;
  if (!ont) return "";
  // A broken ontology says so here: the contracts of the requirement cannot be read.
  if (ont.state === "invalid") {
    const problems = (ont.diagnostics || []).map(d => \`<div class="detail-check-line">\${esc(d)}</div>\`).join("");
    return \`<div class="card" data-srq-ontology="\${esc(s.id)}"><h3>Ontology &amp; Contracts</h3><div class="detail-check-line"><strong>Ontology</strong> invalid</div>\${problems}</div>\`;
  }
  const concepts = (ont.concepts || []).filter(c => (c.srqs || []).includes(s.id));
  const deps = (ont.dependsOn || []).filter(d => d.consumer === s.id);
  const reqBy = (ont.dependsOn || []).filter(d => d.provider === s.id);
  if (!concepts.length && !deps.length && !reqBy.length) return "";
  const tags = concepts.map(c => \`<span class="presence-tag" title="\${esc(c.definition)}">\${esc(c.label)}</span>\`).join(" ");
  const depHtml = deps.map(d => \`<span class="mono">\${esc(d.provider)}</span> <span class="muted">[\${esc(d.providerProject)}]</span>\`).join(", ");
  const reqHtml = reqBy.map(d => \`<span class="mono">\${esc(d.consumer)}</span> <span class="muted">[\${esc(d.consumerProject)}]</span>\`).join(", ");
  return \`<div class="card" data-srq-ontology="\${esc(s.id)}"><h3>Ontology &amp; Contracts</h3>\${tags ? \`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">\${tags}</div>\` : ""}\${depHtml ? \`<div class="detail-check-line"><strong>Depends on</strong>\${depHtml}</div>\` : ""}\${reqHtml ? \`<div class="detail-check-line"><strong>Required by</strong>\${reqHtml}</div>\` : ""}</div>\`;
}

function renderNodeDetail(sys, kind, id) {
  const node = { kind: kind, id: id };
  if (node.kind === "SRQ") {
    const s = sys.srqs.find(x => x.id === node.id);
    if (!s) return '<div class="muted">Node not found.</div>';
    // The evidence that speaks against a fulfilment is shown next to the button. It never
    // disables it: the decision is the developer's, and the evidence stays visible.
    const contradictions = contradictsFulfilment(s, sys.findings);
    // The two reviews of the requirement. They never stand in for each other, and one
    // never changes the other (SRQ-REQ-070).
    const requirement = s.requirementReview;
    const alignment = s.alignmentReview;

    return \`
      <div class="card">
        <div class="status-strip">
          <span class="telemetry-tag st-\${esc(s.alignmentState)}"><span class="telemetry-led" aria-hidden="true"></span>\${lcSvgIcon(alignmentIconId(s.alignmentState))}<span>\${esc(alignmentLabel(s.alignmentState))}</span></span>
          \${testStatusPill(s.testStatus)}
          \${s.testClass ? \`<span class="quiet-id">\${esc(s.testClass)}</span>\` : ""}
          \${s.isAiDraft ? '<span class="provenance-mark"><svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg><span>AI-drafted</span></span>' : ""}
          <span class="quiet-id">\${esc(s.id)}</span>
        </div>
        <h3 class="detail-spec-text">\${formatInlineCode(s.requirement)}</h3>
        <div class="detail-check-line"><strong>Verification</strong>\${formatInlineCode(s.verification)}</div>
        \${srqStatusExplanation(s)}

        \${renderProposalSection(sys, s.id, s.requirement)}

        <div class="detail-reviews-grid">
          <section class="review-section" data-review-kind="requirement">
            <h4>Requirement review</h4>
            <div class="review-grid">
              <div class="review-cell">
                <div class="review-cell-head"><span class="review-origin">Agent</span></div>
                <div class="review-verdict-row \${verdictToneClass(requirement.agentic)}">\${lcSvgIcon(agentIconId(requirement.agentic))}<span class="review-verdict">\${esc(requirementAgentLabel(requirement.agentic))}</span></div>
                \${requirement.agenticReview
                  ? \`<div class="review-evidence">\${esc(requirement.agenticReview.evidence)}</div>\`
                  : '<div class="muted">No audit has reviewed this requirement yet.</div>'}
              </div>
              <div class="review-cell">
                <div class="review-cell-head"><span class="review-origin">Human</span></div>
                <div class="review-verdict-row \${verdictToneClass(requirement.human)}">\${lcSvgIcon(humanIconId(requirement.human))}<span class="review-verdict">\${esc(requirementHumanLabel(requirement.human))}</span></div>
                \${requirement.review
                  ? \`<div class="review-evidence">\${esc(requirement.review.reason || "")}</div><div class="muted">Reviewed \${esc(requirement.review.reviewedAt)}\${requirement.stale ? " — text changed" : ""}</div>\`
                  : '<div class="muted">Not reviewed by you yet.</div>'}
              </div>
            </div>
            \${LIVE ? \`
            <div class="review-actions">
              <button type="button" class="primary" data-requirement-review-action="accepted" data-target="\${esc(s.id)}" title="Record that you accept this requirement as it stands.">Accept</button>
              <button type="button" class="danger" data-requirement-review-action="disputed" data-target="\${esc(s.id)}" title="Record that you dispute this requirement (review verdict only; never edits .specify/). Needs a reason.">Dispute</button>
              <input type="text" class="review-reason" maxlength="200" placeholder="Reason for the dispute (one line)" aria-label="Reason for the dispute" />
            </div>
            \` : ""}
          </section>

          <section class="review-section" data-review-kind="alignment">
            <h4>Alignment review</h4>
            <div class="review-grid">
              <div class="review-cell">
                <div class="review-cell-head"><span class="review-origin">Agent</span></div>
                <div class="review-verdict-row \${verdictToneClass(alignment.agentic)}">\${lcSvgIcon(agentIconId(alignment.agentic))}<span class="review-verdict">\${esc(alignmentAgentLabel(alignment.agentic))}</span></div>
                \${s.semanticAudit
                  ? \`<div class="review-evidence">\${esc(s.semanticAudit.reasoning)}\${s.semanticAudit.matchesCurrentHashes ? "" : " (outdated)"}</div>\`
                  : '<div class="muted">No audit has looked at this requirement yet.</div>'}
              </div>
              <div class="review-cell">
                <div class="review-cell-head"><span class="review-origin">Human</span></div>
                <div class="review-verdict-row \${verdictToneClass(alignment.human)}">\${lcSvgIcon(humanIconId(alignment.human))}<span class="review-verdict">\${esc(alignmentHumanLabel(alignment.human))}</span></div>
                \${alignment.review
                  ? \`<div class="review-evidence">\${esc(alignment.review.note || "")}</div><div class="muted">Reviewed \${esc(alignment.review.reviewedAt)}\${alignment.stale ? " — files changed" : ""}</div>\`
                  : '<div class="muted">Not judged by you yet.</div>'}
              </div>
            </div>
            \${LIVE ? \`
            <div class="review-actions">
              <button type="button" class="primary" data-review-action="fulfilled" data-srq="\${esc(s.id)}" title="Record that the code as it stands fulfils this requirement.">Mark Fulfilled</button>
              <button type="button" class="danger" data-review-action="violated" data-srq="\${esc(s.id)}" title="Record that the code as it stands does not fulfil this requirement.">Mark Violated</button>
              <input type="text" class="review-note" maxlength="500" placeholder="Optional review note..." aria-label="Optional review note" />
            </div>
            \${contradictions.length ? \`<div class="review-hint">\${esc(contradictions.join(" "))} Your decision is recorded anyway — the evidence stays visible next to it.</div>\` : ""}
            \` : ""}
          </section>
        </div>
      </div>

      \${renderReqoncileAuditCard(s, sys)}

      \${renderSrqOntologyCard(s)}

      \${renderRattorneyWipCard(s)}

      <div class="card">
        <h3>Connected Files</h3>
        \${renderFileList("Implementation", s.impl, "IMPL")}
        \${renderFileList("Tests", s.tests, "TEST")}
        \${renderFileList("Documentation", s.docs, "DOC")}

        <details class="tech">
          <summary>Technical IDs &amp; SHA-256 fingerprints</summary>
          <div class="tech-body">
            <div class="muted" style="margin-bottom:5px;">Defined in: <span class="mono">\${esc(s.file)}</span></div>
            <div class="muted" style="margin-bottom:8px;">Serves Use Case: \${esc(s.serves.join(", ") || "none")}</div>
            \${alignment.review ? \`<div class="muted" style="margin-bottom:8px;">Last reviewed: \${esc(alignment.review.reviewedAt)}</div>\` : ""}
            <table>
              <tbody>
                <tr><td>Requirement</td><td class="mono">\${esc(s.srqHash)}</td></tr>
                <tr><td>Implementation</td><td class="mono">\${esc(s.implHash)}</td></tr>
                <tr><td>Tests</td><td class="mono">\${esc(s.testHash)}</td></tr>
                <tr><td>Documentation</td><td class="mono">\${esc(s.docHash)}</td></tr>
              </tbody>
            </table>
          </div>
        </details>
      </div>
    \`;
  }

  if (node.kind === "IMPL" || node.kind === "TEST" || node.kind === "DOC") {
    const claiming = sys.srqs.filter(s =>
      (node.kind === "IMPL" && s.impl.some(f => f.path === node.id)) ||
      (node.kind === "TEST" && s.tests.some(f => f.path === node.id)) ||
      (node.kind === "DOC" && s.docs.some(f => f.path === node.id))
    );
    const isOrphan = node.kind === "IMPL" && claiming.length === 0;
    return \`
      <div class="card">
        <h3>\${esc(fileName(node.id))}</h3>
        <div class="mono muted" style="margin-bottom:12px;">\${esc(node.id)}</div>
        \${isOrphan ? explainBoxHtml("warn", "ico-st-unlinked", '<strong>No requirement covers this file yet:</strong> Link it to an existing requirement in <code>alignment.json</code>, or write a requirement for what it does.') : ""}
        <h4>Requirements connected to this file (\${claiming.length})</h4>
        \${claiming.length ? \`<ul class="file-list">\${claiming.map(s => \`<li><button type="button" class="file-item clickable" data-jump-srq="\${esc(s.id)}"><span class="file-item-body"><span class="fname">\${esc(s.requirement)}</span><span class="quiet-id">\${esc(s.id)}</span></span><span class="telemetry-tag st-\${esc(s.alignmentState)}"><span class="telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">\${esc(alignmentGlyph(s.alignmentState))}</span> \${esc(alignmentLabel(s.alignmentState))}</span></button></li>\`).join("")}</ul>\` : '<div class="muted">None</div>'}
      </div>
    \`;
  }

  if (node.kind === "VIS") {
    const v = (sys.visions || []).find(x => x.id === node.id);
    if (!v) return '<div class="muted">Node not found.</div>';
    const r = v.rollup;
    // A vision statement is not a requirement: it carries no review of its own, only the
    // health of the product requirements below it.
    return \`
      <div class="card">
        <div class="status-strip">
          <span class="telemetry-tag st-\${esc(r.state)}"><span class="telemetry-led" aria-hidden="true"></span>\${lcSvgIcon(alignmentIconId(r.state))}<span>\${esc(alignmentLabel(r.state))}</span></span>
          <span class="quiet-id">\${esc(v.id)}</span>
        </div>
        <h3>\${esc(v.title)}</h3>
        \${v.verifiedDate ? \`<div class="detail-check-line"><strong>Verified</strong>\${esc(v.verifiedDate)}</div>\` : ""}
        \${(v.draftState === "ai-generated") ? explainBoxHtml("aigen", "ico-ai-drafted", '<strong>AI-drafted (awaiting your review):</strong> This vision statement was drafted automatically and not yet accepted by you.') : ""}
        <div class="detail-kpi-grid">
          <div class="proj-kpi kpi-good"><span class="kpi-val">\${r.aligned}</span><span class="kpi-lbl">Up to date</span></div>
          <div class="proj-kpi kpi-stale"><span class="kpi-val">\${r.stale}</span><span class="kpi-lbl">Needs review</span></div>
          \${r.unimplemented ? \`<div class="proj-kpi kpi-open"><span class="kpi-val">\${r.unimplemented}</span><span class="kpi-lbl">Planned</span></div>\` : ""}
          \${r.drifted ? \`<div class="proj-kpi kpi-bad"><span class="kpi-val">\${r.drifted}</span><span class="kpi-lbl">Broken</span></div>\` : ""}
        </div>
        <h4>Product requirements below (\${v.prqs.length})</h4>
        \${v.prqs.length ? \`<ul class="file-list">\${v.prqs.map(p => \`<li><button type="button" class="file-item clickable" data-jump-prq="\${esc(p.id)}"><span class="file-item-body"><span class="fname">\${esc(p.title)}</span><span class="quiet-id">\${esc(p.id)}</span></span><span class="telemetry-tag st-\${esc(p.rollup.state)}"><span class="telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">\${esc(alignmentGlyph(p.rollup.state))}</span> \${esc(alignmentLabel(p.rollup.state))}</span></button></li>\`).join("")}</ul>\` : '<div class="muted">No product requirement names this vision statement yet.</div>'}
        <details class="tech">
          <summary>Markdown file location</summary>
          <div class="tech-body mono muted">\${esc(v.file)}</div>
        </details>
      </div>
    \`;
  }

  const art = findArtefact(sys, node.kind, node.id);
  if (art) {
    const r = art.rollup;
    // A product requirement, an epic and a use case are reviewed as requirements: the
    // alignment review belongs to the system requirements alone.
    const requirement = art.requirementReview;
    return \`
      <div class="card">
        <div class="status-strip">
          <span class="telemetry-tag st-\${esc(r.state)}"><span class="telemetry-led" aria-hidden="true"></span>\${lcSvgIcon(alignmentIconId(r.state))}<span>\${esc(alignmentLabel(r.state))}</span></span>
          <span class="quiet-id">\${esc(art.id)}</span>
        </div>
        <h3>\${esc(art.title)}</h3>
        \${art.purpose ? \`<p class="muted" style="margin:6px 0 12px;line-height:1.55;">\${esc(art.purpose)}</p>\` : ""}
        \${(art.draftState === "ai-generated" || art.aiReason) ? explainBoxHtml("aigen", "ico-ai-drafted", \`<strong>AI-drafted (awaiting your review):</strong> \${esc(art.aiReason || "Drafted automatically and not yet accepted by you.")}\`) : ""}
        <div class="detail-kpi-grid">
          <div class="proj-kpi kpi-good"><span class="kpi-val">\${r.aligned}</span><span class="kpi-lbl">Up to date</span></div>
          <div class="proj-kpi kpi-stale"><span class="kpi-val">\${r.stale}</span><span class="kpi-lbl">Needs review</span></div>
          \${r.unimplemented ? \`<div class="proj-kpi kpi-open"><span class="kpi-val">\${r.unimplemented}</span><span class="kpi-lbl">Planned</span></div>\` : ""}
          \${r.drifted ? \`<div class="proj-kpi kpi-bad"><span class="kpi-val">\${r.drifted}</span><span class="kpi-lbl">Broken</span></div>\` : ""}
          \${r.aiGenerated ? \`<div class="proj-kpi kpi-ai"><span class="kpi-val">\${r.aiGenerated}</span><span class="kpi-lbl">AI-drafted</span></div>\` : ""}
        </div>
        <section class="review-section" data-review-kind="requirement">
          <h4>Requirement review</h4>
          <div class="review-grid">
            <div class="review-cell">
              <div class="review-cell-head"><span class="review-origin">Agent</span></div>
              <div class="review-verdict-row \${verdictToneClass(requirement.agentic)}">\${lcSvgIcon(agentIconId(requirement.agentic))}<span class="review-verdict">\${esc(requirementAgentLabel(requirement.agentic))}</span></div>
              \${requirement.agenticReview
                ? \`<div class="review-evidence">\${esc(requirement.agenticReview.evidence)}</div>\`
                : '<div class="muted">No audit has reviewed this requirement yet.</div>'}
            </div>
            <div class="review-cell">
              <div class="review-cell-head"><span class="review-origin">Human</span></div>
              <div class="review-verdict-row \${verdictToneClass(requirement.human)}">\${lcSvgIcon(humanIconId(requirement.human))}<span class="review-verdict">\${esc(requirementHumanLabel(requirement.human))}</span></div>
              \${requirement.review
                ? \`<div class="review-evidence">\${esc(requirement.review.reason || "")}</div><div class="muted">Reviewed \${esc(requirement.review.reviewedAt)}\${requirement.stale ? " — text changed" : ""}</div>\`
                : '<div class="muted">Not reviewed by you yet.</div>'}
            </div>
          </div>
          \${LIVE ? \`
          <div class="review-actions">
            <button type="button" class="primary" data-requirement-review-action="accepted" data-target="\${esc(art.id)}" title="Record that you accept this requirement as it stands.">Accept</button>
            <button type="button" class="danger" data-requirement-review-action="disputed" data-target="\${esc(art.id)}" title="Record that you dispute this requirement (review verdict only; never edits .specify/). Needs a reason.">Dispute</button>
            <input type="text" class="review-reason" maxlength="200" placeholder="Reason for the dispute (one line)" aria-label="Reason for the dispute" />
          </div>
          \` : ""}
        </section>
        \${renderProposalSection(sys, art.id, art.title + " (" + art.file + ")")}
        <details class="tech">
          <summary>Markdown file location</summary>
          <div class="tech-body mono muted">\${esc(art.file)}</div>
        </details>
      </div>

      \${renderRattorneyWipCard(art)}
    \`;
  }
  return '<div class="muted">Node not found.</div>';
}

function renderInstructionScopeCard(scope, kind, title, targetId) {
  const rules = scope.rulesPath
    ? \`<div class="scope-stat"><span>Rules</span><span><span class="state-glyph" aria-hidden="true">\${presenceGlyph(scope.rulesExists)}</span> \${scope.rulesExists ? "present" : "missing"}</span></div>\`
    : \`<div class="scope-stat"><span>Rules</span><span class="muted">none declared</span></div>\`;
  const skills = (scope.skills && scope.skills.length)
    ? \`<div class="skill-pills">\${scope.skills.map(s => \`<span class="skill-pill \${s.exists ? "" : "missing"}" title="\${esc(s.path)}"><span class="state-glyph" aria-hidden="true">\${presenceGlyph(s.exists)}</span> \${esc(s.id)}</span>\`).join("")}</div>\`
    : \`<div class="muted" style="font-size:12.5px;margin-top:6px;">No skills in this scope</div>\`;
  // A named scope is addressed by its name: the phrase is what reaches it, and a card that
  // hides the phrase teaches the short form that does not work.
  const name = scope.name ? \`<span class="scope-name">\${esc(scope.name)}</span>\` : "";
  const phrase = (kind === "use" && scope.name)
    ? \`<div class="scope-stat"><span>Reach it with</span><span class="mono">use \${esc(targetId)} \${esc(scope.name)}</span></div>\`
    : "";
  return \`
    <div class="scope-card">
      <div class="scope-card-head"><span class="scope-kind scope-kind-\${kind}">\${kind}</span><span>\${esc(title)}</span>\${name}</div>
      \${rules}
      \${phrase}
      <div class="scope-stat"><span>Conditional instructions</span><span>\${scope.instructionCount}</span></div>
      <div class="scope-stat"><span>MCP servers</span><span>\${scope.mcpServerCount}</span></div>
      \${skills}
    </div>
  \`;
}

function renderInstructionSetPanel(sys) {
  // The switch in the top bar owns the visibility: the panel follows it.
  // NOTE: the guard is inline because the test sandboxes run this function alone.
  if (typeof extVisible !== "undefined" && !extVisible.rizzstructions) return "";
  const set = sys.instructionSet;
  if (!set) return "";
  const editLink = set.uiUrl
    ? \`<a class="docs-link" href="\${esc(set.uiUrl)}" target="_blank" rel="noopener noreferrer">Edit in Rizzstructions</a>\`
    : "";
  const head = \`<div class="card-head"><h3>Project Handbook (rizzstructions)</h3>\${editLink}</div>\`;

  if (!set.linked) {
    return \`
      <div class="card">
        \${head}
        \${explainBoxHtml("", "ico-st-planned", \`No rizzstructions target linked (<span class="mono">\${esc(set.targetId)}</span>)\`)}
      </div>
    \`;
  }

  const develop = set.develop
    ? renderInstructionScopeCard(set.develop, "develop", "Develop (Work ON)", set.targetId)
    : \`<div class="scope-card"><div class="muted" style="font-size:12.5px;">No develop scope</div></div>\`;
  const use = set.use
    ? renderInstructionScopeCard(set.use, "use", "Use (Usage manual)", set.targetId)
    : \`<div class="scope-card">
        <div class="muted" style="font-size:12.5px;">No use scope defined yet</div>
      </div>\`;

  const missing = (set.missingFiles && set.missingFiles.length)
    ? explainBoxHtml("warn", "ico-disk-missing", \`<strong>Declared files missing:</strong> \${set.missingFiles.map(f => \`<span class="mono">\${esc(f.path)}</span>\`).join(", ")}\`)
    : "";

  // The domains this project handbook brings along: they cross the projects, so they are named, not listed.
  const domains = (set.domains && set.domains.length)
    ? \`<div class="scope-stat"><span>Domains</span><span class="skill-pills">\${set.domains.map(d => \`<a class="skill-pill" href="\${esc(domainStudioLink(set.uiUrl, d))}" target="_blank" rel="noopener noreferrer">\${esc(d)}</a>\`).join("")}</span></div>\`
    : "";

  return \`
    <div class="card">
      \${head}
      <div class="scope-cards">
        \${develop}
        \${use}
      </div>
      \${domains}
    </div>
  \`;
}

/**
 * The deep link into the studio for one domain.
 *
 * The studio knows the domain by its id in the hash; the link is only useful when the
 * workspace configures a studio at all.
 */
`
