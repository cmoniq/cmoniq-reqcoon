/**
 * The floating detail windows: the entity that opens its own window.
 *
 * Every inspectable entity opens a window of its own. The windows float, they
 * stack, they are dragged by their title bar and they are refreshed together.
 */
export const SCRIPT_WINDOWS = `const openWindows = new Map();
let topWindowZ = 40;

/**
 * The name a human would call the entity: the window title bar carries it.
 */
function windowTitle(kind, sys, id) {
  if (kind === "SRQ") {
    const s = sys.srqs.find(x => x.id === id);
    return s ? s.id : id;
  }
  if (kind === "WF") {
    const wf = (sys.workflows || []).find(x => x.id === id);
    return wf ? wf.id + " — " + wf.title : id;
  }
  if (kind === "IMPL" || kind === "TEST" || kind === "DOC") return fileName(id);
  const art = findArtefact(sys, kind, id);
  return art ? art.title : id;
}

/**
 * The window of an entity of a project.
 */
function openEntityWindow(kind, sys, id, toggle = true, opts = {}) {
  if (!sys) return null;
  const dockPane = Boolean(opts && opts.dockPane);
  const win = openDetailWindow({
    key: kind + ":" + sys.id + ":" + id,
    kind: kind,
    id: id,
    systemId: sys.id,
    title: windowTitle(kind, sys, id),
    docsUrl: sys.docsUrl,
    toggle: toggle,
    dockPane: dockPane,
  });
  if (win && typeof syncCockpitHash === "function" && ["VIS", "PRQ", "EPI", "UC", "SRQ", "WF"].includes(kind)) {
    syncCockpitHash(sys.id, id);
  }
  return win;
}

function syncPaneInspectorState() {
  if (typeof document === "undefined" || !document.documentElement) return;
  const hasDocked = [...openWindows.values()].some((item) => item && item.paneDocked);
  if (hasDocked) document.documentElement.setAttribute("data-pane-inspector", "true");
  else document.documentElement.removeAttribute("data-pane-inspector");
}

/**
 * The window of a project: its overview, its gaps and its coverage.
 */
function openProjectWindow(systemId, tab, toggle = !tab) {
  const sys = report.systems.find(s => s.id === systemId);
  if (!sys) return null;
  return openDetailWindow({
    key: "PROJECT:" + sys.id,
    kind: "PROJECT",
    id: sys.id,
    systemId: sys.id,
    title: systemDisplayName(sys),
    tab: tab || "detail",
    docsUrl: sys.docsUrl,
    toggle: toggle,
  });
}


/**
 * Open a window (or toggle it closed when triggered again from its Details button).
 */
function openDetailWindow(spec) {
  const layer = document.getElementById("floatingWindowsLayer");
  if (!layer) return null;
  const open = openWindows.get(spec.key);
  if (open) {
    if (spec.toggle) {
      closeDetailWindow(spec.key);
      return null;
    }
    if (spec.dockPane && !open.paneDocked) {
      open.paneDocked = true;
      if (open.el) {
        open.el.classList.add("is-pane-docked");
        const showGraph = open.el.querySelector(".float-win-show-graph");
        if (showGraph) showGraph.hidden = false;
      }
      syncPaneInspectorState();
    }
    focusDetailWindow(spec.key);
    pulseDetailWindow(spec.key);
    moveFocusIntoWindow(spec.key);
    return open;
  }
  const win = {
    key: spec.key,
    kind: spec.kind || "",
    id: spec.id || "",
    systemId: spec.systemId || "",
    title: spec.title || spec.key,
    tab: spec.tab || "",
    paneDocked: Boolean(spec.dockPane),
    x: 0,
    y: 0,
    z: 0,
    el: null,
    /* Where the focus came from: it goes back there when the window closes. */
    opener: windowOpener(spec),
  };
  win.el = buildDetailWindow(win, spec);
  layer.appendChild(win.el);
  if (win.paneDocked) {
    win.el.classList.add("is-pane-docked");
    win.el.style.left = "";
    win.el.style.top = "";
    win.el.style.width = "";
    win.el.style.maxHeight = "";
  } else {
    placeDetailWindow(win, spec);
  }
  openWindows.set(spec.key, win);
  syncPaneInspectorState();
  syncDetailButtonStates();
  focusDetailWindow(spec.key);
  moveFocusIntoWindow(spec.key);
  return win;
}

function syncDetailButtonStates() {
  const sys = curSystem();
  const sysId = sys ? sys.id : "";
  document.querySelectorAll("#chainSvg .node-open").forEach(btn => {
    const key = btn.dataset.kind + ":" + sysId + ":" + btn.dataset.id;
    const isOpen = openWindows.has(key);
    btn.classList.toggle("is-open", isOpen);
    btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });
  const projBtn = document.getElementById("projectDetailsBtn");
  if (projBtn) {
    const pid = inspectedSystemId || selectedSystemId;
    const pOpen = Boolean(pid && openWindows.has("PROJECT:" + pid));
    projBtn.setAttribute("aria-expanded", pOpen ? "true" : "false");
  }
}

function buildDetailWindow(win, spec) {
  const tpl = document.getElementById("floatWinTemplate");
  const el = tpl.content.firstElementChild.cloneNode(true);
  el.dataset.winKey = win.key;
  if (win.kind === "PROJECT") el.classList.add("win-project");
  el.setAttribute("aria-label", win.title);
  el.style.left = win.x + "px";
  el.style.top = win.y + "px";
  const kindEl = el.querySelector(".float-win-kind");
  if (kindEl) {
    kindEl.textContent = win.kind;
    const own = (win.kind === "PROJECT" || win.kind === "DOMAIN" || win.kind === "SKILL" || win.kind === "WF") ? "kind-system" : kindClass(win.kind);
    kindEl.className = "lc-kind-badge float-win-kind scope-badge " + own;
    kindEl.dataset.kind = own.replace(/^kind-/, "");
  }
  const titleEl = el.querySelector(".float-win-title");
  if (titleEl) titleEl.textContent = win.title;
  const docs = el.querySelector(".float-win-docs");
  if (docs) {
    if (spec.docsUrl) { docs.href = spec.docsUrl; docs.hidden = false; }
    else docs.remove();
  }
  const infoBtn = el.querySelector(".float-win-info");
  if (infoBtn) {
    infoBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      openInfoSection("Detail Window", infoBtn);
    });
  }
  const showGraphBtn = el.querySelector(".float-win-show-graph");
  if (showGraphBtn) {
    showGraphBtn.hidden = !win.paneDocked;
    showGraphBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeDetailWindow(win.key);
      if (selectedNode && typeof frameCameraOn === "function") {
        frameCameraOn(selectedNode.graphKey, false);
      }
    });
  }
  el.querySelector(".float-win-close").addEventListener("click", () => closeDetailWindow(win.key));
  el.querySelector(".float-win-head").addEventListener("mousedown", (ev) => startWindowDrag(ev, win));
  el.addEventListener("mousedown", () => focusDetailWindow(win.key));
  el.addEventListener("focusin", () => focusDetailWindow(win.key));
  // The body is rendered once the element belongs to the window: the renderer
  // reaches the body through the window.
  win.el = el;
  renderDetailWindowBody(win);
  return el;
}

/**
 * The body of a window: the details of the entity, or the tabs of a project.
 */
function renderDetailWindowBody(win) {
  const el = win.el;
  if (!el) return;
  const body = el.querySelector(".float-win-body");
  const tabs = el.querySelector(".float-win-tabs");
  if (!body || !tabs) return;
  const sys = win.systemId ? report.systems.find(s => s.id === win.systemId) : null;
  if (win.kind === "PROJECT") {
    const gaps = sys ? countGaps(sys) : 0;
    const items = [
      ["detail", "Overview"],
      ["gaps", gaps ? "Gaps & To-Do (" + gaps + ")" : "Gaps & To-Do"],
      ["coverage", "Code Coverage"],
    ];
    tabs.innerHTML = items.map(([k, lbl]) => '<button type="button" role="tab" class="lc-win-tab win-tab ' + (win.tab === k ? "active" : "") + '" data-win-tab="' + k + '" aria-selected="' + (win.tab === k) + '">' + lbl + "</button>").join("");
    tabs.querySelectorAll("[data-win-tab]").forEach(b => b.addEventListener("click", () => {
      win.tab = b.dataset.winTab;
      renderDetailWindowBody(win);
    }));
    body.innerHTML = !sys ? '<div class="muted">Project not found.</div>'
      : win.tab === "gaps" ? renderGaps(sys)
      : win.tab === "coverage" ? renderCoverage(sys)
      : renderSystemOverview(sys);
  } else if (win.kind === "DOMAIN") {
    tabs.innerHTML = "";
    body.innerHTML = renderOhpDetail(win.id);
  } else if (win.kind === "SKILL") {
    tabs.innerHTML = "";
    body.innerHTML = renderSkillDetail(win.id);
  } else {
    tabs.innerHTML = "";
    body.innerHTML = sys ? renderNodeDetail(sys, win.kind, win.id) : '<div class="muted">Project not found.</div>';
  }
  renderDetailWindowLineage(el, sys, win);
  wireWindowActions(el, sys, win);
}

function renderDetailWindowLineage(el, sys, win) {
  const lineageEl = el.querySelector(".float-win-lineage");
  if (!lineageEl) return;
  const isHierarchy = ["VIS", "PRQ", "EPI", "UC", "SRQ"].includes(win.kind);
  const model = typeof lastGraphModel !== "undefined" ? lastGraphModel : null;
  const key = win.kind + ":" + win.id;
  if (!isHierarchy || !sys || !model || typeof breadcrumbPathFor !== "function" || !model.nodes || !model.nodes.has(key)) {
    lineageEl.innerHTML = "";
    lineageEl.hidden = true;
    return;
  }
  const path = breadcrumbPathFor(model, key);
  if (!path.length || (!win.paneDocked && path.length < 2)) {
    lineageEl.innerHTML = "";
    lineageEl.hidden = true;
    return;
  }
  lineageEl.hidden = false;
  lineageEl.innerHTML = path.map((node, idx) => {
    const isCurrent = idx === path.length - 1;
    return (idx > 0 ? '<span class="lc-crumb-sep" aria-hidden="true">/</span>' : "")
      + '<button type="button" class="lc-crumb' + (isCurrent ? " is-active" : "") + '" data-lineage-kind="' + esc(node.kind) + '" data-lineage-id="' + esc(node.id) + '">' + esc(node.id) + "</button>";
  }).join("");
  lineageEl.querySelectorAll("[data-lineage-id]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const targetKind = btn.dataset.lineageKind;
      const targetId = btn.dataset.lineageId;
      if (!targetKind || !targetId || (targetKind === win.kind && targetId === win.id)) return;
      const keepDocked = Boolean(win.paneDocked);
      if (keepDocked) closeDetailWindow(win.key);
      openEntityWindow(targetKind, sys, targetId, false, { dockPane: keepDocked });
    });
  });
}

/**
 * The focus belongs to the window that has just opened. Without this the
 * keyboard stays outside the window, its close button and its tabs are out of
 * reach, and nothing tells the user that a window opened at all.
 */
function moveFocusIntoWindow(key) {
  const win = openWindows.get(key);
  if (!win || !win.el) return;
  if (win.el.contains(document.activeElement)) return;
  win.el.focus({ preventScroll: true });
}

/**
 * The window in front of the others.
 */
function focusDetailWindow(key) {
  const win = openWindows.get(key);
  if (!win || !win.el) return;
  win.z = ++topWindowZ;
  win.el.style.zIndex = String(win.z);
}

function closeDetailWindow(key) {
  const win = openWindows.get(key);
  if (!win) return;
  if (win.el) win.el.remove();
  openWindows.delete(key);
  syncPaneInspectorState();
  syncDetailButtonStates();
  /* The focus goes back where it came from: a closed window must not swallow
     the keyboard of the person who closed it. */
  const opener = win.opener;
  if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === "function") {
    opener.focus({ preventScroll: true });
  }
}

/**
 * The window that is open and in front: the one Escape closes.
 */
function closeTopDetailWindow() {
  let top = null;
  for (const win of openWindows.values()) if (!top || win.z > top.z) top = win;
  if (!top) return false;
  closeDetailWindow(top.key);
  return true;
}

/**
 * The entity is already open: the window pulses instead of opening a copy.
 */
function pulseDetailWindow(key) {
  const win = openWindows.get(key);
  if (!win || !win.el) return;
  win.el.classList.remove("pulse", "is-called");
  // The animation only runs again when the class comes back on.
  void win.el.offsetWidth;
  win.el.classList.add("pulse", "is-called");
  setTimeout(() => { if (win.el) win.el.classList.remove("pulse", "is-called"); }, 700);
}

/**
 * The report changed: the bodies of the open windows are rendered again, but
 * the windows keep their place and their order.
 */
function refreshDetailWindows() {
  for (const win of openWindows.values()) {
    if (!win.el) continue;
    const note = win.el.querySelector(".review-note");
    const noteValue = note ? note.value : "";
    renderDetailWindowBody(win);
    const fresh = win.el.querySelector(".review-note");
    if (fresh && noteValue) fresh.value = noteValue;
  }
}

/**
 * The title bar drags the window. The title bar stays inside the screen: a
 * window that cannot be reached again is worse than a window that is.
 */
function startWindowDrag(ev, win) {
  if (win.paneDocked) return;
  if (ev.button !== 0) return;
  if (ev.target.closest("button, a, input, textarea, select")) return;
  ev.preventDefault();
  focusDetailWindow(win.key);
  const startX = ev.clientX;
  const startY = ev.clientY;
  const originX = win.x;
  const originY = win.y;
  const move = (e) => {
    const maxX = Math.max(0, (window.innerWidth || 1280) - 80);
    const maxY = Math.max(0, (window.innerHeight || 800) - 44);
    win.x = Math.max(0, Math.min(maxX, originX + e.clientX - startX));
    win.y = Math.max(0, Math.min(maxY, originY + e.clientY - startY));
    win.el.style.left = win.x + "px";
    win.el.style.top = win.y + "px";
  };
  const up = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}

`
