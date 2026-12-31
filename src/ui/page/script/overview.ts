/**
 * The overview of a system: its rollup, its gaps, its coverage.
 *
 * The overview is the answer to "how well is this system doing", so it counts
 * what the graph of the node cannot show at a glance.
 */
export const SCRIPT_OVERVIEW = `function renderVersionRecordsCard(sys) {
  const b = sys.versionBindings;
  if (!b) return "";
  const auditsHtml = b.auditReports.length
    ? \`<ul class="lc-row-list file-list">\${b.auditReports.map(a => \`<li class="lc-row file-item"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(a.startNode)} — \${esc(a.result)} (\${esc(String(a.confidence))}%)</span><span class="lc-row-detail lc-mono lc-small-print quiet-id">\${esc(a.auditor)} · \${esc(a.auditedAt)}</span></span></li>\`).join("")}</ul>\`
    : '<div class="lc-small-print muted">No audit reports bound to this version.</div>';
  const testsHtml = b.testReports.length
    ? \`<ul class="lc-row-list file-list">\${b.testReports.map(t => \`<li class="lc-row file-item"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(t.kindOfTest)} — \${esc(t.status)} (\${t.total - t.failed}/\${t.total})</span><span class="lc-row-detail lc-mono lc-small-print quiet-id">\${esc(t.ranAt)}</span></span></li>\`).join("")}</ul>\`
    : '<div class="lc-small-print muted">No test reports bound to this version.</div>';
  const notesHtml = b.releaseNotes.length
    ? \`<ul class="lc-row-list file-list">\${b.releaseNotes.map(n => \`<li class="lc-row file-item"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(n.text)}</span><span class="lc-row-detail lc-mono lc-small-print quiet-id">\${esc(n.author)} · \${esc(n.writtenAt)}\${n.supersedes ? " · corrects " + esc(n.supersedes) : ""}</span></span></li>\`).join("")}</ul>\`
    : '<div class="lc-small-print muted">No release notes recorded for this version.</div>';
  const missingHtml = b.missing.length
    ? \`<h4>Missing (\${b.missing.length})</h4><ul class="lc-row-list file-list">\${b.missing.map(m => \`<li class="lc-row file-item"><span class="lc-row-name fname">\${esc(m)}</span></li>\`).join("")}</ul>\`
    : '<div class="lc-small-print muted" style="margin-top:8px;">All version records present.</div>';
  return \`
    <div class="lc-card card" data-version-records="\${esc(b.systemVersionId)}">
      <div class="lc-card-head card-head"><h3>Version Records</h3><span class="lc-mono lc-small-print quiet-id">\${esc(b.systemVersionId.replace(/^system-version:/, "").slice(0, 12))}</span></div>
      <h4>Audit Reports (\${b.auditReports.length})</h4>
      \${auditsHtml}
      <h4>Test Reports (\${b.testReports.length})</h4>
      \${testsHtml}
      <h4>Release Notes (\${b.releaseNotes.length})</h4>
      \${notesHtml}
      \${missingHtml}
    </div>
  \`;
}

function renderSystemOverview(sys) {
  const deps = (sys.dependencies || []).filter(d => d.kind !== "mapped");
  const mapConn = sys.mapConnections || null;
  const mapConnections = mapConn ? (mapConn.connections || []) : [];
  const mapLibraries = mapConn ? (mapConn.libraries || []) : [];
  const mapNotCheckable = mapConn ? (mapConn.notCheckable || []) : [];
  const r = sys.rollup;
  const ready = sys.srqs.filter(s => contradictsFulfilment(s, sys.findings).length === 0 && s.alignmentReview?.human !== "fulfilled");
  const reviewableCount = ready.length;
  const linkedTests = sys.srqs.filter(s => s.tests.length > 0).length;
  const testMeta = testStatusMeta(sys.testStatus);
  const relText = sys.release
    ? \`\${sys.release.name ? sys.release.name + " · " : ""}\${sys.release.tag} (\${sys.release.revision.slice(0, 7)})\`
    : "unreleased";
  const shortVerId = sys.systemVersion ? sys.systemVersion.id.replace(/^system-version:/, "").slice(0, 8) : "";
  const verText = sys.systemVersion
    ? \`\${sys.systemVersion.configurationName || sys.systemVersion.name || "v"} · \${shortVerId}\`
    : "unknown";
  const byKind = sys.testResultsByKind || { unit: { status: "unknown" }, deployment: { status: "unknown" } };
  const unitLabel = testStatusMeta(byKind.unit.status).label;
  const deployLabel = testStatusMeta(byKind.deployment.status).label;
  const versions = sys.availableVersions || [];
  const versionPickerHtml = versions.length
    ? \`<label class="lc-meta-chip proj-meta-chip"><strong>Switch version</strong><select class="lc-input version-select" data-version-select="\${esc(sys.id)}" aria-label="System version">\${versions.map(v => \`<option value="\${esc(v.id)}" \${sys.systemVersion && sys.systemVersion.id === v.id ? "selected" : ""}>\${esc(v.configurationName)}</option>\`).join("")}</select></label>\`
    : "";

  const docSummary = r.documentedStates
    ? \`verified=\${r.documentedStates.verified}, implemented=\${r.documentedStates.implemented}, partial=\${r.documentedStates.partial}, open=\${r.documentedStates.open}\${r.documentedStates.aiGenerated ? ", ai-generated=" + r.documentedStates.aiGenerated : ""}\`
    : "";
  const testSummary = r.testResults
    ? \`passed=\${r.testResults.passed}, failed=\${r.testResults.failed}, unknown=\${r.testResults.unknown}\`
    : "";

  const testTone = testMeta.dot === "aligned" ? "good" : testMeta.dot === "drifted" ? "bad" : testMeta.dot === "stale" ? "warn" : "";

  return \`
    <div class="proj-dossier">
      <section class="lc-card proj-hero-card">
        <div class="proj-hero-top">
          <div>
            <div class="lc-group-label proj-id-eyebrow">\${esc(sys.mode === "external" ? "External Project" : "Workspace Project")}</div>
            <h3 class="proj-hero-title">\${esc(systemDisplayName(sys))}</h3>
          </div>
          <span class="lc-meta-chip pill test-\${esc(sys.testStatus || "unknown")}"\${testTone ? \` data-tone="\${testTone}"\` : ""}><i class="lc-dot dot dot-\${esc(testMeta.dot)}"\${testTone ? \` data-tone="\${testTone}"\` : ""}></i> \${esc(testMeta.label)}</span>
        </div>
        \${sys.description ? \`<p class="lc-small-print proj-hero-desc">\${esc(sys.description)}</p>\` : ""}
        <div class="proj-meta-pills">
          <span class="lc-meta-chip proj-meta-chip" data-system-release="true"><strong>Release</strong><span>\${esc(relText)}</span></span>
          <span class="lc-meta-chip proj-meta-chip" data-system-version="true"><strong>Version</strong><span>\${esc(verText)}</span></span>
          <span class="lc-meta-chip proj-meta-chip" data-test-kind="unit"><strong>Unit tests</strong><span>\${esc(unitLabel)}</span></span>
          <span class="lc-meta-chip proj-meta-chip" data-test-kind="deployment"><strong>Deployment tests</strong><span>\${esc(deployLabel)}</span></span>
          <span class="lc-meta-chip proj-meta-chip"><strong>Tests</strong><span>\${linkedTests}/\${sys.srqs.length} reqs</span></span>
          \${docSummary ? \`<span class="lc-meta-chip proj-meta-chip" data-documented-states="true"><strong>Doc states</strong><span>\${esc(docSummary)}</span></span>\` : ""}
          \${testSummary ? \`<span class="lc-meta-chip proj-meta-chip" data-test-results-summary="true"><strong>SRQ tests</strong><span>\${esc(testSummary)}</span></span>\` : ""}
          \${versionPickerHtml}
        </div>
      </section>

      <section class="proj-kpi-grid" aria-label="Automated alignment summary">
        <button type="button" class="lc-kpi proj-kpi \${r.aligned ? "kpi-good" : ""}"\${r.aligned ? ' data-tone="good"' : ""} data-filter-jump="aligned">
          <span class="lc-kpi-val kpi-val">\${r.aligned}</span>
          <span class="lc-kpi-lbl kpi-lbl">Synced</span>
        </button>
        <button type="button" class="lc-kpi proj-kpi" data-filter-jump="stale">
          <span class="lc-kpi-val kpi-val">\${r.stale}</span>
          <span class="lc-kpi-lbl kpi-lbl">Stale</span>
        </button>
        <button type="button" class="lc-kpi proj-kpi \${r.drifted ? "kpi-bad" : ""}"\${r.drifted ? ' data-tone="bad"' : ""} data-filter-jump="drifted">
          <span class="lc-kpi-val kpi-val">\${r.drifted}</span>
          <span class="lc-kpi-lbl kpi-lbl">Broken</span>
        </button>
        <button type="button" class="lc-kpi proj-kpi \${r.unimplemented ? "kpi-open" : ""}"\${r.unimplemented ? ' data-tone="open"' : ""} data-filter-jump="unimplemented">
          <span class="lc-kpi-val kpi-val">\${r.unimplemented}</span>
          <span class="lc-kpi-lbl kpi-lbl">Planned</span>
        </button>
      </section>

      \${(r.orphanImpl || r.aiGenerated) ? \`
      <div class="proj-alert-strip">
        \${r.orphanImpl ? \`<button type="button" class="lc-button lc-button-small proj-alert-btn" data-tab-jump="gaps">\${r.orphanImpl} unlinked code file\${r.orphanImpl === 1 ? "" : "s"}</button>\` : ""}
        \${r.aiGenerated ? \`<button type="button" class="lc-button lc-button-small proj-alert-btn" data-filter-jump="ai-drafted">\${r.aiGenerated} AI-drafted awaiting review</button>\` : ""}
      </div>\` : ""}

      <section class="proj-review-duo" aria-label="Review ledgers">
        <div class="lc-panel proj-ledger">
          <div class="lc-panel-head proj-ledger-head"><h4>Requirement Review</h4><span class="lc-small-print proj-ledger-sub">Validity</span></div>
          <div class="lc-panel-body proj-ledger-body">
            <div class="proj-ledger-row">
              <span class="lc-group-label pl-who">Human</span>
              <span class="lc-tally pl-counts">
                <span class="\${(r.humanRequirementAccepted ?? 0) ? "pl-good" : ""}"\${(r.humanRequirementAccepted ?? 0) ? ' data-tone="good"' : ""}>☑ \${r.humanRequirementAccepted ?? 0}</span>
                <span class="\${(r.humanRequirementDisputed ?? 0) ? "pl-bad" : ""}"\${(r.humanRequirementDisputed ?? 0) ? ' data-tone="bad"' : ""}>☒ \${r.humanRequirementDisputed ?? 0}</span>
                <span class="pl-muted">☐ \${r.humanRequirementUnreviewed ?? 0}</span>
              </span>
            </div>
            <div class="proj-ledger-row">
              <span class="lc-group-label pl-who">Agent</span>
              <span class="lc-tally pl-counts">
                <span class="\${(r.agenticRequirementSound ?? 0) ? "pl-good" : ""}"\${(r.agenticRequirementSound ?? 0) ? ' data-tone="good"' : ""}>✓ \${r.agenticRequirementSound ?? 0}</span>
                <span class="\${(r.agenticRequirementFlawed ?? 0) ? "pl-bad" : ""}"\${(r.agenticRequirementFlawed ?? 0) ? ' data-tone="bad"' : ""}>✕ \${r.agenticRequirementFlawed ?? 0}</span>
                <span class="pl-muted">○ \${r.agenticRequirementUnaudited ?? 0}</span>
              </span>
            </div>
          </div>
        </div>

        <div class="lc-panel proj-ledger">
          <div class="lc-panel-head proj-ledger-head"><h4>Alignment Review</h4><span class="lc-small-print proj-ledger-sub">Fulfilment</span></div>
          <div class="lc-panel-body proj-ledger-body">
            <div class="proj-ledger-row">
              <span class="lc-group-label pl-who">Human</span>
              <span class="lc-tally pl-counts">
                <span class="\${(r.humanAlignmentFulfilled ?? 0) ? "pl-good" : ""}"\${(r.humanAlignmentFulfilled ?? 0) ? ' data-tone="good"' : ""}>☑ \${r.humanAlignmentFulfilled ?? 0}</span>
                <span class="\${(r.humanAlignmentViolated ?? 0) ? "pl-bad" : ""}"\${(r.humanAlignmentViolated ?? 0) ? ' data-tone="bad"' : ""}>☒ \${r.humanAlignmentViolated ?? 0}</span>
                <span class="pl-muted">☐ \${r.humanAlignmentUnreviewed ?? 0}</span>
              </span>
            </div>
            <div class="proj-ledger-row">
              <span class="lc-group-label pl-who">Agent</span>
              <span class="lc-tally pl-counts">
                <span class="\${(r.agenticAlignmentAligned ?? 0) ? "pl-good" : ""}"\${(r.agenticAlignmentAligned ?? 0) ? ' data-tone="good"' : ""}>✓ \${r.agenticAlignmentAligned ?? 0}</span>
                <span class="\${(r.agenticAlignmentDrifted ?? 0) ? "pl-bad" : ""}"\${(r.agenticAlignmentDrifted ?? 0) ? ' data-tone="bad"' : ""}>✕ \${r.agenticAlignmentDrifted ?? 0}</span>
                <span class="pl-muted">○ \${r.agenticAlignmentUnaudited ?? 0}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      \${LIVE && reviewableCount > 0 ? \`
        <section class="lc-card is-compact proj-bulk-bar">
          <button type="button" class="lc-button lc-button-primary primary" data-review-action="fulfilled-all">Mark \${reviewableCount} Ready Requirement\${reviewableCount === 1 ? "" : "s"} Fulfilled</button>
          <span class="lc-small-print proj-bulk-note">Records your decision on today's hashes (skips failing tests, broken links &amp; drifted audits).</span>
        </section>
      \` : ""}
    </div>

    \${renderWorkflowsSection(sys, (sys.workflows || []).map(w => w.id))}

    \${renderVersionRecordsCard(sys)}

    \${renderInstructionSetPanel(sys)}

    \${renderReqoncilePanel(sys)}

    \${renderRattorneyPanel(sys)}

    \${(mapConnections.length || mapLibraries.length || mapNotCheckable.length) ? \`
      <div class="lc-card card" data-map-connections="true">
        <div class="lc-card-head card-head"><h3>Map Connections (\${mapConnections.length + mapLibraries.length})</h3><span class="lc-mono lc-small-print quiet-id">\${esc(mapConn.extensionState || "absent")}</span></div>
        \${mapConnections.length ? \`
          <h4>Connections (\${mapConnections.length})</h4>
          <ul class="lc-row-list file-list">
            \${mapConnections.map(c => \`<li class="lc-row file-item" data-map-place="\${esc(c.place)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(c.from)} → \${esc(c.to)} (\${esc(c.type)})\${c.srqs && c.srqs.length ? " · " + esc(c.srqs.join(", ")) : ""}</span><span class="lc-row-detail lc-mono lc-small-print quiet-id">\${esc(c.at || c.what || c.direction)}</span></span><span class="lc-meta-chip pill">\${esc(c.place)}</span></li>\`).join("")}
          </ul>
        \` : ""}
        \${mapLibraries.length ? \`
          <h4>Libraries (\${mapLibraries.length})</h4>
          <ul class="lc-row-list file-list">
            \${mapLibraries.map(l => \`<li class="lc-row file-item" data-map-place="\${esc(l.place)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(l.role)} \${esc(l.id)}\${l.srqs && l.srqs.length ? " · " + esc(l.srqs.join(", ")) : ""}</span>\${l.what ? \`<span class="lc-row-detail lc-small-print quiet-id">\${esc(l.what)}</span>\` : ""}</span><span class="lc-meta-chip pill">\${esc(l.place)}</span></li>\`).join("")}
          </ul>
        \` : ""}
        \${mapNotCheckable.length ? \`
          <h4>Not Checkable (\${mapNotCheckable.length})</h4>
          <ul class="lc-row-list file-list">
            \${mapNotCheckable.map(n => \`<li class="lc-row file-item" data-map-status="not-checkable"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(n.target)}\${n.srq ? " (" + esc(n.srq) + ")" : ""}</span><span class="lc-row-detail lc-small-print quiet-id">\${esc(n.reason)} → \${esc(n.wayOut)}</span></span><span class="lc-meta-chip pill">not-checkable</span></li>\`).join("")}
          </ul>
        \` : ""}
      </div>
    \` : ""}

    \${deps.length ? \`
      <div class="lc-card card">
        <div class="lc-card-head card-head"><h3>Depends On (\${deps.length})</h3></div>
        <div class="proj-deps-grid">
          \${deps.map(d => \`<button type="button" class="lc-item-chip proj-dep-chip" data-switch-sys="\${esc(d.target)}" title="\${esc(d.note || d.kind)}">
            <span class="lc-item-chip-name proj-dep-name">\${esc(systemDisplayName(d.target))}</span>
            <span class="lc-small-print proj-dep-kind">\${esc(d.kind)} →</span>
          </button>\`).join("")}
        </div>
      </div>
    \` : ""}
  \`;
}

function renderGaps(sys) {
  const incidents = sys.srqs.filter(s => s.unalignedChangeIncident);
  const broken = sys.srqs.filter(s => s.alignmentState === "drifted");
  const planned = sys.srqs.filter(s => s.alignmentState === "unimplemented");
  const failingTests = sys.srqs.filter(s => s.testStatus === "failed");
  const orphans = (sys.reverseImpl || []).filter(r => r.orphan);

  if (!incidents.length && !broken.length && !planned.length && !orphans.length && !failingTests.length) {
    return \`<div class="lc-card card"><div class="lc-explain-box explain-box good" style="margin:0;"><strong>No open gaps!</strong> Every requirement is built and every tracked code file has a requirement claiming it.</div></div>\`;
  }

  let html = "";
  if (failingTests.length) {
    html += \`<div class="lc-card card"><h3>Failing Functional Tests (\${failingTests.length})</h3><p class="lc-small-print muted" style="margin-top:0;">These requirements cannot be reported as up to date: the test that proves them does not pass.</p><ul class="lc-row-list file-list">\${failingTests.map(s => \`<li><button type="button" class="lc-row file-item clickable" data-jump-srq="\${esc(s.id)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(s.requirement)}</span><span class="lc-row-detail quiet-id">\${esc(s.id)}</span></span><span class="lc-telemetry-tag telemetry-tag st-drifted"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>Test failed</span></button></li>\`).join("")}</ul></div>\`;
  }
  if (incidents.length) {
    html += \`<div class="lc-card card"><h3>Code Changed Alone (\${incidents.length})</h3><p class="lc-small-print muted" style="margin-top:0;">Code changed since the last audit, without updating the requirement or docs.</p><ul class="lc-row-list file-list">\${incidents.map(s => \`<li><button type="button" class="lc-row file-item clickable" data-jump-srq="\${esc(s.id)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(s.requirement)}</span><span class="lc-row-detail quiet-id">\${esc(s.id)}</span></span></button></li>\`).join("")}</ul></div>\`;
  }
  if (broken.length) {
    html += \`<div class="lc-card card"><h3>Broken Links (\${broken.length})</h3><ul class="lc-row-list file-list">\${broken.map(s => \`<li><button type="button" class="lc-row file-item clickable" data-jump-srq="\${esc(s.id)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(s.requirement)}</span><span class="lc-row-detail quiet-id">\${esc(s.id)}</span></span></button></li>\`).join("")}</ul></div>\`;
  }
  if (planned.length) {
    html += \`<div class="lc-card card"><h3>Planned — Not Built Yet (\${planned.length})</h3><ul class="lc-row-list file-list">\${planned.map(s => \`<li><button type="button" class="lc-row file-item clickable" data-jump-srq="\${esc(s.id)}"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(s.requirement)}</span><span class="lc-row-detail quiet-id">\${esc(s.id)}</span></span></button></li>\`).join("")}</ul></div>\`;
  }
  if (orphans.length) {
    html += \`<div class="lc-card card"><h3>Code Files Without a Requirement (\${orphans.length})</h3><p class="lc-small-print muted" style="margin-top:0;">Tracked code files that no requirement points to yet.</p><ul class="lc-row-list file-list">\${orphans.map(r => \`<li><button type="button" class="lc-row file-item clickable" data-jump-file="\${esc(r.path)}" data-jump-kind="IMPL"><span class="lc-row-main file-item-body"><span class="lc-row-name fname">\${esc(fileName(r.path))}</span><span class="lc-row-detail fdir">\${dirNameHtml(r.path)}</span></span></button></li>\`).join("")}</ul></div>\`;
  }
  return html;
}

function renderCoverage(sys) {
  const rows = sys.reverseImpl || [];
  const covered = rows.filter(r => !r.orphan).length;
  const pct = rows.length ? Math.round((covered / rows.length) * 100) : 100;
  return \`
    <div class="lc-card card">
      <div class="lc-card-head card-head"><h3>Code Coverage</h3><span class="lc-mono lc-small-print quiet-id">\${covered}/\${rows.length} files (\${pct}%)</span></div>
      <div class="lc-progress cov-bar" data-tone="good" role="progressbar" aria-valuenow="\${pct}" aria-valuemin="0" aria-valuemax="100"><span class="cov-fill" style="width:\${pct}%"></span></div>
      <p class="lc-small-print muted" style="margin:8px 0 12px;">Shows whether every tracked code file belongs to at least one requirement.</p>
      <ul class="lc-row-list file-list">
        \${rows.map(r => \`
          <li><button type="button" class="lc-row file-item clickable" data-jump-file="\${esc(r.path)}" data-jump-kind="IMPL">
            <span class="lc-row-main file-item-body">
              <span class="lc-row-name fname">\${esc(fileName(r.path))}</span>
              <span class="lc-row-detail fdir">\${dirNameHtml(r.path)}</span>
            </span>
            \${!r.exists
              ? \`<span class="lc-meta-chip presence-tag missing" data-tone="bad"><span class="state-glyph" aria-hidden="true">\${presenceGlyph(false)}</span> Missing</span>\`
              : \`<span class="lc-telemetry-tag telemetry-tag \${r.orphan ? "st-orphan" : "st-aligned"}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>\${r.orphan ? "No req" : \`\${r.srqs.length} req\${r.srqs.length === 1 ? "" : "s"}\`}</span>\`}
          </button></li>
        \`).join("")}
      </ul>
    </div>
  \`;
}

function countGaps(sys) {
  return (
    sys.srqs.filter(s => s.unalignedChangeIncident || s.alignmentState === "drifted" || s.alignmentState === "unimplemented" || s.testStatus === "failed").length +
    (sys.reverseImpl || []).filter(r => r.orphan).length
  );
}

/**
 * Send a review decision to the server.
 *
 * The button is disabled while the request is in flight, the response is checked, and a
 * failure ends in an error toast instead of a silent no-op.
 */
function wireReviewButton(button, sys, status, bulk = false) {
  if (!button) return;
  button.addEventListener("click", async () => {
    const srqId = button.dataset.srq;
    // The note belongs to the window the button sits in: two open windows must
    // never send each other's note.
    const note = (button.closest(".float-win")?.querySelector(".review-note")?.value || "").trim();
    const payload = bulk ? { systemId: sys.id, status } : { systemId: sys.id, status, srqIds: [srqId] };
    if (note) payload.note = note;
    const wasDisabled = button.disabled;
    button.disabled = true;
    button.dataset.pending = "true";
    try {
      const res = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": CSRF }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (res.status === 401 && AUTH_ENABLED && typeof openAuthDialog === "function") {
          openAuthDialog(data.error || "Sign in to save your review.");
        }
        toast(data.error || "The review could not be saved.", true);
        return;
      }
      report = data.report;
      toast(data.queued ? "The review waits in the local outbox until the service of the records is back." : (status === "fulfilled" ? "Review recorded as fulfilled." : "Review recorded as violated."));
      renderAll(false);
    } catch (err) {
      toast("The review could not be sent: " + (err && err.message ? err.message : String(err)), true);
    } finally {
      button.disabled = wasDisabled;
      delete button.dataset.pending;
    }
  });
}

/**
 * Send a requirement review to the server.
 *
 * The requirement review is a decision about the requirement itself: it goes to its own
 * endpoint and never touches the alignment review. The reason of a dispute belongs to
 * the window the button sits in, so that two open windows never send each other's
 * reason — and a dispute without a reason is refused before it is sent.
 */
function wireRequirementReviewButton(button, sys, status) {
  if (!button) return;
  button.addEventListener("click", async () => {
    const targetId = button.dataset.target;
    const reason = (button.closest(".float-win")?.querySelector(".review-reason")?.value || "").trim();
    if (status === "disputed" && !reason) {
      toast("A disputed requirement needs a reason.", true);
      return;
    }
    const payload = { systemId: sys.id, status, targetId, ...(reason ? { reason } : {}) };
    const wasDisabled = button.disabled;
    button.disabled = true;
    button.dataset.pending = "true";
    try {
      const res = await fetch("/api/requirement-review", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": CSRF }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (res.status === 401 && AUTH_ENABLED && typeof openAuthDialog === "function") {
          openAuthDialog(data.error || "Sign in to save your requirement review.");
        }
        toast(data.error || "The requirement review could not be saved.", true);
        return;
      }
      report = data.report;
      toast(data.queued
        ? "The requirement review waits in the local outbox until the service of the records is back."
        : (status === "accepted" ? "Requirement accepted." : "Requirement disputed."));
      renderAll(false);
    } catch (err) {
      toast("The requirement review could not be sent: " + (err && err.message ? err.message : String(err)), true);
    } finally {
      button.disabled = wasDisabled;
      delete button.dataset.pending;
    }
  });
}

`
