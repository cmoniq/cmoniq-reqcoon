/**
 * Floating detail window controls and skill detail rendering (SRQ-REQ-038, SRQ-REQ-057).
 *
 * Kept separate from `windows.ts` so window lifecycle management and interactive body
 * controls each stay concise.
 */
export const SCRIPT_WINDOW_CONTROLS = `/**
 * The controls of a window belong to that window: a second window of another
 * entity must never answer for them.
 */
function resolveJumpSystem(fallbackSys, projectId) {
  if (!projectId || (fallbackSys && fallbackSys.id === projectId)) return fallbackSys;
  const found = (report && report.systems || []).find(x => x.id === projectId);
  return found || fallbackSys;
}

function wireWindowActions(el, sys, win) {
  el.querySelectorAll("[data-jump-srq]").forEach(node => node.addEventListener("click", () => {
    openEntityWindow("SRQ", resolveJumpSystem(sys, node.dataset.jumpProject), node.dataset.jumpSrq, false);
  }));
  el.querySelectorAll("[data-jump-uc]").forEach(node => node.addEventListener("click", () => {
    openEntityWindow("UC", resolveJumpSystem(sys, node.dataset.jumpProject), node.dataset.jumpUc, false);
  }));
  el.querySelectorAll("[data-jump-prq]").forEach(node => node.addEventListener("click", () => {
    openEntityWindow("PRQ", resolveJumpSystem(sys, node.dataset.jumpProject), node.dataset.jumpPrq, false);
  }));
  el.querySelectorAll("[data-jump-workflow]").forEach(node => node.addEventListener("click", () => {
    openEntityWindow("WF", resolveJumpSystem(sys, node.dataset.jumpWorkflowProject), node.dataset.jumpWorkflow, false);
  }));
  el.querySelectorAll("[data-show-workflow-map]").forEach(node => node.addEventListener("click", () => {
    if (typeof openSystemMapForWorkflow === "function") {
      openSystemMapForWorkflow(
        node.dataset.mapSys || (sys && sys.id) || "",
        node.dataset.showWorkflowMap || "",
        node.dataset.mapView || "",
        node.dataset.mapHasConn === "1",
      );
    }
  }));
  el.querySelectorAll("[data-jump-file]").forEach(node => node.addEventListener("click", () => {
    openEntityWindow(node.dataset.jumpKind || "IMPL", sys, node.dataset.jumpFile, false);
  }));
  el.querySelectorAll("[data-filter-jump]").forEach(node => node.addEventListener("click", () => {
    // The provenance row jumps to the AI filter, the status rows to the alignment filter.
    if (node.dataset.filterJump === "ai-drafted") {
      aiDraftOnly = true;
      stateFilter = "all";
    } else {
      stateFilter = node.dataset.filterJump;
    }
    selectedNode = null;
    renderAll(true);
  }));
  el.querySelectorAll("[data-tab-jump]").forEach(node => node.addEventListener("click", () => {
    win.tab = node.dataset.tabJump;
    renderDetailWindowBody(win);
  }));
  el.querySelectorAll("[data-switch-sys]").forEach(node => node.addEventListener("click", () => {
    const target = node.dataset.switchSys;
    if (report.systems.some(x => x.id === target)) {
      selectedSystemId = target;
      selectedNode = null;
      renderAll(true);
      openProjectWindow(target);
    }
  }));
  el.querySelectorAll("[data-skill-id]").forEach(node => node.addEventListener("click", () => {
    openDetailWindow({ key: "SKILL:" + node.dataset.skillId, kind: "SKILL", id: node.dataset.skillId, title: node.dataset.skillId });
  }));
  wireReviewButton(el.querySelector('[data-review-action="fulfilled"]'), sys, "fulfilled");
  wireReviewButton(el.querySelector('[data-review-action="violated"]'), sys, "violated");
  wireReviewButton(el.querySelector('[data-review-action="fulfilled-all"]'), sys, "fulfilled", true);
  // The requirement review has its own buttons: the decision about the requirement
  // itself never travels with the decision about its fulfilment.
  wireRequirementReviewButton(el.querySelector('[data-requirement-review-action="accepted"]'), sys, "accepted");
  wireRequirementReviewButton(el.querySelector('[data-requirement-review-action="disputed"]'), sys, "disputed");
  // Every proposal of the requirement has its own buttons: a decision belongs to one
  // proposal, so the buttons of the other proposals never travel with it.
  el.querySelectorAll("[data-proposal-action]").forEach(button => {
    wireProposalDecisionButton(button, sys, button.dataset.proposalAction);
  });
  const versionSelect = el.querySelector("[data-version-select]");
  if (versionSelect && LIVE) {
    versionSelect.addEventListener("change", async () => {
      const seq = ++stateReloadSeq;
      const targetSys = versionSelect.dataset.versionSelect || (sys ? sys.id : "");
      const chosen = versionSelect.value;
      versionSelect.disabled = true;
      showStageLoading("Loading system version…");
      try {
        const res = await fetch("/api/state?project=" + encodeURIComponent(targetSys) + "&systemVersion=" + encodeURIComponent(chosen));
        if (seq !== stateReloadSeq) return;
        if (!res.ok) throw new Error("Failed to switch version (" + res.status + ").");
        const state = await res.json();
        if (seq !== stateReloadSeq) return;
        report = state.report;
        proposals = state.proposals || {};
        hideStageLoading();
        renderAll(false);
      } catch (err) {
        if (seq !== stateReloadSeq) return;
        hideStageLoading();
        toast("Could not load system version: " + (err && err.message ? err.message : String(err)), true);
      } finally {
        if (seq === stateReloadSeq) versionSelect.disabled = false;
      }
    });
  }
}

/**
 * The window of a skill: where it lives and whether it is there.
 */
function renderSkillDetail(skillId) {
  const instructions = report.workspaceInstructions;
  if (!instructions) return '<div class="muted">No project handbook.</div>';
  // The always-on skills belong to the general layer, the others to their domain.
  const general = instructions.general;
  const generalSkill = general ? (general.alwaysSkills || []).find(s => s.id === skillId) : null;
  if (generalSkill) {
    return \`
      <div class="lc-card card">
        <div class="lc-card-head card-head"><span>\${esc(generalSkill.id)}</span></div>
        <div class="lc-small-print muted">An always-on skill of the general layer.</div>
        <div class="scope-stat"><span>Path</span><span class="lc-mono mono">\${esc(generalSkill.path || "—")}</span></div>
        <div class="scope-stat"><span>On the disk</span><span><span class="state-glyph" aria-hidden="true">\${presenceGlyph(generalSkill.exists)}</span> \${generalSkill.exists ? "present" : "missing"}</span></div>
        \${instructions.uiUrl ? \`<a class="lc-docs-link docs-link" href="\${esc(instructions.uiUrl)}" target="_blank" rel="noopener noreferrer">Open in Studio</a>\` : ""}
      </div>\`;
  }
  for (const domain of instructions.domains || []) {
    const skill = (domain.skills || []).find(s => s.id === skillId);
    if (!skill) continue;
    return \`
      <div class="lc-card card">
        <div class="lc-card-head card-head"><span>\${esc(skill.id)}</span></div>
        <div class="lc-small-print muted">A skill of the domain <strong>\${esc(domain.id)}</strong>.</div>
        <div class="scope-stat"><span>Path</span><span class="lc-mono mono">\${esc(skill.path || "—")}</span></div>
        <div class="scope-stat"><span>On the disk</span><span><span class="state-glyph" aria-hidden="true">\${presenceGlyph(skill.exists)}</span> \${skill.exists ? "present" : "missing"}</span></div>
        \${domain.uiUrl ? \`<a class="lc-docs-link docs-link" href="\${esc(domain.uiUrl)}" target="_blank" rel="noopener noreferrer">Open in Studio</a>\` : ""}
      </div>\`;
  }
  return '<div class="muted">Skill not found.</div>';
}
`
