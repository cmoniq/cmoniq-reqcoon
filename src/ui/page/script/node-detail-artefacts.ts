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

    \${renderReqoncileAuditCard(art, sys)}

    \${renderRattorneyWipCard(art)}
  \`;
}
`
