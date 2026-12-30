/**
 * The drill-down Info Dialog controller (v1.4.0): breadcrumb trail starting with
 * the project name, full-height live specimen stage, and two-way part hover-linking.
 */
export const SCRIPT_INFO_DIALOG = `/* v1.4.0 Breadcrumb Drill-Down Info Dialogs: full breadcrumbs starting with project name,
   full-height Left live specimen + scrollable Right explanation & clickable parts + two-way
   data-part hover-linking (single in-place dialog, zero modal stacks). */
let activeInfoTrigger = null;
let activeInfoSection = "Main Canvas";
let infoRegistryCache = null;
let infoTrail = [];

function getInfoRegistry() {
  if (infoRegistryCache) return infoRegistryCache;
  const rawEl = document.getElementById("reqcoonInfoRegistry");
  if (!rawEl) return null;
  try {
    const parsed = JSON.parse(rawEl.textContent || "{}");
    const byId = new Map((parsed.flavors || []).map(f => [f.id, f]));
    infoRegistryCache = {
      project: parsed.project || "Reqcoon",
      sectionRoots: parsed.sectionRoots || {},
      byId,
    };
    return infoRegistryCache;
  } catch (err) {
    return null;
  }
}

function setInfoLinkedHover(bodyEl, partId, active) {
  if (!bodyEl || !partId) return;
  bodyEl.querySelectorAll('[data-part="' + partId + '"]').forEach(el => el.classList.toggle("is-linked-hover", active));
  bodyEl.querySelectorAll('[data-drill-id="' + partId + '"]').forEach(el => el.classList.toggle("is-linked-hover", active));
}

function renderInfoDialogView() {
  const reg = getInfoRegistry();
  const crumbsEl = document.getElementById("infoDialogTitle");
  const backBtn = document.getElementById("infoBackBtn");
  const bodyEl = document.getElementById("infoDialogBody");
  if (!reg || !crumbsEl || !bodyEl || !infoTrail.length) return;

  const activeId = infoTrail[infoTrail.length - 1];
  const active = reg.byId.get(activeId);
  if (!active) return;

  const crumbs = ['<button type="button" class="lc-info-crumb info-crumb" data-crumb-idx="0">' + esc(reg.project) + "</button>"];
  infoTrail.forEach((id, idx) => {
    const item = reg.byId.get(id);
    if (!item) return;
    crumbs.push('<span class="lc-info-crumb-sep info-crumb-sep" aria-hidden="true">/</span>');
    if (idx === infoTrail.length - 1) {
      crumbs.push('<span class="lc-info-crumb info-crumb is-current" aria-current="page">' + esc(item.name) + "</span>");
    } else {
      crumbs.push('<button type="button" class="lc-info-crumb info-crumb" data-crumb-idx="' + idx + '">' + esc(item.name) + "</button>");
    }
  });
  crumbsEl.innerHTML = crumbs.join("");
  if (backBtn) backBtn.hidden = infoTrail.length <= 1;

  const children = (active.children || []).map(cid => reg.byId.get(cid)).filter(Boolean);
  const partsHtml = children.length
    ? '<h3 class="lc-parts-heading">' + esc(active.kind === "section" ? "Components in " + active.name : "Parts inside " + active.name) + "</h3>"
      + '<ul class="lc-parts-list">'
      + children.map(c =>
        '<li><button type="button" class="lc-part-link" data-drill-id="' + esc(c.id) + '">'
        + '<span class="lc-part-mini" aria-hidden="true">' + c.miniHtml + "</span>"
        + '<span class="lc-part-copy"><span class="lc-part-head"><span class="lc-part-name">' + esc(c.name) + '</span><span class="lc-specimen-core info-core-id">' + esc(c.coreComponent) + "</span></span>"
        + '<span class="lc-part-role">' + esc(c.summary) + "</span></span>"
        + '<span class="lc-part-go" aria-hidden="true">›</span></button></li>'
      ).join("")
      + "</ul>"
    : "";

  const hintText = children.length
    ? "Hover a part on the right to highlight it here — or click any highlighted part directly."
    : "Atomic leaf component — live production CSS specimen.";

  bodyEl.innerHTML =
    '<div class="lc-info-split">'
    + '<div class="lc-info-specimen-pane">'
    + '<div class="lc-specimen-stage lc-specimen-stage-large">' + active.specimenHtml + "</div>"
    + '<p class="lc-specimen-hint">' + esc(hintText) + "</p>"
    + "</div>"
    + '<div class="lc-info-explain-pane">'
    + '<div class="lc-info-meta-row"><span class="lc-specimen-core info-core-id">' + esc(active.coreComponent) + '</span><span class="lc-specimen-anchor info-anchor">' + esc(active.anchor) + "</span></div>"
    + '<p class="lc-info-prose">' + esc(active.explanation) + "</p>"
    + partsHtml
    + "</div></div>";

  crumbsEl.querySelectorAll("[data-crumb-idx]").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.crumbIdx);
      infoTrail = infoTrail.slice(0, idx + 1);
      renderInfoDialogView();
    });
  });

  bodyEl.querySelectorAll("[data-drill-id]").forEach(btn => {
    const cid = btn.dataset.drillId;
    btn.addEventListener("mouseenter", () => setInfoLinkedHover(bodyEl, cid, true));
    btn.addEventListener("mouseleave", () => setInfoLinkedHover(bodyEl, cid, false));
    btn.addEventListener("focus", () => setInfoLinkedHover(bodyEl, cid, true));
    btn.addEventListener("blur", () => setInfoLinkedHover(bodyEl, cid, false));
    btn.addEventListener("click", () => {
      if (reg.byId.has(cid)) {
        infoTrail = [...infoTrail, cid];
        renderInfoDialogView();
      }
    });
  });

  bodyEl.querySelectorAll("[data-part]").forEach(partEl => {
    const cid = partEl.getAttribute("data-part");
    partEl.addEventListener("mouseenter", (e) => { e.stopPropagation(); setInfoLinkedHover(bodyEl, cid, true); });
    partEl.addEventListener("mouseleave", (e) => { e.stopPropagation(); setInfoLinkedHover(bodyEl, cid, false); });
    partEl.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (reg.byId.has(cid)) {
        infoTrail = [...infoTrail, cid];
        renderInfoDialogView();
      }
    });
  });
}

function setInfoOpen(open, sectionName, triggerBtn) {
  const layer = document.getElementById("infoLayer");
  if (!layer) return;
  if (open) {
    const reg = getInfoRegistry();
    const nextSection = sectionName || activeInfoSection || "Main Canvas";
    const rootId = (reg && reg.sectionRoots[nextSection]) || "reqcoon.section.main-canvas";
    activeInfoSection = nextSection;
    activeInfoTrigger = triggerBtn || document.getElementById("infoBtn");
    infoTrail = [rootId];
    renderInfoDialogView();
    layer.hidden = false;
    document.querySelectorAll("[data-info-section]").forEach(b => {
      b.setAttribute("aria-expanded", String(b === activeInfoTrigger));
    });
    const dialog = document.getElementById("infoDialog");
    if (dialog) dialog.focus({ preventScroll: true });
  } else {
    layer.hidden = true;
    document.querySelectorAll("[data-info-section]").forEach(b => {
      b.setAttribute("aria-expanded", "false");
    });
    const opener = activeInfoTrigger || document.getElementById("infoBtn");
    activeInfoTrigger = null;
    if (opener && document.contains(opener) && typeof opener.focus === "function") {
      opener.focus({ preventScroll: true });
    }
  }
}

function openInfoSection(sectionName, triggerBtn) {
  const layer = document.getElementById("infoLayer");
  if (!layer) return;
  const sameOpen = !layer.hidden && activeInfoSection === sectionName;
  setInfoOpen(!sameOpen, sectionName, triggerBtn);
}

document.getElementById("infoBackBtn")?.addEventListener("click", () => {
  if (infoTrail.length > 1) {
    infoTrail = infoTrail.slice(0, -1);
    renderInfoDialogView();
  }
});
document.getElementById("infoBtn").addEventListener("click", (ev) => {
  openInfoSection("Main Canvas", ev.currentTarget);
});
document.getElementById("projectsInfoBtn")?.addEventListener("click", (ev) => {
  openInfoSection("Projects Drawer", ev.currentTarget);
});
document.getElementById("infoCloseBtn").addEventListener("click", () => setInfoOpen(false));
document.querySelectorAll("[data-info-close]").forEach(node => node.addEventListener("click", () => setInfoOpen(false)));
/* The dialog is modal: the keyboard stays inside it while it is open. */
document.getElementById("infoLayer").addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const dialog = document.getElementById("infoDialog");
  const focusables = [...dialog.querySelectorAll("button, a[href]")];
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === dialog)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
});
`
