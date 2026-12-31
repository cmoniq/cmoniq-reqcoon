/**
 * Client script binding `@cmoniq/cmoniq-map`'s shared host and modal controllers
 * (`createHostMapController`, `createMapDialogController`) inside Reqcoon's header
 * trigger (`#systemMapToggleBtn`) and pop-up modal (`#systemMapModal`).
 *
 * Lazily loads `/api/map` and active layers on first open, persists layer/view toggles in
 * `localStorage`, resolves live sibling cockpit links for selected parts, focuses specific
 * projects or workflow lenses from Reqcoon cards, closes cleanly when following `#project=...`,
 * and never logs private map names to the browser console.
 */
import {
  REQUIREMENTS_LAYER_ENDPOINT,
  REQUIREMENTS_LAYER_ID,
  REQUIREMENTS_LAYER_NAME,
} from "../../../core/requirements-map-layer.js"
import { WORKFLOW_MAP_LAYER_ID, WORKFLOW_MAP_LAYER_NAME } from "../../../core/workflow-map.js"
import { WORKFLOW_MAP_LAYER_ENDPOINT } from "../../map-routes.js"
import {
  ACTIVITY_LAYER_ENDPOINT,
  ACTIVITY_LAYER_ID,
  ACTIVITY_LAYER_NAME,
  HEALTH_LAYER_ENDPOINT,
  HEALTH_LAYER_ID,
  HEALTH_LAYER_NAME,
} from "../../map-siblings.js"

export const SCRIPT_SYSTEM_MAP = `
let systemMapOpen = false;
let systemMapModulePromise = null;
let systemMapHostController = null;
let systemMapDialogController = null;
let systemMapInitPromise = null;
let suppressReqcoonMapHashSync = false;

const REQCOON_MAP_STORAGE_KEY = "cmoniq-map:reqcoon";
const REQCOON_WORKFLOW_LAYER_ID = ${JSON.stringify(WORKFLOW_MAP_LAYER_ID)};
const REQCOON_DEFAULT_MAP_LAYERS = [
  { id: ${JSON.stringify(REQUIREMENTS_LAYER_ID)}, name: ${JSON.stringify(REQUIREMENTS_LAYER_NAME)}, endpoint: ${JSON.stringify(REQUIREMENTS_LAYER_ENDPOINT)}, timeoutMs: 10000, defaultActive: true },
  { id: ${JSON.stringify(WORKFLOW_MAP_LAYER_ID)}, name: ${JSON.stringify(WORKFLOW_MAP_LAYER_NAME)}, endpoint: ${JSON.stringify(WORKFLOW_MAP_LAYER_ENDPOINT)}, timeoutMs: 10000, defaultActive: false },
  { id: ${JSON.stringify(HEALTH_LAYER_ID)}, name: ${JSON.stringify(HEALTH_LAYER_NAME)}, endpoint: ${JSON.stringify(HEALTH_LAYER_ENDPOINT)}, timeoutMs: 10000, defaultActive: false },
  { id: ${JSON.stringify(ACTIVITY_LAYER_ID)}, name: ${JSON.stringify(ACTIVITY_LAYER_NAME)}, endpoint: ${JSON.stringify(ACTIVITY_LAYER_ENDPOINT)}, timeoutMs: 10000, defaultActive: false },
];

function loadCmoniqMapModule() {
  if (!systemMapModulePromise) {
    systemMapModulePromise = import("/assets/cmoniq-map/index.js");
  }
  return systemMapModulePromise;
}

function normalizeReqcoonPartId(raw) {
  const lower = String(raw || "").trim().toLowerCase();
  if (lower === "tracehound-pro" || lower === "tracehound-ui") return "tracehound";
  if (lower === "quotapus-pro") return "quotapus";
  return lower;
}

function resolveReqcoonPartCockpitLink(part) {
  if (!part || typeof part.id !== "string") return null;
  const targetId = normalizeReqcoonPartId(part.id);
  if (targetId === "reqcoon") return null;
  const list = Array.isArray(window.__reqcoonAvailableCockpits) ? window.__reqcoonAvailableCockpits : [];
  const sibling = list.find((item) => normalizeReqcoonPartId(item && item.tool) === targetId && typeof item.url === "string" && item.url.length > 0);
  if (!sibling) return null;
  try {
    const parsed = new URL(sibling.url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (typeof isEmbeddedPane === "function" && isEmbeddedPane() && !parsed.searchParams.has("embed")) {
      parsed.searchParams.set("embed", "pane");
    }
    const theme = typeof readActiveTheme === "function"
      ? readActiveTheme()
      : (document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
    parsed.searchParams.set("theme", theme);
    return { href: parsed.toString(), label: "Open " + (sibling.label || sibling.tool) + " cockpit" };
  } catch {
    return null;
  }
}

function syncReqcoonMapHash(open, selection) {
  if (suppressReqcoonMapHashSync || typeof history === "undefined" || !history || typeof history.replaceState !== "function") return;
  try {
    const search = typeof window !== "undefined" && window.location && window.location.search ? window.location.search : "";
    if (!open) {
      const cur = typeof parseCockpitHash === "function" ? parseCockpitHash(window.location.hash) : null;
      if (cur && cur.view === "map") {
        history.replaceState(null, "", search || (window.location.pathname || "/"));
      }
      return;
    }
    const params = new URLSearchParams();
    params.set("view", "map");
    if (selection && selection.component) params.set("part", selection.component);
    else if (selection && selection.lens && selection.lens.id) params.set("lens", selection.lens.id);
    const nextHash = "#" + params.toString();
    if (window.location.hash !== nextHash) {
      history.replaceState(null, "", search + nextHash);
    }
  } catch {
    // Hash mirroring is optional.
  }
}

async function ensureReqcoonMapDialog() {
  if (systemMapDialogController) return systemMapDialogController;
  if (systemMapInitPromise) return systemMapInitPromise;
  const modalEl = document.getElementById("systemMapModal");
  const dialogEl = document.getElementById("systemMapDialog");
  const scrimEl = document.getElementById("systemMapScrim");
  const closeEl = document.getElementById("systemMapCloseBtn");
  const refreshEl = document.getElementById("systemMapRefreshBtn");
  const mountEl = document.getElementById("systemMapMount");
  const metaEl = document.getElementById("systemMapMeta");
  const triggerEl = document.getElementById("systemMapToggleBtn");
  if (!modalEl || !dialogEl || !mountEl) return null;

  systemMapInitPromise = loadCmoniqMapModule().then((mapMod) => {
    if (systemMapDialogController) return systemMapDialogController;
    systemMapHostController = mapMod.createHostMapController({
      mountEl,
      metaEl,
      storageKey: REQCOON_MAP_STORAGE_KEY,
      initialLevel: "tools",
      initialLayers: REQCOON_DEFAULT_MAP_LAYERS,
      loadMap: async () => {
        const res = await fetch("/api/map", { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.json();
      },
      loadLayer: async (desc, opts) => {
        const url = opts && opts.forceRefresh ? desc.endpoint + "?refresh=1" : desc.endpoint;
        const res = await fetch(url, {
          cache: "no-store",
          ...(opts && opts.signal ? { signal: opts.signal } : {}),
        });
        let data = null;
        try { data = await res.json(); } catch { data = null; }
        if (!res.ok || !data || data.status !== "ready") {
          const reason = data && typeof data.reason === "string" && data.reason.trim().length > 0
            ? data.reason.trim()
            : (!res.ok ? "HTTP " + res.status : desc.name + " layer unavailable");
          return { id: desc.id, name: desc.name, status: "unavailable", reason, entries: [] };
        }
        return data;
      },
      resolvePartLink: resolveReqcoonPartCockpitLink,
      onSelect: (selection) => {
        if (systemMapDialogController && systemMapDialogController.isOpen()) {
          syncReqcoonMapHash(true, selection);
        }
      },
      onSameOriginLinkClick: (href) => {
        if (href.startsWith("#project=") && systemMapDialogController && systemMapDialogController.isOpen()) {
          suppressReqcoonMapHashSync = true;
          try { systemMapDialogController.close({ restoreFocus: false }); } finally { suppressReqcoonMapHashSync = false; }
        }
      },
    });
    systemMapDialogController = mapMod.createMapDialogController({
      modalEl,
      dialogEl,
      scrimEl,
      closeEl,
      refreshEl,
      host: systemMapHostController,
      onOpenChange: (open, selection) => {
        systemMapOpen = open;
        if (triggerEl) triggerEl.setAttribute("aria-expanded", open ? "true" : "false");
        syncReqcoonMapHash(open, selection);
      },
    });
    return systemMapDialogController;
  }).catch((err) => {
    systemMapInitPromise = null;
    if (metaEl) metaEl.textContent = "Unavailable";
    const box = document.createElement("div");
    box.className = "lc-explain-box bad";
    box.setAttribute("role", "alert");
    const title = document.createElement("strong");
    title.className = "lc-explain-label";
    title.textContent = "System map unavailable";
    const body = document.createElement("p");
    body.textContent = "Could not load the interface map (" + (err && err.message ? err.message : String(err)) + ").";
    box.appendChild(title);
    box.appendChild(body);
    mountEl.replaceChildren(box);
    return null;
  });
  return systemMapInitPromise;
}

function setSystemMapOpen(open, focus) {
  const next = Boolean(open) && Boolean(LIVE);
  if (!next) {
    systemMapOpen = false;
    if (systemMapDialogController && systemMapDialogController.isOpen()) {
      systemMapDialogController.close();
    } else {
      const modal = document.getElementById("systemMapModal");
      const btn = document.getElementById("systemMapToggleBtn");
      if (modal) modal.hidden = true;
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
    return;
  }
  if (typeof setDrawerOpen === "function" && drawerOpen) setDrawerOpen(false);
  void ensureReqcoonMapDialog().then((dialog) => {
    if (!dialog) {
      const modal = document.getElementById("systemMapModal");
      const btn = document.getElementById("systemMapToggleBtn");
      if (modal) modal.hidden = false;
      if (btn) btn.setAttribute("aria-expanded", "true");
      systemMapOpen = true;
      return;
    }
    return dialog.open(focus);
  });
}

function openSystemMapForPart(partId) {
  const normalized = normalizeReqcoonPartId(partId);
  setSystemMapOpen(true, normalized ? { component: normalized } : undefined);
}

function openSystemMapForWorkflow(sysId, wfId, mapView, hasConnections) {
  if (hasConnections && sysId && wfId) {
    setSystemMapOpen(true, {
      activateLayers: [REQCOON_WORKFLOW_LAYER_ID],
      lensId: sysId + ":" + wfId,
    });
    return;
  }
  if (mapView) {
    setSystemMapOpen(true, { level: "tools", view: mapView, component: null, machine: null });
    return;
  }
  openSystemMapForPart(sysId);
}

if (LIVE) {
  document.getElementById("systemMapToggleBtn")?.addEventListener("click", () => {
    setSystemMapOpen(!systemMapOpen);
  });
}
`
