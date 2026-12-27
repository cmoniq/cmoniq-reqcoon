/**
 * The Projects drawer and the rizzstructions Drafting Rules Bar (Option A).
 *
 * When rizzstructions is active, a clean docked Rules Bar sits above the
 * projects graph showing the General layer and craft domains. Hovering or
 * selecting a domain highlights governed project plaques with crisp violet
 * contours — never drawing cones or floating boxes over the graph.
 */
export const SCRIPT_OVERHEAD_PROJECTOR = `let rizzPinnedDomain = "";
let rizzHoverTarget = "";

function setDrawerOpen(open) {
  const drawer = document.getElementById("projectsDrawer");
  if (!drawer) return;
  const shell = document.getElementById("projectsDrawerShell");
  drawerOpen = Boolean(open);
  drawer.classList.toggle("open", drawerOpen);
  if (shell) {
    shell.classList.toggle("open", drawerOpen);
    shell.dataset.open = drawerOpen ? "true" : "false";
  }
  drawer.setAttribute("aria-hidden", drawerOpen ? "false" : "true");
  const backdrop = document.getElementById("drawerBackdrop");
  if (backdrop) {
    backdrop.hidden = !drawerOpen;
    backdrop.classList.toggle("visible", drawerOpen);
  }
  const btn = document.getElementById("projectsDrawerBtn");
  if (btn) {
    btn.setAttribute("aria-expanded", drawerOpen ? "true" : "false");
    btn.setAttribute("title", drawerOpen ? "Slide Projects drawer back in" : "Slide out Projects drawer");
  }
  if (drawerOpen) {
    inspectedSystemId = selectedSystemId;
    renderRizzRulesBar();
    renderDag();
    renderProjectStrip();
    document.getElementById("drawerCloseBtn")?.focus({ preventScroll: true });
  } else {
    rizzPinnedDomain = "";
    rizzHoverTarget = "";
    focusGraphStart();
  }
}

/**
 * Whether rizzstructions is connected and turned on by the top-bar switch.
 */
function rizzIsActive() {
  if (typeof extVisible !== "undefined" && !extVisible.rizzstructions) return false;
  return Boolean(report.workspaceInstructions || (report.systems || []).some(s => s.instructionSet));
}

/**
 * The project IDs governed by the General layer or by a specific craft domain.
 */
function rizzProjectIds(domainId) {
  const instructions = report.workspaceInstructions;
  if (!instructions) return [];
  if (domainId === "general") return (report.systems || []).map(s => s.id);
  const domain = (instructions.domains || []).find(d => d.id === domainId);
  return domain && domain.usedByProjects ? domain.usedByProjects.slice() : [];
}

/**
 * Renders the docked Drafting Rules Bar above the projects topology graph.
 */
function renderRizzRulesBar() {
  const bar = document.getElementById("rizzRulesBar");
  if (!bar) return;
  const instructions = report.workspaceInstructions;
  const active = rizzIsActive() && Boolean(instructions);
  bar.hidden = !active;
  if (!active) {
    bar.innerHTML = "";
    rizzPinnedDomain = "";
    rizzHoverTarget = "";
    return;
  }

  const g = instructions.general;
  const generalBtn = g
    ? \`<button type="button" class="lc-rizz-btn rizz-general-btn \${rizzPinnedDomain === "general" ? "active" : ""}" data-rizz-domain="general" title="\${esc(g.description || "Always-on workspace rules")}">
        <span class="lc-diamond-pip rizz-badge-dot" aria-hidden="true"></span>
        <span class="rizz-general-lbl">General</span>
        <span class="lc-small-print rizz-general-meta">\${g.enabledReminderCount}/\${g.reminderCount} rem · \${g.alwaysSkills.length} skills</span>
      </button>\`
    : "";

  const domains = (instructions.domains || []).slice().sort((a, b) => {
    const ca = rizzProjectIds(a.id).length;
    const cb = rizzProjectIds(b.id).length;
    return (cb - ca) || a.id.localeCompare(b.id);
  });
  const domainChips = domains.map(d => {
    const count = rizzProjectIds(d.id).length;
    const pinned = rizzPinnedDomain === d.id;
    return \`<button type="button" class="lc-domain-chip rizz-domain-chip \${count ? "has-projects" : ""} \${pinned ? "active" : ""}" role="switch" aria-checked="\${pinned ? "true" : "false"}" aria-pressed="\${pinned ? "true" : "false"}" data-rizz-domain="\${esc(d.id)}" title="\${esc(d.id + (d.description ? " — " + d.description : ""))}">
      <span class="lc-chip-track chip-track" aria-hidden="true"><span class="lc-chip-thumb chip-thumb"></span></span>
      <span class="rizz-chip-name">\${esc(d.id)}</span>
      \${count ? \`<span class="lc-count rizz-chip-count">\${count}</span>\` : ""}
    </button>\`;
  }).join("");

  const studioLink = instructions.uiUrl
    ? \`<a class="lc-docs-link docs-link rizz-studio-link" href="\${esc(instructions.uiUrl)}" target="_blank" rel="noopener noreferrer">Studio</a>\`
    : "";

  bar.innerHTML = \`
    <div class="rizz-bar-inner">
      \${generalBtn}
      \${domainChips ? \`<div class="rizz-domain-list" role="group" aria-label="Craft domains">\${domainChips}</div>\` : ""}
      \${studioLink}
    </div>\`;

  bar.querySelectorAll("[data-rizz-domain]").forEach(btn => {
    const id = btn.dataset.rizzDomain;
    btn.addEventListener("mouseenter", () => focusRizz("domain:" + id));
    btn.addEventListener("mouseleave", () => focusRizz(""));
    btn.addEventListener("focus", () => focusRizz("domain:" + id));
    btn.addEventListener("blur", () => focusRizz(""));
    btn.addEventListener("click", () => {
      rizzPinnedDomain = rizzPinnedDomain === id ? "" : id;
      renderRizzRulesBar();
      applyRizzGraphHighlight();
      inspectOhpDomain(id);
    });
  });

  applyRizzGraphHighlight();
}

/**
 * Updates live hover/focus highlighting between the Rules Bar and project plaques.
 */
function focusRizz(target) {
  rizzHoverTarget = target || "";
  applyRizzGraphHighlight();
}

/**
 * Applies crisp violet contours on governed project plaques and matching domain chips
 * without ever drawing overlapping boxes or cones on top of the graph.
 */
function applyRizzGraphHighlight() {
  const svg = document.getElementById("dagSvg");
  const bar = document.getElementById("rizzRulesBar");
  const active = rizzIsActive();

  if (bar) {
    bar.querySelectorAll("[data-rizz-domain]").forEach(el => el.classList.remove("rizz-chip-match"));
  }
  if (svg) {
    svg.querySelectorAll(".sys-circle-g").forEach(el => el.classList.remove("sys-rizz-match", "sys-rizz-dim", "is-dim"));
  }
  if (!active) return;

  const focus = rizzHoverTarget || (rizzPinnedDomain ? "domain:" + rizzPinnedDomain : "");
  if (!focus) return;

  const sep = focus.indexOf(":");
  const kind = sep > 0 ? focus.slice(0, sep) : "";
  const id = sep > 0 ? focus.slice(sep + 1) : "";

  if (kind === "domain" && svg) {
    const governed = new Set(rizzProjectIds(id));
    if (governed.size > 0) {
      svg.querySelectorAll(".sys-circle-g").forEach(el => {
        const hit = governed.has(el.dataset.sys);
        el.classList.toggle("sys-rizz-match", hit);
        el.classList.toggle("sys-rizz-dim", !hit);
        el.classList.toggle("is-dim", !hit);
      });
    }
  } else if (kind === "project" && bar) {
    const sys = (report.systems || []).find(s => s.id === id);
    const attached = new Set((sys && sys.instructionSet && sys.instructionSet.domains) || []);
    bar.querySelectorAll("[data-rizz-domain]").forEach(el => {
      const domId = el.dataset.rizzDomain;
      if (domId === "general" || attached.has(domId)) el.classList.add("rizz-chip-match");
    });
  }
}
`
