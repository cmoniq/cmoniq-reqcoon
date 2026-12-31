/**
 * Inbound and outbound URL hash deep links for Reqcoon Cockpit.
 *
 * Supported hashes:
 * - `#project=<systemId>&node=<VIS|PRQ|EPI|UC|SRQ id>`
 * - `#node=<id>` (auto-resolves the owning project across `report.systems`)
 * - `#project=<systemId>`
 *
 * Selecting a deep-linked node switches to its owning project, focuses the
 * chain graph on that node, frames the camera, and opens its detail window.
 */
export const SCRIPT_DEEP_LINK = `const EMBED_PANE_VALUE = "pane";
const NARROW_INSPECTOR_BREAKPOINT_PX = 760;

function isEmbeddedPane() {
  try {
    const search = typeof window !== "undefined" && window && window.location ? window.location.search : "";
    return new URLSearchParams(search || "").get("embed") === EMBED_PANE_VALUE;
  } catch {
    return false;
  }
}

function shouldDockInspectorPane() {
  if (isEmbeddedPane()) return true;
  if (typeof window !== "undefined" && typeof window.innerWidth === "number" && window.innerWidth > 0) {
    return window.innerWidth < NARROW_INSPECTOR_BREAKPOINT_PX;
  }
  return false;
}

function buildFullCockpitUrl() {
  try {
    if (typeof window === "undefined" || !window || !window.location || !window.location.href) return "/";
    const parsed = new URL(window.location.href);
    parsed.searchParams.delete("embed");
    return parsed.toString();
  } catch {
    return "/";
  }
}

function syncEmbedPaneChrome() {
  if (typeof document === "undefined" || !document || !document.documentElement) return;
  if (isEmbeddedPane()) {
    document.documentElement.setAttribute("data-embed", EMBED_PANE_VALUE);
  } else {
    document.documentElement.removeAttribute("data-embed");
  }
  const openFull = typeof document.getElementById === "function" ? document.getElementById("openFullBtn") : null;
  if (openFull) openFull.href = buildFullCockpitUrl();
}

function parseCockpitHash(rawHash) {
  const text = String(rawHash || "").replace(/^#/, "").trim();
  if (!text) return null;
  if (text === "map") return { project: "", node: "", view: "map", part: "", lens: "" };
  const params = new URLSearchParams(text);
  const view = (params.get("view") || "").trim();
  const project = (params.get("project") || "").trim();
  const node = (params.get("node") || "").trim();
  const part = (params.get("part") || "").trim();
  const lens = (params.get("lens") || "").trim();
  if (!project && !node && view !== "map") return null;
  return { project, node, view, part, lens };
}

function findNodeInSystem(sys, nodeId) {
  if (!sys || !nodeId) return null;
  const srq = (sys.srqs || []).find(s => s.id === nodeId);
  if (srq) return { sys, kind: "SRQ", id: srq.id, graphKey: "SRQ:" + srq.id };
  const wf = (sys.workflows || []).find(w => w.id === nodeId);
  if (wf) return { sys, kind: "WF", id: wf.id, graphKey: null };
  const vis = (sys.visions || []).find(v => v.id === nodeId);
  if (vis) return { sys, kind: "VIS", id: vis.id, graphKey: "VIS:" + vis.id };
  for (const prq of sys.prqs || []) {
    if (prq.id === nodeId) return { sys, kind: "PRQ", id: prq.id, graphKey: "PRQ:" + prq.id };
    for (const epi of prq.epics || []) {
      if (epi.id === nodeId) return { sys, kind: "EPI", id: epi.id, graphKey: "EPI:" + epi.id };
      for (const uc of epi.ucs || []) {
        if (uc.id === nodeId) return { sys, kind: "UC", id: uc.id, graphKey: "UC:" + uc.id };
      }
    }
    for (const uc of prq.directUcs || []) {
      if (uc.id === nodeId) return { sys, kind: "UC", id: uc.id, graphKey: "UC:" + uc.id };
    }
  }
  const looseUc = (sys.unattachedUcs || []).find(u => u.id === nodeId);
  if (looseUc) return { sys, kind: "UC", id: looseUc.id, graphKey: "UC:" + looseUc.id };
  return null;
}

function resolveDeepLinkNode(projectId, nodeId) {
  const systems = (report && report.systems) || [];
  if (projectId) {
    const preferred = systems.find(s => s.id === projectId);
    const inPreferred = findNodeInSystem(preferred, nodeId);
    if (inPreferred) return inPreferred;
  }
  for (const sys of systems) {
    const found = findNodeInSystem(sys, nodeId);
    if (found) return found;
  }
  return null;
}

function syncCockpitHash(projectId, nodeId) {
  if (!projectId && !nodeId) return;
  if (typeof URLSearchParams === "undefined" || typeof history === "undefined" || !history || typeof history.replaceState !== "function") return;
  const params = new URLSearchParams();
  if (projectId) params.set("project", projectId);
  if (nodeId) params.set("node", nodeId);
  const search = typeof window !== "undefined" && window && window.location && window.location.search ? window.location.search : "";
  try {
    history.replaceState(null, "", search + "#" + params.toString());
  } catch {
    // Hash mirroring is optional.
  }
  syncEmbedPaneChrome();
}

function applyCockpitDeepLink() {
  syncEmbedPaneChrome();
  const rawHash = typeof window !== "undefined" && window && window.location ? window.location.hash : "";
  const parsed = parseCockpitHash(rawHash);
  if (!parsed) return false;
  if (parsed.view === "map" && !parsed.project && !parsed.node) {
    if (typeof setSystemMapOpen === "function") {
      const focus = parsed.lens
        ? { activateLayers: ["reqcoon-workflows"], lensId: parsed.lens }
        : parsed.part
          ? { component: parsed.part }
          : undefined;
      setSystemMapOpen(true, focus);
    }
    return true;
  }
  if (typeof setSystemMapOpen === "function" && typeof systemMapOpen !== "undefined" && systemMapOpen) {
    setSystemMapOpen(false);
  }
  const systems = (report && report.systems) || [];

  if (parsed.node) {
    const found = resolveDeepLinkNode(parsed.project, parsed.node);
    if (found) {
      selectedSystemId = found.sys.id;
      inspectedSystemId = found.sys.id;
      selectedNode = found.graphKey ? { kind: found.kind, id: found.id, graphKey: found.graphKey } : null;
      if (found.graphKey) camFocusKey = found.graphKey;
      renderAll(true);
      if (found.graphKey && typeof frameCameraOn === "function") frameCameraOn(found.graphKey, false);
      if (typeof openEntityWindow === "function") {
        openEntityWindow(found.kind, found.sys, found.id, false, { dockPane: shouldDockInspectorPane() });
      }
      syncEmbedPaneChrome();
      return true;
    }
    if (parsed.project && systems.some(s => s.id === parsed.project)) {
      selectedSystemId = parsed.project;
      inspectedSystemId = parsed.project;
      selectedNode = null;
      renderAll(true);
    }
    toast('Requirement "' + parsed.node + '" was not found in this workspace.', true);
    return false;
  }

  if (parsed.project) {
    const sys = systems.find(s => s.id === parsed.project);
    if (sys) {
      selectedSystemId = sys.id;
      inspectedSystemId = sys.id;
      selectedNode = null;
      renderAll(true);
      return true;
    }
    toast('Project "' + parsed.project + '" was not found in this workspace.', true);
  }
  return false;
}
`
