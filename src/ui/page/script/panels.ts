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
    ? \`<a class="docs-link" href="\${esc(r.uiUrl)}" target="_blank" rel="noopener noreferrer">Open reqoncile</a>\`
    : "";
  return \`
    <div class="card reqoncile-card">
      <div class="card-head"><h3>Semantic Audit (reqoncile)</h3>\${link}</div>
      <div class="muted" style="font-size:12.5px;margin-bottom:8px;">Last Layer 2 audit: <span class="mono">\${esc(r.lastAuditAt || "never")}</span></div>
      <div class="stat-rows">
        <div class="stat-row"><span class="stat-left"><i class="dot dot-aligned"></i><span class="state-glyph" aria-hidden="true">✓</span> Aligned</span><span class="stat-num">\${r.alignedCount}</span></div>
        <div class="stat-row"><span class="stat-left"><i class="dot dot-drifted"></i><span class="state-glyph" aria-hidden="true">✕</span> Drifted</span><span class="stat-num">\${r.driftedCount}</span></div>
        <div class="stat-row"><span class="stat-left"><i class="dot dot-reqoncile"></i><span class="state-glyph" aria-hidden="true">◌</span> Outdated audits</span><span class="stat-num">\${r.outdatedCount}</span></div>
      </div>
      <div class="muted" style="font-size:12.5px;">Nothing is scheduled: an audit runs when it is asked for.</div>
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
    ? \`<span class="telemetry-tag st-aligned"><span class="telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">✓</span> Aligned</span>\`
    : \`<span class="telemetry-tag st-drifted"><span class="telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">✕</span> Drifted</span>\`;
  const freshness = a.matchesCurrentHashes
    ? \`<span class="telemetry-tag st-aligned"><span class="telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">✓</span> matches current files</span>\`
    : \`<span class="telemetry-tag st-stale"><span class="telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">◌</span> audit outdated</span>\`;
  const differences = a.differences || [];
  const differenceRows = differences.length
    ? \`<ul class="file-list">\${differences.map(d => \`<li class="file-item"><span class="file-item-body"><span class="fname">\${esc(d.evidence)}</span><span class="quiet-id">\${d.nodes.map(n => esc(n)).join(", ")}\${d.status === "gone" ? " · gone" : ""}</span></span></li>\`).join("")}</ul>\`
    : \`<div class="muted" style="font-size:12.5px;">No difference was reported.</div>\`;
  return \`
    <div class="card reqoncile-card">
      <div class="card-head"><h3>Semantic Audit (reqoncile)</h3><span class="pill pill-reqoncile">Layer 2</span></div>
      <div class="pill-row">
        \${verdictPill}
        \${freshness}
        <span class="quiet-id">\${esc(a.agent)} · \${esc(a.auditedAt)} · \${esc(String(a.confidence))}% sure</span>
      </div>
      \${a.reasoning ? \`<div class="muted" style="margin:10px 0;">\${esc(a.reasoning)}</div>\` : ""}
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
    ? \`<a class="docs-link" href="\${esc(\`\${ratBase}/?project=\${encodeURIComponent(sys.id)}\`)}" target="_blank" rel="noopener noreferrer">Open rattorney</a>\`
    : "";
  // The time of the data: the work in flight is as old as the reading of the service.
  const asOf = r.asOf ? \`<div class="muted" style="font-size:11.5px;">As of \${esc(r.asOf)}</div>\` : "";
  if (r.unavailable) {
    return \`
      <div class="card rattorney-card">
        <div class="card-head"><h3>Ongoing Work (rattorney)</h3>\${link}</div>
        <div class="muted" style="font-size:12.5px;">Unavailable — \${esc(r.unavailable)}</div>
        \${asOf}
      </div>
    \`;
  }
  const requests = r.requests || [];
  if (requests.length === 0) {
    return \`
      <div class="card rattorney-card">
        <div class="card-head"><h3>Ongoing Work (rattorney)</h3>\${link}</div>
        <div class="muted" style="font-size:12.5px;">Idle — no request is in flight.</div>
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
      taskHref ? \`<a class="docs-link" href="\${esc(taskHref)}" target="_blank" rel="noopener noreferrer">Tasks</a>\` : "",
      studioHref ? \`<a class="docs-link" href="\${esc(studioHref)}" target="_blank" rel="noopener noreferrer">Session</a>\` : "",
    ].filter(Boolean).join(" ");
    return \`
    <li class="file-item">
      <span class="file-item-body">
        <span class="fname">\${esc(q.title)}</span>
        <span class="quiet-id">\${esc(q.state)}\${q.branch ? \` · \${esc(q.branch)}\` : ""}\${bound ? \` · \${esc(bound)}\` : ""}</span>
      </span>
      \${links}
      <span class="pill pill-rattorney">WIP</span>
    </li>\`;
  }).join("");
  return \`
    <div class="card rattorney-card">
      <div class="card-head"><h3>Ongoing Work (rattorney)</h3>\${link}</div>
      <div class="muted" style="font-size:12.5px;margin-bottom:8px;">\${r.activeCount} request\${r.activeCount === 1 ? "" : "s"} in flight.</div>
      <ul class="file-list">\${rows}</ul>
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
      taskHref ? \`<a class="docs-link" href="\${esc(taskHref)}" target="_blank" rel="noopener noreferrer">Tasks</a>\` : "",
      studioHref ? \`<a class="docs-link" href="\${esc(studioHref)}" target="_blank" rel="noopener noreferrer">Session</a>\` : "",
    ].filter(Boolean).join(" ");
    return \`
    <li class="file-item">
      <span class="file-item-body">
        <span class="fname">\${esc(q.title)}</span>
        <span class="quiet-id">\${esc(q.state)}\${q.branch ? \` · \${esc(q.branch)}\` : ""} · \${esc(q.requestId)}</span>
      </span>
      \${links}
    </li>\`;
  }).join("");
  return \`
    <div class="card rattorney-card">
      <div class="card-head"><h3>WIP (rattorney)</h3><span class="pill pill-rattorney">\${requests.length} in flight</span></div>
      <ul class="file-list">\${rows}</ul>
    </div>
  \`;
}

`
