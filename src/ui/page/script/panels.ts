/**
 * The panels of the workspace: the instructions, the audits, the work in progress.
 *
 * The panels tell what the other tools of the workspace say about the node
 * that is open, so each of them keeps its own shape.
 */
export const SCRIPT_PANELS = `function domainStudioLink(uiUrl, domainId) {
  if (!uiUrl) return "#"
  const base = String(uiUrl).split("#")[0].replace(/\\/$/, "")
  return \`\${base}/#domain=\${encodeURIComponent(domainId)}\`
}

/**
 * The zone of \`reqoncile\` in the system overview.
 *
 * The card names the tool it belongs to, so the Layer 2 verdicts are never read as a part
 * of the Reqcoon core around them. A workspace without \`reqoncile\` has no card at all.
 */
function renderReqoncilePanel(sys) {
  // The switch in the top bar owns the visibility: the zone follows it.
  // NOTE: the guard is inline because the test sandboxes run this function alone.
  if (typeof extVisible !== "undefined" && !extVisible.reqoncile) return "";
  const r = sys.reqoncile;
  if (!r) return "";
  const link = r.uiUrl
    ? \`<a class="lc-docs-link docs-link" href="\${esc(r.uiUrl)}" target="_blank" rel="noopener noreferrer">Open reqoncile</a>\`
    : "";
  return \`
    <div class="lc-card card reqoncile-card" data-tone="warn">
      <div class="lc-card-head card-head"><h3>Semantic Audit (reqoncile)</h3>\${link}</div>
      <div class="lc-small-print muted" style="margin-bottom:8px;">Last Layer 2 audit: <span class="lc-mono mono">\${esc(r.lastAuditAt || "never")}</span></div>
      <div class="lc-row-list stat-rows">
        <div class="lc-row stat-row"><span class="lc-row-main stat-left"><i class="lc-dot dot dot-aligned" data-tone="good"></i><span class="state-glyph" aria-hidden="true">✓</span> Aligned</span><span class="lc-row-value stat-num">\${r.alignedCount}</span></div>
        <div class="lc-row stat-row"><span class="lc-row-main stat-left"><i class="lc-dot dot dot-drifted" data-tone="bad"></i><span class="state-glyph" aria-hidden="true">✕</span> Drifted</span><span class="lc-row-value stat-num">\${r.driftedCount}</span></div>
        <div class="lc-row stat-row"><span class="lc-row-main stat-left"><i class="lc-dot dot dot-reqoncile" data-tone="warn"></i><span class="state-glyph" aria-hidden="true">◌</span> Outdated audits</span><span class="lc-row-value stat-num">\${r.outdatedCount}</span></div>
      </div>
      <div class="lc-small-print muted">Nothing is scheduled: an audit runs when it is asked for.</div>
    </div>
  \`;
}

/** The Layer 2 audit of one requirement, below the Reqcoon core card. */
function renderReqoncileAuditCard(s, sys) {
  // NOTE: the guard is inline because the test sandboxes run this function alone.
  if (typeof extVisible !== "undefined" && !extVisible.reqoncile) return "";
  const a = s.semanticAudit;
  if (!a) return "";
  const verdictPill = a.verdict === "aligned"
    ? \`<span class="lc-telemetry-tag telemetry-tag st-aligned"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">✓</span> Aligned</span>\`
    : \`<span class="lc-telemetry-tag telemetry-tag st-drifted"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">✕</span> Drifted</span>\`;
  const freshness = a.matchesCurrentHashes
    ? \`<span class="lc-telemetry-tag telemetry-tag st-aligned"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">✓</span> matches current files</span>\`
    : \`<span class="lc-telemetry-tag telemetry-tag st-stale"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">◌</span> audit outdated</span>\`;
  const differences = a.differences || [];
  const differenceRows = differences.length
    ? \`<ul class="lc-row-list file-list">\${differences.map(d => \`<li class="lc-row file-item"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(d.evidence)}</span><span class="lc-row-detail quiet-id">\${d.nodes.map(n => esc(n)).join(", ")}\${d.status === "gone" ? " · gone" : ""}</span></span></li>\`).join("")}</ul>\`
    : \`<div class="lc-small-print muted">No difference was reported.</div>\`;
  const isSessionAudit = a.kind === "session-audit";
  const heading = isSessionAudit ? "Semantic Audit (session-audit)" : "Semantic Audit (reqoncile)";
  const badge = isSessionAudit ? "Layer 2 · Session stand-in" : "Layer 2";
  const provenanceParts = [
    esc(a.agent),
    esc(a.auditedAt),
    \`\${esc(String(a.confidence))}% sure\`,
  ];
  if (isSessionAudit && a.model) provenanceParts.push(esc(a.model));
  if (isSessionAudit && a.sessionId) provenanceParts.push(\`session \${esc(a.sessionId)}\`);
  return \`
    <div class="lc-card card reqoncile-card" data-tone="warn">
      <div class="lc-card-head card-head"><h3>\${heading}</h3><span class="lc-meta-chip pill pill-reqoncile" data-tone="warn">\${badge}</span></div>
      <div class="pill-row">
        \${verdictPill}
        \${freshness}
        <span class="lc-mono lc-small-print quiet-id">\${provenanceParts.join(" · ")}</span>
      </div>
      \${a.reasoning ? \`<div class="lc-small-print muted" style="margin:10px 0;">\${esc(a.reasoning)}</div>\` : ""}
      <h4>Differences</h4>
      \${differenceRows}
    </div>
  \`;
}

/**
 * The zone of \`rattorney\` in the system overview.
 *
 * The card names the tool it belongs to, so the work an agent is doing right now is never
 * read as a finding of the Reqcoon core around it. A workspace without \`rattorney\` has no
 * card at all; a connected workspace without work in flight says so in one line; a service
 * that cannot be read says so too — the work is unavailable, not idle.
 */
function renderRattorneyPanel(sys) {
  // The switch in the top bar owns the visibility: the zone follows it.
  // NOTE: the guard is inline because the test sandboxes run this function alone.
  if (typeof extVisible !== "undefined" && !extVisible.rattorney) return "";
  const r = sys.rattorney;
  if (!r) return "";
  const ratBase = r.uiUrl ? String(r.uiUrl).split("#")[0].split("?")[0].replace(/\\/+$/, "") : "";
  const studioBase =
    typeof report !== "undefined" && report && report.workspaceInstructions && report.workspaceInstructions.uiUrl
      ? String(report.workspaceInstructions.uiUrl).split("#")[0].replace(/\\/+$/, "")
      : "";
  const link = ratBase
    ? \`<a class="lc-docs-link docs-link" href="\${esc(\`\${ratBase}/?project=\${encodeURIComponent(sys.id)}\`)}" target="_blank" rel="noopener noreferrer">Open rattorney</a>\`
    : "";
  // The time of the data: the work in flight is as old as the reading of the service.
  const asOf = r.asOf ? \`<div class="lc-small-print muted">As of \${esc(r.asOf)}</div>\` : "";
  if (r.unavailable) {
    return \`
      <div class="lc-card card rattorney-card" data-tone="good">
        <div class="lc-card-head card-head"><h3>Ongoing Work (rattorney)</h3>\${link}</div>
        <div class="lc-small-print muted">Unavailable — \${esc(r.unavailable)}</div>
        \${asOf}
      </div>
    \`;
  }
  const requests = r.requests || [];
  if (requests.length === 0) {
    return \`
      <div class="lc-card card rattorney-card" data-tone="good">
        <div class="lc-card-head card-head"><h3>Ongoing Work (rattorney)</h3>\${link}</div>
        <div class="lc-small-print muted">Idle — no request is in flight.</div>
        \${asOf}
      </div>
    \`;
  }
  const rows = requests.map(q => {
    // The ids the request cites: what the agent is working on, in one glance.
    const bound = [].concat(q.prqs || [], q.ucs || [], q.srqs || []).join(", ");
    const taskHref = ratBase ? \`\${ratBase}/?q=\${encodeURIComponent(q.session || q.requestId)}\` : "";
    const studioHref = studioBase && q.session ? \`\${studioBase}/#session=\${encodeURIComponent(q.session)}\` : "";
    const links = [
      taskHref ? \`<a class="lc-docs-link docs-link" href="\${esc(taskHref)}" target="_blank" rel="noopener noreferrer">Tasks</a>\` : "",
      studioHref ? \`<a class="lc-docs-link docs-link" href="\${esc(studioHref)}" target="_blank" rel="noopener noreferrer">Session</a>\` : "",
    ].filter(Boolean).join(" ");
    return \`
    <li class="lc-row file-item">
      <span class="lc-row-main file-item-body">
        <span class="lc-row-name fname">\${esc(q.title)}</span>
        <span class="lc-row-detail quiet-id">\${esc(q.state)}\${q.branch ? \` · \${esc(q.branch)}\` : ""}\${bound ? \` · \${esc(bound)}\` : ""}</span>
      </span>
      \${links}
      <span class="lc-meta-chip pill pill-rattorney" data-tone="good">WIP</span>
    </li>\`;
  }).join("");
  return \`
    <div class="lc-card card rattorney-card" data-tone="good">
      <div class="lc-card-head card-head"><h3>Ongoing Work (rattorney)</h3>\${link}</div>
      <div class="lc-small-print muted" style="margin-bottom:8px;">\${r.activeCount} request\${r.activeCount === 1 ? "" : "s"} in flight.</div>
      <ul class="lc-row-list file-list">\${rows}</ul>
      \${asOf}
    </div>
  \`;
}

/**
 * The work in progress on one requirement, use case or question.
 *
 * The badge appears only when a request of \`rattorney\` cites the id — a requirement
 * nobody works on is not decorated with an empty zone.
 */
function renderRattorneyWipCard(node) {
  // NOTE: the guard is inline because the test sandboxes run this function alone.
  if (typeof extVisible !== "undefined" && !extVisible.rattorney) return "";
  const requests = (node && node.activeRequests) || [];
  if (requests.length === 0) return "";
  const sys = typeof curSystem === "function" ? curSystem() : null;
  const ratBase = sys && sys.rattorney && sys.rattorney.uiUrl
    ? String(sys.rattorney.uiUrl).split("#")[0].split("?")[0].replace(/\\/+$/, "")
    : "";
  const studioBase =
    typeof report !== "undefined" && report && report.workspaceInstructions && report.workspaceInstructions.uiUrl
      ? String(report.workspaceInstructions.uiUrl).split("#")[0].replace(/\\/+$/, "")
      : "";
  const rows = requests.map(q => {
    const taskHref = ratBase ? \`\${ratBase}/?q=\${encodeURIComponent(q.session || q.requestId)}\` : "";
    const studioHref = studioBase && q.session ? \`\${studioBase}/#session=\${encodeURIComponent(q.session)}\` : "";
    const links = [
      taskHref ? \`<a class="lc-docs-link docs-link" href="\${esc(taskHref)}" target="_blank" rel="noopener noreferrer">Tasks</a>\` : "",
      studioHref ? \`<a class="lc-docs-link docs-link" href="\${esc(studioHref)}" target="_blank" rel="noopener noreferrer">Session</a>\` : "",
    ].filter(Boolean).join(" ");
    return \`
    <li class="lc-row file-item">
      <span class="lc-row-main file-item-body">
        <span class="lc-row-name fname">\${esc(q.title)}</span>
        <span class="lc-row-detail quiet-id">\${esc(q.state)}\${q.branch ? \` · \${esc(q.branch)}\` : ""} · \${esc(q.requestId)}</span>
      </span>
      \${links}
    </li>\`;
  }).join("");
  return \`
    <div class="lc-card card rattorney-card" data-tone="good">
      <div class="lc-card-head card-head"><h3>WIP (rattorney)</h3><span class="lc-meta-chip pill pill-rattorney" data-tone="good">\${requests.length} in flight</span></div>
      <ul class="lc-row-list file-list">\${rows}</ul>
    </div>
  \`;
}

`
