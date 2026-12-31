/**
 * The strip of the projects and the detail of the projection.
 *
 * The strip lists the projects under the projector; the detail of a domain
 * opens the rules that the domain casts.
 */
export const SCRIPT_PROJECT_STRIP = `function renderProjectStrip() {
  const host = document.getElementById("projectStrip");
  if (!host) return;
  const targetId = inspectedSystemId || selectedSystemId;
  const sys = (report.systems || []).find(s => s.id === targetId) || curSystem();
  if (!sys) { host.innerHTML = ""; return; }
  const rollup = sys.rollup || {};
  const isLoaded = sys.id === selectedSystemId;
  const displayName = systemDisplayName(sys);
  const statusIcon = isLoaded
    ? \`<span class="lc-icon-tile strip-mode-ico is-loaded" title="Loaded in workspace" aria-label="Loaded in workspace"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 8.2 L6.5 11.6 L13 4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>\`
    : \`<span class="lc-icon-tile is-preview strip-mode-ico" title="Preselected for inspection" aria-label="Preselected for inspection"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="2.2" fill="currentColor"/><path d="M1.8 8 C3.6 4.7 5.7 3.5 8 3.5 C10.3 3.5 12.4 4.7 14.2 8 C12.4 11.3 10.3 12.5 8 12.5 C5.7 12.5 3.6 11.3 1.8 8 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></span>\`;

  const loadActionBtn = isLoaded
    ? \`<button type="button" class="lc-button lc-button-small strip-open-btn is-loaded" data-strip-close="requirements" title="Return to workspace canvas" aria-label="Return to workspace canvas"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.2 L6.5 11.6 L13 4.6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Active</span></button>\`
    : \`<button type="button" class="lc-button lc-button-small lc-button-accent strip-open-btn is-load" data-strip-load="\${esc(sys.id)}" title="Load this project into the main workspace" aria-label="\${esc("Load " + displayName)}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2.5 8 L10.5 8 M7.4 4.8 L10.8 8 L7.4 11.2 M13 3.2 L13 12.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Load</span></button>\`;

  /* Contextual rizzstructions ledger for the preselected project (Option A). */
  let rizzHtml = "";
  if (typeof rizzIsActive === "function" && rizzIsActive()) {
    const set = sys.instructionSet;
    const studioUrl = (set && set.uiUrl) || (report.workspaceInstructions && report.workspaceInstructions.uiUrl) || "";
    const studioLink = studioUrl
      ? \`<a class="lc-docs-link docs-link" href="\${esc(studioUrl)}" target="_blank" rel="noopener noreferrer">Studio</a>\`
      : "";
    if (set && set.linked) {
      const scopeBadges = [];
      if (set.develop) {
        const sc = (set.develop.skills ? set.develop.skills.length : 0);
        const ci = set.develop.instructionCount || 0;
        scopeBadges.push(\`<span class="lc-meta-chip strip-rizz-pill"><strong>develop</strong><span>\${set.develop.rulesExists ? "rules" : ""}\${set.develop.rulesExists && (sc || ci) ? " · " : ""}\${sc ? sc + " sk" : ""}\${sc && ci ? " · " : ""}\${ci ? ci + " cond" : ""}</span></span>\`);
      }
      if (set.use) {
        const sc = (set.use.skills ? set.use.skills.length : 0);
        const ci = set.use.instructionCount || 0;
        scopeBadges.push(\`<span class="lc-meta-chip strip-rizz-pill"><strong>use</strong><span>\${sc ? sc + " sk" : ""}\${sc && ci ? " · " : ""}\${ci ? ci + " cond" : ""}</span></span>\`);
      }
      const domChips = (set.domains || []).map(d =>
        \`<button type="button" class="lc-item-chip is-compact strip-rizz-chip" data-strip-domain="\${esc(d)}">\${esc(d)}</button>\`
      ).join("");
      rizzHtml = \`<div class="strip-rizz">
        <div class="strip-rizz-head"><span class="lc-group-label strip-rizz-title"><span class="lc-diamond-pip rizz-badge-dot" aria-hidden="true"></span>Instructions</span>\${studioLink}</div>
        \${scopeBadges.length ? \`<div class="strip-rizz-scopes">\${scopeBadges.join("")}</div>\` : ""}
        \${domChips ? \`<div class="strip-rizz-pills">\${domChips}</div>\` : ""}
      </div>\`;
    } else {
      rizzHtml = \`<div class="strip-rizz">
        <div class="strip-rizz-head"><span class="lc-group-label strip-rizz-title"><span class="lc-diamond-pip rizz-badge-dot" aria-hidden="true"></span>Instructions</span>\${studioLink}</div>
        <button type="button" class="lc-text-button strip-rizz-note" data-strip-domain="general">General always-on rules only →</button>
      </div>\`;
    }
  }

  const stripMarkId = "bm-" + resolveBrandSlug(sys.id);
  const stripMarkHtml = document.getElementById(stripMarkId)
    ? \`<svg class="strip-brand-mark" viewBox="0 0 32 32" width="36" height="36" aria-hidden="true"><use href="#\${esc(stripMarkId)}"/></svg>\`
    : "";

  host.innerHTML = \`
    <div class="strip-head">
      <div class="strip-title-row">
        <span class="strip-title-cluster">\${stripMarkHtml}<span class="strip-title sys-label-ui">\${esc(displayName)}</span></span>
        \${statusIcon}
      </div>
    </div>
    \${sys.description ? \`<p class="lc-small-print strip-desc">\${esc(sys.description)}</p>\` : ""}
    <div class="strip-stats">
      <div class="lc-cell strip-stat-cell"><span class="lc-cell-value strip-stat-num">\${rollup.total || 0}</span><span class="lc-group-label strip-stat-lbl">Reqs</span></div>
      <div class="lc-cell strip-stat-cell \${rollup.aligned ? "st-good" : ""}"\${rollup.aligned ? ' data-tone="good"' : ""}><span class="lc-cell-value strip-stat-num">\${rollup.aligned || 0}</span><span class="lc-group-label strip-stat-lbl">Synced</span></div>
      <div class="lc-cell strip-stat-cell"><span class="lc-cell-value strip-stat-num">\${rollup.stale || 0}</span><span class="lc-group-label strip-stat-lbl">Stale</span></div>
      <div class="lc-cell strip-stat-cell \${rollup.drifted ? "st-bad" : ""}"\${rollup.drifted ? ' data-tone="bad"' : ""}><span class="lc-cell-value strip-stat-num">\${rollup.drifted || 0}</span><span class="lc-group-label strip-stat-lbl">Broken</span></div>
    </div>
    \${rizzHtml}
    <div class="strip-actions">
      \${loadActionBtn}
      <div class="strip-tabs">
        <button type="button" class="lc-icon-button strip-btn" data-strip-tab="detail" title="Project overview dossier" aria-label="Overview"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.2 6h5.6M5.2 8.5h5.6M5.2 11h3.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></button>
        <button type="button" class="lc-icon-button strip-btn" data-strip-tab="gaps" title="Gaps & to-do" aria-label="Gaps"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 2.4 L14 13.2 L2 13.2 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6.4v3.2M8 11.4v.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
        <button type="button" class="lc-icon-button strip-btn" data-strip-tab="coverage" title="Code coverage" aria-label="Coverage"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="2.5" y="9" width="2.8" height="4.5" rx=".6" fill="currentColor"/><rect x="6.6" y="6" width="2.8" height="7.5" rx=".6" fill="currentColor"/><rect x="10.7" y="3" width="2.8" height="10.5" rx=".6" fill="currentColor"/></svg></button>
        \${LIVE ? \`<button type="button" class="lc-icon-button strip-btn" data-strip-map="\${esc(sys.id)}" title="Show on System Map" aria-label="Show on System Map"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="3.5" cy="4" r="1.6"/><circle cx="12.5" cy="4" r="1.6"/><circle cx="8" cy="12" r="1.6"/><line x1="5.1" y1="4" x2="10.9" y2="4"/><line x1="4.4" y1="5.4" x2="7.1" y2="10.6"/><line x1="11.6" y1="5.4" x2="8.9" y2="10.6"/></svg></button>\` : ""}
      </div>
    </div>\`;
  host.querySelectorAll("[data-strip-tab]").forEach(b => b.addEventListener("click", () => {
    openProjectWindow(sys.id, b.dataset.stripTab);
  }));
  host.querySelector("[data-strip-load]")?.addEventListener("click", (ev) => {
    const id = ev.currentTarget.dataset.stripLoad;
    selectedSystemId = id;
    inspectedSystemId = id;
    selectedNode = null;
    renderAll(true);
    setDrawerOpen(false);
  });
  host.querySelector("[data-strip-close]")?.addEventListener("click", () => setDrawerOpen(false));
  host.querySelectorAll("[data-strip-domain]").forEach(b => b.addEventListener("click", () => {
    inspectOhpDomain(b.dataset.stripDomain);
  }));
  host.querySelector("[data-strip-map]")?.addEventListener("click", (ev) => {
    const id = ev.currentTarget.dataset.stripMap;
    if (typeof openSystemMapForPart === "function") openSystemMapForPart(id);
  });
}

/**
 * What the projector cannot say in light: the rules of a domain, the skills it
 * carries and the projects it governs.
 */
function renderOhpDetail(domainId) {
  const instructions = report.workspaceInstructions;
  if (!instructions) return "";
  if (domainId === "general") {
    const g = instructions.general;
    if (!g) return "";
    return \`
      <div class="lc-card card">
        <div class="lc-card-head card-head"><span>General rules (always on)</span></div>
        \${g.description ? \`<div class="lc-small-print muted">\${esc(g.description)}</div>\` : ""}
        <div class="scope-stat"><span>Reminders</span><span>\${g.enabledReminderCount}/\${g.reminderCount} enabled</span></div>
        <div class="scope-stat"><span>Always-on skills</span><span>\${g.alwaysSkills.length}</span></div>
        <div class="scope-stat"><span>Projects</span><span>\${(report.systems || []).length}</span></div>
        <div class="skill-pills">\${g.alwaysSkills.map(s => \`<button type="button" class="lc-item-chip is-compact skill-pill \${s.exists ? "" : "missing"}"\${s.exists ? "" : ' data-tone="bad"'} data-skill-id="\${esc(s.id)}"><span class="state-glyph" aria-hidden="true">\${presenceGlyph(s.exists)}</span> \${esc(s.id)}</button>\`).join("")}</div>
      </div>\`;
  }
  const d = (instructions.domains || []).find(x => x.id === domainId);
  if (!d) return "";
  return \`
    <div class="lc-card card">
      <div class="lc-card-head card-head"><span>\${esc(d.id)}</span>\${d.uiUrl ? \`<a class="lc-docs-link docs-link" href="\${esc(d.uiUrl)}" target="_blank" rel="noopener noreferrer">Open in Studio</a>\` : ""}</div>
      \${d.description ? \`<div class="lc-small-print muted">\${esc(d.description)}</div>\` : ""}
      <div class="scope-stat"><span>Rules</span><span class="lc-mono">\${esc(d.rulesPath || "—")}</span></div>
      <div class="scope-stat"><span>Skills</span><span>\${(d.skills || []).length}</span></div>
      <div class="scope-stat"><span>Conditional instructions</span><span>\${d.instructionCount || 0}</span></div>
      <div class="scope-stat"><span>Projects</span><span>\${esc((d.usedByProjects || []).map(systemDisplayName).join(", ") || "nobody yet")}</span></div>
      <div class="skill-pills">\${(d.skills || []).map(s => \`<button type="button" class="lc-item-chip is-compact skill-pill \${s.exists ? "" : "missing"}"\${s.exists ? "" : ' data-tone="bad"'} data-skill-id="\${esc(s.id)}"><span class="state-glyph" aria-hidden="true">\${presenceGlyph(s.exists)}</span> \${esc(s.id)}</button>\`).join("")}</div>
    </div>\`;
}

/**
 * A card of the glass band opens a window with the rules of its domain.
 */
function inspectOhpDomain(domainId) {
  if (!renderOhpDetail(domainId)) return;
  const instructions = report.workspaceInstructions;
  const domain = ((instructions && instructions.domains) || []).find(d => d.id === domainId);
  openDetailWindow({
    key: "DOMAIN:" + domainId,
    kind: "DOMAIN",
    id: domainId,
    title: domainId === "general" ? "General rules" : domainId,
    docsUrl: domain ? domain.uiUrl : (instructions ? instructions.uiUrl : undefined),
  });
}

/* ==========================================================================
   THE FLOATING DETAIL WINDOWS

   Every inspectable entity opens a window of its own. The windows stack when
   they are clicked, the title bar drags them, and an entity that is already
   open is never opened twice: its window comes to the front and pulses.
   ========================================================================== */
`
