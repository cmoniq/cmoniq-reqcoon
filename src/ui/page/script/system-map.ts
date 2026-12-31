/**
 * Client script mounting `@cmoniq/cmoniq-map` inside Reqcoon's `#systemMapPanel`
 * and streaming Reqcoon's `Requirements` (active by default) and `Workflows` layers
 * asynchronously from `/api/map/layers/requirements` and `/api/map/layers/workflows`.
 *
 * Renders map structure immediately from `/api/map` without waiting for layer fetches,
 * transitions honestly to "not available" with cleared entries on failure or timeout,
 * keeps same-origin part/workflow links inside the SPA (`#project=...`), and never logs
 * private map names to the browser console.
 */
import {
  REQUIREMENTS_LAYER_ENDPOINT,
  REQUIREMENTS_LAYER_ID,
  REQUIREMENTS_LAYER_NAME,
} from "../../../core/requirements-map-layer.js"
import { WORKFLOW_MAP_LAYER_ID, WORKFLOW_MAP_LAYER_NAME } from "../../../core/workflow-map.js"
import { WORKFLOW_MAP_LAYER_ENDPOINT } from "../../map-routes.js"

export const SCRIPT_SYSTEM_MAP = `
let systemMapOpen = false;
let systemMapModulePromise = null;
let systemMapController = null;
let systemMapLoadSeq = 0;
let systemMapStructureDigest = "";
let systemMapAvailableMarks = new Set();
let systemMapLayers = [
  {
    id: ${JSON.stringify(REQUIREMENTS_LAYER_ID)},
    name: ${JSON.stringify(REQUIREMENTS_LAYER_NAME)},
    endpoint: ${JSON.stringify(REQUIREMENTS_LAYER_ENDPOINT)},
    timeoutMs: 10000,
  },
  {
    id: ${JSON.stringify(WORKFLOW_MAP_LAYER_ID)},
    name: ${JSON.stringify(WORKFLOW_MAP_LAYER_NAME)},
    endpoint: ${JSON.stringify(WORKFLOW_MAP_LAYER_ENDPOINT)},
    timeoutMs: 10000,
  },
];
const systemMapLayerSeq = new Map();
const systemMapLayerAborts = new Map();
const DEFAULT_REQCOON_MAP_LAYER_ID = ${JSON.stringify(REQUIREMENTS_LAYER_ID)};

function loadCmoniqMapModule() {
  if (!systemMapModulePromise) {
    systemMapModulePromise = import("/assets/cmoniq-map/index.js");
  }
  return systemMapModulePromise;
}

function resolveReqcoonMapMark(item) {
  if (!item || typeof item.mark !== "string" || !systemMapAvailableMarks.has(item.mark)) return null;
  return "/assets/brands/mark-" + encodeURIComponent(item.mark) + ".svg";
}

function normalizeSameOriginMapLink(href) {
  if (typeof href !== "string" || !href) return href;
  try {
    if (typeof window !== "undefined" && window && window.location && window.location.origin) {
      const prefix = window.location.origin + "/#";
      if (href.startsWith(prefix)) return "#" + href.slice(prefix.length);
    }
  } catch {
    // Keep original link if origin cannot be inspected.
  }
  return href;
}

function normalizeLayerSnapshotLinks(entries) {
  if (!Array.isArray(entries)) return [];
  return entries.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const next = Object.assign({}, entry);
    if (typeof next.link === "string") next.link = normalizeSameOriginMapLink(next.link);
    if (Array.isArray(next.details)) {
      next.details = next.details.map((detail) => {
        if (!detail || typeof detail !== "object") return detail;
        return typeof detail.link === "string"
          ? Object.assign({}, detail, { link: normalizeSameOriginMapLink(detail.link) })
          : detail;
      });
    }
    return next;
  });
}

function updateSystemMapMeta(payload) {
  const metaEl = document.getElementById("systemMapMeta");
  if (!metaEl || !payload || !payload.map || !payload.map.tools) return;
  const partCount = Array.isArray(payload.map.tools.components) ? payload.map.tools.components.length : 0;
  const edgeCount = Array.isArray(payload.map.tools.interfaces) ? payload.map.tools.interfaces.length : 0;
  const summary =
    partCount +
    (partCount === 1 ? " part" : " parts") +
    " · " +
    edgeCount +
    (edgeCount === 1 ? " connection" : " connections");
  metaEl.textContent = payload.privateMapError ? summary + " · private map unreadable" : summary;
}

function computeSystemMapDigest(payload) {
  if (!payload || !payload.map) return "";
  return JSON.stringify({
    map: payload.map,
    warnings: payload.warnings || [],
    availableMarks: payload.availableMarks || [],
  });
}

function renderSystemMapFallback(message) {
  const mountEl = document.getElementById("systemMapMount");
  if (!mountEl) return;
  const box = document.createElement("div");
  box.className = "lc-explain-box bad";
  box.setAttribute("role", "alert");
  const title = document.createElement("strong");
  title.className = "lc-explain-label";
  title.textContent = "System map unavailable";
  const body = document.createElement("p");
  body.textContent = message;
  box.appendChild(title);
  box.appendChild(body);
  mountEl.replaceChildren(box);
}

async function loadReqcoonMapLayer(desc, forceRefresh) {
  if (!systemMapController || !desc || !desc.id || !desc.endpoint) return;
  const nextSeq = (systemMapLayerSeq.get(desc.id) || 0) + 1;
  systemMapLayerSeq.set(desc.id, nextSeq);

  const prevAbort = systemMapLayerAborts.get(desc.id);
  if (prevAbort) {
    try { prevAbort.abort(); } catch { /* ignore */ }
    systemMapLayerAborts.delete(desc.id);
  }

  const timeoutMs = typeof desc.timeoutMs === "number" ? desc.timeoutMs : 10000;
  if (forceRefresh) {
    systemMapController.setLayer({
      id: desc.id,
      name: desc.name,
      status: "loading",
      startedAtMs: Date.now(),
      timeoutMs,
      entries: [],
    });
  }

  const abortCtrl = typeof AbortController === "function" ? new AbortController() : null;
  if (abortCtrl) systemMapLayerAborts.set(desc.id, abortCtrl);
  const timeoutId = abortCtrl ? setTimeout(() => abortCtrl.abort(), timeoutMs) : null;

  try {
    const url = forceRefresh ? desc.endpoint + "?refresh=1" : desc.endpoint;
    const res = await fetch(url, {
      cache: "no-store",
      ...(abortCtrl ? { signal: abortCtrl.signal } : {}),
    });
    if (systemMapLayerSeq.get(desc.id) !== nextSeq) return;
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (systemMapLayerSeq.get(desc.id) !== nextSeq) return;

    if (!res.ok || !data || data.status !== "ready") {
      const reason =
        data && typeof data.reason === "string" && data.reason.trim().length > 0
          ? data.reason.trim()
          : !res.ok
            ? "HTTP " + res.status
            : desc.name + " layer unavailable";
      systemMapController.setLayer({
        id: desc.id,
        name: desc.name,
        status: "unavailable",
        reason,
        timeoutMs,
        entries: [],
      });
      return;
    }

    const nextSnapshot = {
      id: typeof data.id === "string" && data.id.length > 0 ? data.id : desc.id,
      name: typeof data.name === "string" && data.name.length > 0 ? data.name : desc.name,
      status: "ready",
      checkedAt: data.checkedAt,
      timeoutMs: typeof data.timeoutMs === "number" ? data.timeoutMs : timeoutMs,
      entries: normalizeLayerSnapshotLinks(data.entries),
    };
    if (Array.isArray(data.connections)) {
      nextSnapshot.connections = data.connections;
    }
    systemMapController.setLayer(nextSnapshot);
  } catch (err) {
    if (systemMapLayerSeq.get(desc.id) !== nextSeq) return;
    const timedOut = Boolean(err && err.name === "AbortError");
    systemMapController.setLayer({
      id: desc.id,
      name: desc.name,
      status: "unavailable",
      reason: timedOut ? "Timed out after " + timeoutMs + " ms" : "Could not reach " + desc.name + " layer",
      timeoutMs,
      entries: [],
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (systemMapLayerAborts.get(desc.id) === abortCtrl) systemMapLayerAborts.delete(desc.id);
  }
}

async function loadAllReqcoonMapLayers(forceRefresh) {
  await Promise.all(systemMapLayers.map((desc) => loadReqcoonMapLayer(desc, forceRefresh)));
}

async function refreshReqcoonSystemMap(forceRefresh) {
  if (!LIVE) return;
  const mountEl = document.getElementById("systemMapMount");
  if (!mountEl) return;
  if (systemMapController && !forceRefresh) {
    await loadAllReqcoonMapLayers(false);
    return;
  }
  const seq = ++systemMapLoadSeq;
  try {
    const [mapMod, res] = await Promise.all([
      loadCmoniqMapModule(),
      fetch("/api/map", { cache: "no-store" }),
    ]);
    if (seq !== systemMapLoadSeq) return;
    if (!res.ok) throw new Error("HTTP " + res.status);
    const payload = await res.json();
    if (seq !== systemMapLoadSeq) return;

    const fallbackTimeout =
      typeof mapMod.DEFAULT_LAYER_TIMEOUT_MS === "number" ? mapMod.DEFAULT_LAYER_TIMEOUT_MS : 10000;
    if (Array.isArray(payload.layers) && payload.layers.length > 0) {
      systemMapLayers = payload.layers
        .filter((item) => item && typeof item.id === "string" && typeof item.endpoint === "string")
        .map((item) => ({
          id: item.id,
          name: typeof item.name === "string" && item.name.length > 0 ? item.name : item.id,
          endpoint: item.endpoint,
          timeoutMs: typeof item.timeoutMs === "number" ? item.timeoutMs : fallbackTimeout,
        }));
    }
    systemMapAvailableMarks = new Set(
      Array.isArray(payload.availableMarks) ? payload.availableMarks : [],
    );
    updateSystemMapMeta(payload);

    const nextDigest = computeSystemMapDigest(payload);
    if (!systemMapController) {
      systemMapStructureDigest = nextDigest;
      const now = Date.now();
      const initialLayers = systemMapLayers.map((desc) => ({
        id: desc.id,
        name: desc.name,
        status: "loading",
        startedAtMs: now,
        timeoutMs: desc.timeoutMs,
        entries: [],
      }));
      const defaultActive = systemMapLayers.some((d) => d.id === DEFAULT_REQCOON_MAP_LAYER_ID)
        ? [DEFAULT_REQCOON_MAP_LAYER_ID]
        : systemMapLayers[0]
          ? [systemMapLayers[0].id]
          : [];
      systemMapController = mapMod.mountMap(mountEl, payload.map, {
        initialLevel: "tools",
        warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
        resolveMark: resolveReqcoonMapMark,
        initialLayers,
        activeLayers: defaultActive,
      });
    } else if (nextDigest !== systemMapStructureDigest) {
      systemMapStructureDigest = nextDigest;
      systemMapController.updateMap(
        payload.map,
        Array.isArray(payload.warnings) ? payload.warnings : [],
      );
    }

    await loadAllReqcoonMapLayers(Boolean(forceRefresh));
  } catch (err) {
    if (seq !== systemMapLoadSeq) return;
    if (systemMapController) {
      await loadAllReqcoonMapLayers(Boolean(forceRefresh));
      return;
    }
    const metaEl = document.getElementById("systemMapMeta");
    if (metaEl) metaEl.textContent = "Unavailable";
    renderSystemMapFallback(
      "Could not load the interface map (" + (err && err.message ? err.message : String(err)) + ").",
    );
  }
}

function setSystemMapOpen(open) {
  const next = Boolean(open) && Boolean(LIVE);
  const panel = document.getElementById("systemMapPanel");
  const vp = document.getElementById("graphViewport");
  const btn = document.getElementById("systemMapToggleBtn");
  if (!panel) return;
  systemMapOpen = next;
  panel.hidden = !next;
  if (vp) vp.hidden = next;
  if (btn) btn.setAttribute("aria-pressed", next ? "true" : "false");
  if (next) {
    if (typeof setDrawerOpen === "function" && drawerOpen) setDrawerOpen(false);
    void refreshReqcoonSystemMap(false);
  } else {
    if (typeof syncTopBarHeight === "function") syncTopBarHeight();
  }
}

if (LIVE) {
  document.getElementById("systemMapToggleBtn")?.addEventListener("click", () => {
    setSystemMapOpen(!systemMapOpen);
  });
  document.getElementById("systemMapBackBtn")?.addEventListener("click", () => {
    setSystemMapOpen(false);
  });
  document.getElementById("systemMapRefreshBtn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.dataset.pending = "true";
    try {
      await refreshReqcoonSystemMap(true);
    } finally {
      btn.disabled = false;
      delete btn.dataset.pending;
    }
  });
}
`
