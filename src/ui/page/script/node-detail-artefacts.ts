/**
 * Non-SRQ node detail renderers: linked files, vision statements, and higher-level
 * requirement artefacts (PRQ, EPI, UC).
 *
 * Kept separate from `node-detail.ts` so SRQ review rendering and upper-tier / file
 * detail cards each stay focused while sharing `renderRequirementReviewSection`.
 */
export const SCRIPT_NODE_DETAIL_ARTEFACTS = `function findArtefact(sys, kind, id) {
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

function renderFileNodeDetail(sys, node) {
  const claiming = sys.srqs.filter(s =>
    (node.kind === "IMPL" && s.impl.some(f => f.path === node.id)) ||
    (node.kind === "TEST" && s.tests.some(f => f.path === node.id)) ||
    (node.kind === "DOC" && s.docs.some(f => f.path === node.id))
  );
  const isOrphan = node.kind === "IMPL" && claiming.length === 0;
  return \`
    <div class="lc-card card">
      <h3>\${esc(fileName(node.id))}</h3>
      <div class="lc-mono lc-small-print mono muted" style="margin-bottom:12px;">\${esc(node.id)}</div>
      \${isOrphan ? explainBoxHtml("warn", "ico-st-unlinked", '<strong>No requirement covers this file yet:</strong> Link it to an existing requirement in <code>alignment.json</code>, or write a requirement for what it does.') : ""}
      <h4>Requirements connected to this file (\${claiming.length})</h4>
      \${claiming.length ? \`<ul class="lc-row-list file-list">\${claiming.map(s => \`<li><button type="button" class="lc-row file-item clickable" data-jump-srq="\${esc(s.id)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(s.requirement)}</span><span class="lc-row-detail quiet-id">\${esc(s.id)}</span></span><span class="lc-telemetry-tag telemetry-tag st-\${esc(s.alignmentState)}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">\${esc(alignmentGlyph(s.alignmentState))}</span> \${esc(alignmentLabel(s.alignmentState))}</span></button></li>\`).join("")}</ul>\` : '<div class="lc-small-print muted">None</div>'}
    </div>
  \`;
}

function renderVisionNodeDetail(sys, id) {
  const v = (sys.visions || []).find(x => x.id === id);
  if (!v) return '<div class="lc-small-print muted">Node not found.</div>';
  const r = v.rollup;
  // A vision statement is not a requirement: it carries no review of its own, only the
  // health of the product requirements below it.
  return \`
    <div class="lc-card card">
      <div class="status-strip">
        <span class="lc-telemetry-tag telemetry-tag st-\${esc(r.state)}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>\${lcSvgIcon(alignmentIconId(r.state))}<span>\${esc(alignmentLabel(r.state))}</span></span>
        <span class="lc-mono lc-small-print quiet-id">\${esc(v.id)}</span>
      </div>
      <h3>\${esc(v.title)}</h3>
      \${v.verifiedDate ? \`<div class="detail-check-line"><strong>Verified</strong> \${esc(v.verifiedDate)}</div>\` : ""}
      \${(v.draftState === "ai-generated") ? explainBoxHtml("aigen", "ico-ai-drafted", '<strong>AI-drafted (awaiting your review):</strong> This vision statement was drafted automatically and not yet accepted by you.') : ""}
      <div class="detail-kpi-grid">
        <div class="lc-kpi proj-kpi kpi-good" data-tone="good"><span class="lc-kpi-val kpi-val">\${r.aligned}</span><span class="lc-kpi-lbl kpi-lbl">Up to date</span></div>
        <div class="lc-kpi proj-kpi kpi-stale" data-tone="warn"><span class="lc-kpi-val kpi-val">\${r.stale}</span><span class="lc-kpi-lbl kpi-lbl">Needs review</span></div>
        \${r.unimplemented ? \`<div class="lc-kpi proj-kpi kpi-open" data-tone="open"><span class="lc-kpi-val kpi-val">\${r.unimplemented}</span><span class="lc-kpi-lbl kpi-lbl">Planned</span></div>\` : ""}
        \${r.drifted ? \`<div class="lc-kpi proj-kpi kpi-bad" data-tone="bad"><span class="lc-kpi-val kpi-val">\${r.drifted}</span><span class="lc-kpi-lbl kpi-lbl">Broken</span></div>\` : ""}
      </div>
      <h4>Product requirements below (\${v.prqs.length})</h4>
      \${v.prqs.length ? \`<ul class="lc-row-list file-list">\${v.prqs.map(p => \`<li><button type="button" class="lc-row file-item clickable" data-jump-prq="\${esc(p.id)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(p.title)}</span><span class="lc-row-detail quiet-id">\${esc(p.id)}</span></span><span class="lc-telemetry-tag telemetry-tag st-\${esc(p.rollup.state)}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">\${esc(alignmentGlyph(p.rollup.state))}</span> \${esc(alignmentLabel(p.rollup.state))}</span></button></li>\`).join("")}</ul>\` : '<div class="lc-small-print muted">No product requirement names this vision statement yet.</div>'}
      <details class="lc-disclosure tech">
        <summary>Markdown file location</summary>
        <div class="lc-disclosure-body tech-body lc-mono mono muted">\${esc(v.file)}</div>
      </details>
    </div>
  \`;
}

function renderAgenticStateBadge(agentic) {
  if (!agentic) return "";
  const st = agentic.status || "not-audited";
  if (st === "not-audited") {
    return \`<span class="lc-telemetry-tag telemetry-tag st-unimplemented" data-agentic-state="not-audited"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span>Agentic: not-audited</span></span>\`;
  }
  const conf = typeof agentic.confidence === "number" ? \` \${agentic.confidence}%\` : "";
  if (st === "outdated") {
    const last = agentic.verdict ? \` (\${agentic.verdict}\${conf})\` : "";
    return \`<span class="lc-telemetry-tag telemetry-tag st-stale" data-agentic-state="outdated"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span>Agentic: outdated\${esc(last)}</span></span>\`;
  }
  const cls = st === "aligned" ? "st-aligned" : "st-drifted";
  return \`<span class="lc-telemetry-tag telemetry-tag \${cls}" data-agentic-state="\${esc(st)}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span>Agentic: \${esc(st)}\${esc(conf)}</span></span>\`;
}

function findWorkflowAcrossSystems(sys, wfId) {
  const local = (sys && sys.workflows || []).find(w => w.id === wfId);
  if (local) return { sys: sys, wf: local };
  const systems = (typeof report !== "undefined" && report && report.systems) ? report.systems : [];
  for (const other of systems) {
    const found = (other.workflows || []).find(w => w.id === wfId);
    if (found) return { sys: other, wf: found };
  }
  return null;
}

function findRequirementOwnerSystem(sys, reqId) {
  const hasReq = (candidate) => {
    if (!candidate) return false;
    if (reqId.startsWith("SRQ-")) return (candidate.srqs || []).some(s => s.id === reqId);
    if (reqId.startsWith("UC-")) return Boolean(findArtefact(candidate, "UC", reqId));
    if (reqId.startsWith("PRQ-")) return (candidate.prqs || []).some(p => p.id === reqId);
    if (reqId.startsWith("VIS-")) return (candidate.visions || []).some(v => v.id === reqId);
    return false;
  };
  if (hasReq(sys)) return sys;
  const systems = (typeof report !== "undefined" && report && report.systems) ? report.systems : [];
  for (const other of systems) {
    if (hasReq(other)) return other;
  }
  return sys;
}

function renderWorkflowsSection(sys, workflowIds) {
  if (!workflowIds || !workflowIds.length) return "";
  const items = workflowIds
    .map(id => findWorkflowAcrossSystems(sys, id))
    .filter(Boolean);
  if (!items.length) return "";
  const rows = items.map(entry => {
    const wf = entry.wf;
    const ownerSys = entry.sys;
    const isCrossProject = ownerSys && sys && ownerSys.id !== sys.id;
    const missingProof = (wf.proofs || []).some(p => !p.exists);
    const untaggedProof = (wf.proofs || []).some(p => p.exists && !p.tagged);
    const tone = !wf.valid || missingProof ? "bad" : untaggedProof ? "warn" : "good";
    const statusLabel = !wf.valid || missingProof ? "Invalid" : untaggedProof ? "Untagged" : "Valid";
    const ownerAttr = ownerSys ? \` data-jump-workflow-project="\${esc(ownerSys.id)}"\` : "";
    return \`
      <li>
        <button type="button" class="lc-row file-item clickable" data-jump-workflow="\${esc(wf.id)}"\${ownerAttr}>
          <span class="lc-row-main file-item-body">
            <span class="lc-row-name fname">\${esc(wf.title)}</span>
            <span class="lc-row-detail quiet-id">\${isCrossProject ? esc(ownerSys.id) + " · " : ""}\${esc(wf.id)} · \${esc(wf.file)}:\${esc(String(wf.startLine || 1))}</span>
          </span>
          \${isCrossProject ? \`<span class="lc-meta-chip presence-tag">\${esc(ownerSys.id)}</span>\` : ""}
          <span class="lc-meta-chip presence-tag">\${esc(wf.kind)}</span>
          <span class="lc-meta-chip presence-tag" data-tone="\${tone}">\${esc(statusLabel)}</span>
        </button>
      </li>
    \`;
  }).join("");
  return \`
    <div class="lc-card card" data-workflows-card="true">
      <h3>Workflows (\${items.length})</h3>
      <ul class="lc-row-list file-list">\${rows}</ul>
    </div>
  \`;
}

function renderWorkflowNodeDetail(sys, wfId) {
  const wf = (sys.workflows || []).find(w => w.id === wfId);
  if (!wf) return '<div class="lc-small-print muted">Workflow not found.</div>';
  const isUi = wf.kind === "ui";
  const statusCls = wf.valid ? "st-aligned" : "st-drifted";
  const statusLabel = wf.valid ? "Contract valid" : "Contract findings";
  const steps = wf.steps || [];
  const stepTableHtml = steps.length
    ? (isUi
      ? \`<table class="lc-table"><thead><tr><th scope="col">Step</th><th scope="col">Place</th><th scope="col">Affordance</th><th scope="col">UI State</th><th scope="col">Moment</th><th scope="col">Next</th></tr></thead><tbody>\${steps.map(row => \`<tr><td class="lc-mono mono">\${esc(row.step)}</td><td>\${esc(row.place)}</td><td>\${formatInlineCode(row.affordance)}</td><td>\${formatInlineCode(row.uiState)}</td><td>\${esc(row.moment || "—")}</td><td>\${esc(row.nextPlace)}</td></tr>\`).join("")}</tbody></table>\`
      : \`<table class="lc-table"><thead><tr><th scope="col">Step</th><th scope="col">Surface</th><th scope="col">Action</th><th scope="col">State &amp; Output</th><th scope="col">Next</th></tr></thead><tbody>\${steps.map(row => \`<tr><td class="lc-mono mono">\${esc(row.step)}</td><td>\${esc(row.surface)}</td><td>\${formatInlineCode(row.action)}</td><td>\${formatInlineCode(row.stateOutput)}</td><td>\${esc(row.next)}</td></tr>\`).join("")}</tbody></table>\`)
    : '<div class="lc-small-print muted">No step table rows parsed.</div>';

  const connStates = wf.connectionStates && wf.connectionStates.length ? wf.connectionStates : (wf.connections || []).map(c => ({ ...c, status: "ok" }));
  const connHtml = connStates.length
    ? \`<div class="lc-card card" data-workflow-connections="\${esc(wf.id)}">
        <h3>Cross-Tool Connections (cmoniq-map)</h3>
        <ul class="lc-row-list file-list">\${connStates.map(c => {
          const tone = c.status === "missing" || c.checkResult === "wrong" ? "bad" : (c.status === "not-checkable" || c.place === "not-installed" || c.checkResult === "proposed") ? "warn" : "good";
          const badge = [c.place, c.checkResult, c.status].filter(Boolean).join(" · ");
          return \`<li class="lc-row file-item"><span class="lc-row-main file-item-body"><span class="lc-row-name fname lc-mono mono">\${esc(c.from)} → \${esc(c.to)} (\${esc(c.type)})</span>\${c.address ? \`<span class="lc-row-detail quiet-id">\${esc(c.address)}</span>\` : (c.reason ? \`<span class="lc-row-detail quiet-id">\${esc(c.reason)}</span>\` : "")}</span><span class="lc-meta-chip presence-tag" data-tone="\${tone}">\${esc(badge)}</span></li>\`;
        }).join("")}</ul>
      </div>\`
    : "";

  const tracedRows = (wf.tracesTo || []).map(reqId => {
    const ownerSys = findRequirementOwnerSystem(sys, reqId);
    const isCrossProject = ownerSys && sys && ownerSys.id !== sys.id;
    const ownerAttr = ownerSys ? \` data-jump-project="\${esc(ownerSys.id)}"\` : "";
    const targetAttr = reqId.startsWith("SRQ-") ? \`data-jump-srq="\${esc(reqId)}"\`
      : reqId.startsWith("UC-") ? \`data-jump-uc="\${esc(reqId)}"\`
      : reqId.startsWith("PRQ-") ? \`data-jump-prq="\${esc(reqId)}"\`
      : "";
    if (!targetAttr) return \`<li class="lc-row file-item"><span class="lc-row-name fname lc-mono mono">\${esc(reqId)}</span></li>\`;
    return \`<li><button type="button" class="lc-row file-item clickable" \${targetAttr}\${ownerAttr}><span class="lc-row-main file-item-body"><span class="lc-row-name fname lc-mono mono">\${esc(reqId)}</span></span>\${isCrossProject ? \`<span class="lc-meta-chip presence-tag">\${esc(ownerSys.id)}</span>\` : ""}</button></li>\`;
  }).join("");

  const proofRows = (wf.proofs || []).map(p => {
    const tone = !p.exists ? "bad" : p.tagged ? "good" : "warn";
    const label = !p.exists ? "Missing" : p.tagged ? "Tagged" : "Untagged";
    return \`<li><button type="button" class="lc-row file-item clickable" data-jump-file="\${esc(p.path)}" data-jump-kind="TEST"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(fileName(p.path))}</span><span class="lc-row-detail fdir">\${dirNameHtml(p.path)}</span></span><span class="lc-meta-chip presence-tag" data-tone="\${tone}">\${esc(label)}</span></button></li>\`;
  }).join("");

  const recoveryRows = (wf.recoveryBranches || []).map(branch => \`<li class="lc-row file-item"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${formatInlineCode(branch)}</span></span></li>\`).join("");

  return \`
    <div class="lc-card card" data-workflow-detail="\${esc(wf.id)}">
      <div class="status-strip">
        <span class="lc-telemetry-tag telemetry-tag \${statusCls}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span>\${esc(statusLabel)}</span></span>
        <span class="lc-meta-chip presence-tag" data-workflow-kind="\${esc(wf.kind)}">\${esc(wf.kind)}</span>
        \${wf.mapView ? \`<span class="lc-meta-chip presence-tag">Map view: \${esc(wf.mapView)}</span>\` : ""}
        <span class="lc-mono lc-small-print quiet-id">\${esc(wf.id)}</span>
        \${LIVE && (connStates.length || wf.mapView) ? \`<button type="button" class="lc-button lc-button-small" data-show-workflow-map="\${esc(wf.id)}" data-map-sys="\${esc(sys.id)}" data-map-view="\${esc(wf.mapView || "")}" data-map-has-conn="\${connStates.length ? "1" : "0"}">Show on Map</button>\` : ""}
      </div>
      <h3>\${esc(wf.title)}</h3>
      \${wf.actorSurfaces ? \`<div class="detail-check-line"><strong>Actor &amp; surfaces</strong> \${formatInlineCode(wf.actorSurfaces)}</div>\` : ""}
      \${wf.trigger ? \`<div class="detail-check-line"><strong>Trigger</strong> \${formatInlineCode(wf.trigger)}</div>\` : ""}
      \${wf.interactionBudget ? \`<div class="detail-check-line"><strong>Interaction budget</strong> \${formatInlineCode(wf.interactionBudget)}</div>\` : ""}
      \${wf.successCriterion ? \`<div class="detail-check-line"><strong>Success criterion</strong> \${formatInlineCode(wf.successCriterion)}</div>\` : ""}
      <details class="lc-disclosure tech">
        <summary>Source location &amp; workflow hash</summary>
        <div class="lc-disclosure-body tech-body">
          <div class="lc-small-print muted">Defined in: <span class="lc-mono mono">\${esc(wf.file)}:\${esc(String(wf.startLine || 1))}-\${esc(String(wf.endLine || 1))}</span></div>
          <div class="lc-small-print muted">Workflow hash: <span class="lc-mono mono">\${esc(wf.workflowHash || "")}</span></div>
        </div>
      </details>
    </div>

    <div class="lc-card card">
      <h3>\${isUi ? "Breadboard Steps" : "Operational Flow Steps"} (\${steps.length})</h3>
      \${stepTableHtml}
    </div>

    \${recoveryRows ? \`<div class="lc-card card"><h3>Recovery &amp; Edge Branches (\${wf.recoveryBranches.length})</h3><ul class="lc-row-list file-list">\${recoveryRows}</ul></div>\` : ""}

    \${connHtml}

    <div class="lc-card card">
      <h3>Traces To (\${(wf.tracesTo || []).length})</h3>
      \${tracedRows ? \`<ul class="lc-row-list file-list">\${tracedRows}</ul>\` : '<div class="lc-small-print muted">None</div>'}
      <h4>Executable Proof Tests (\${(wf.proofs || []).length})</h4>
      \${proofRows ? \`<ul class="lc-row-list file-list">\${proofRows}</ul>\` : '<div class="lc-small-print muted">None linked</div>'}
    </div>
  \`;
}

function renderArtefactNodeDetail(sys, kind, id) {
  const art = findArtefact(sys, kind, id);
  if (!art) return '<div class="lc-small-print muted">Node not found.</div>';
  const r = art.rollup;
  const isAiAuthored = art.draftState === "ai-generated" || Boolean(art.aiReason);
  const acceptedByHuman = art.requirementReview && art.requirementReview.human === "accepted" && !art.requirementReview.stale;
  const isAiDraft = isAiAuthored && !acceptedByHuman;
  // A product requirement, an epic and a use case are reviewed as requirements, and carry
  // their own whole-chain agentic audit summary when audited (SRQ-REQ-008).
  return \`
    <div class="lc-card card">
      <div class="status-strip">
        <span class="lc-telemetry-tag telemetry-tag st-\${esc(r.state)}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>\${lcSvgIcon(alignmentIconId(r.state))}<span>\${esc(alignmentLabel(r.state))}</span></span>
        \${renderAgenticStateBadge(art.agenticState)}
        \${isAiDraft ? '<span class="lc-provenance-mark provenance-mark"><svg class="lc-icon" viewBox="0 0 16 16" aria-hidden="true"><use href="#ico-ai-drafted"/></svg><span>AI-drafted</span></span>' : ""}
        <span class="lc-mono lc-small-print quiet-id">\${esc(art.id)}</span>
        \${typeof rattorneyTasksLink === "function" ? rattorneyTasksLink(sys, art.id) : ""}
      </div>
      <h3>\${esc(art.title)}</h3>
      \${art.purpose ? \`<p class="lc-small-print muted" style="margin:6px 0 12px;">\${esc(art.purpose)}</p>\` : ""}
      \${isAiDraft ? explainBoxHtml("aigen", "ico-ai-drafted", \`<strong>AI-drafted (awaiting your review):</strong> \${esc(art.aiReason || "Drafted automatically and not yet accepted by you.")}\`) : ""}
      <div class="detail-kpi-grid">
        <div class="lc-kpi proj-kpi kpi-good" data-tone="good"><span class="lc-kpi-val kpi-val">\${r.aligned}</span><span class="lc-kpi-lbl kpi-lbl">Up to date</span></div>
        <div class="lc-kpi proj-kpi kpi-stale" data-tone="warn"><span class="lc-kpi-val kpi-val">\${r.stale}</span><span class="lc-kpi-lbl kpi-lbl">Needs review</span></div>
        \${r.unimplemented ? \`<div class="lc-kpi proj-kpi kpi-open" data-tone="open"><span class="lc-kpi-val kpi-val">\${r.unimplemented}</span><span class="lc-kpi-lbl kpi-lbl">Planned</span></div>\` : ""}
        \${r.drifted ? \`<div class="lc-kpi proj-kpi kpi-bad" data-tone="bad"><span class="lc-kpi-val kpi-val">\${r.drifted}</span><span class="lc-kpi-lbl kpi-lbl">Broken</span></div>\` : ""}
        \${r.aiGenerated ? \`<div class="lc-kpi proj-kpi kpi-ai" data-tone="draft"><span class="lc-kpi-val kpi-val">\${r.aiGenerated}</span><span class="lc-kpi-lbl kpi-lbl">AI-drafted</span></div>\` : ""}
      </div>
      \${renderRequirementReviewSection(art.id, art.requirementReview)}
      \${renderProposalSection(sys, art.id, art.title + " (" + art.file + ")")}
      <details class="lc-disclosure tech">
        <summary>Markdown file location</summary>
        <div class="lc-disclosure-body tech-body lc-mono mono muted">\${esc(art.file)}</div>
      </details>
    </div>

    \${typeof renderWorkflowsSection === "function" ? renderWorkflowsSection(sys, art.workflows) : ""}

    \${renderReqoncileAuditCard(art, sys)}

    \${renderRattorneyWipCard(art)}
  \`;
}
`
