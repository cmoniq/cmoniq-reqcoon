/**
 * The view of the page: what is drawn, and the listeners that draw it again.
 *
 * The last part of the script wires the page together: the view mode, the
 * first rendering and the events that ask for another one.
 */
export const SCRIPT_VIEW = `function renderAll(resetCam = false) {
  renderFilterBar();
  renderRequirementReviewFilterBar();
  renderAlignmentReviewFilterBar();
  renderFilterBadge();
  renderExtensionBar();
  // Measure the top bar once its extension switches settle, before painting the graph SVG.
  syncTopBarHeight();
  renderRizzRulesBar();
  renderDag();
  renderCanvasProjectLockup();
  const worldHeader = document.getElementById("canvasWorldHeader");
  if (worldHeader) worldHeader.hidden = false;
  renderChainGraph(resetCam);
  renderTierFilterBar();
  // The open windows follow the report: their bodies are rendered again, their
  // places stay where they are.
  refreshDetailWindows();
  renderProjectStrip();
}

/**
 * The height of the top bar, as a token: the drawer hangs from the top edge
 * and starts below the bar, so the bar stays usable while the drawer is open.
 */
function syncTopBarHeight() {
  const bar = document.querySelector(".top-bar");
  if (!bar) return;
  document.documentElement.style.setProperty("--top-bar-h", bar.offsetHeight + "px");
}

/* The bar grows and shrinks with its content (the focus bar adds a line). The
   drawer hangs below it, so its height has to follow the bar itself and not a
   measurement of the past — and the light on the projects follows with it. */
(function watchTopBar() {
  const bar = document.querySelector(".top-bar");
  if (!bar || typeof ResizeObserver === "undefined") return;
  new ResizeObserver(() => {
    syncTopBarHeight();
  }).observe(bar);
})();

(function wirePanZoom() {
  const vp = document.getElementById("graphViewport");
  let dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0;
  vp.addEventListener("mousedown", (e) => {
    if (e.target.closest(".canvas-lockup-host, .canvas-filters-toggle-row button, .canvas-filters .chip, .tier-col-head, .cam-hud, .cam-dir-guide, .lc-overlay-chip, .reqflect-chip, .reqflect-popover, .reqflect-popover-layout")) return;
    if (e.target.closest(".node-open, .full-graph-btn")) return;
    if (cam.scale <= 1.05 && e.target.closest(".node-card")) return;
    stopCameraAnim();
    dragging = true; moved = false;
    sx = e.clientX; sy = e.clientY; ox = cam.x; oy = cam.y;
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    if (Math.abs(e.clientX - sx) > 5 || Math.abs(e.clientY - sy) > 5) {
      moved = true;
      camSuppressClick = true;
      vp.classList.add("dragging");
    }
    if (!moved) return;
    cam.x = ox + (e.clientX - sx);
    cam.y = oy + (e.clientY - sy);
    applyCamera();
  });
  window.addEventListener("mouseup", () => {
    dragging = false;
    vp.classList.remove("dragging");
    if (camSuppressClick) setTimeout(() => { camSuppressClick = false; }, 0);
  });
  vp.addEventListener("click", (e) => {
    if (moved) return;
    if (e.target.closest(".canvas-lockup-host, .canvas-filters-toggle-row button, .canvas-filters .chip, .tier-col-head, .cam-hud, .cam-dir-guide, .lc-overlay-chip, .reqflect-chip, .reqflect-popover, .reqflect-popover-layout")) return;
    if (!e.target.closest(".node-card, .node-open, .full-graph-btn") && selectedNode) {
      const prevAnchor = lastGraphModel && lastGraphModel.nodes.get(selectedNode.graphKey);
      clickAnchorPos = prevAnchor ? { key: selectedNode.graphKey, x: prevAnchor.x, y: prevAnchor.y } : null;
      selectedNode = null;
      renderAll(false);
    }
  });
  vp.addEventListener("wheel", (e) => {
    e.preventDefault();
    // Ctrl/Cmd + wheel zooms smoothly around the cursor position, clamped inside bounds.
    if (e.ctrlKey || e.metaKey) {
      stopCameraAnim();
      const r = vp.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const factor = Math.exp(-e.deltaY * 0.0022);
      const nextScale = Math.min(CAM_MAX_SCALE, Math.max(CAM_MIN_SCALE, Number((cam.scale * factor).toFixed(4))));
      if (nextScale !== cam.scale) {
        cam.x = mx - ((mx - cam.x) / cam.scale) * nextScale;
        cam.y = my - ((my - cam.y) / cam.scale) * nextScale;
        cam.scale = nextScale;
        applyCamera();
      }
      return;
    }
    // Guided mode in Left-to-Right layout at 1x zoom; when zoomed in (>1.05x) or Shift-scrolling,
    // allow free 2-axis wheel panning so every corner of the zoomed canvas is reachable.
    if (camMode === "guided" && !e.shiftKey && cam.scale <= 1.05) {
      const now = Date.now();
      if (now < camWheelLockUntil) return;
      const absX = Math.abs(e.deltaX), absY = Math.abs(e.deltaY);
      if (absX > absY && absX >= 28) {
        camWheelLockUntil = now + 380;
        camWheelAcc = 0;
        stepCameraDepth(e.deltaX > 0 ? 1 : -1);
        return;
      }
      camWheelAcc += e.deltaY;
      if (Math.abs(camWheelAcc) >= 42) {
        const dir = camWheelAcc > 0 ? 1 : -1;
        camWheelAcc = 0;
        camWheelLockUntil = now + 380;
        stepCameraSibling(dir);
      }
      return;
    }
    stopCameraAnim();
    // The canvas is a document: the wheel scrolls it, the drag pulls it.
    cam.x -= e.deltaX;
    cam.y -= e.deltaY;
    applyCamera();
  }, { passive: false });
})();

/* Camera HUD controls & keyboard hierarchy navigation (Arrow keys + 'n' for Next issue). */
document.getElementById("camUpBtn")?.addEventListener("click", () => stepCameraDepth(-1));
document.getElementById("camDownBtn")?.addEventListener("click", () => stepCameraDepth(1));
document.getElementById("camNextIssueBtn")?.addEventListener("click", () => jumpToNextIssue());
document.getElementById("camModeBtn")?.addEventListener("click", () => {
  camMode = camMode === "guided" ? "free" : "guided";
  camWheelAcc = 0;
  renderCamHud();
});

window.addEventListener("keydown", (e) => {
  const mapActive = typeof systemMapOpen !== "undefined" && systemMapOpen;
  if (!drawerOpen && !mapActive) {
    const infoLayer = document.getElementById("infoLayer");
    const pop = document.getElementById("filtersPopover");
    const tag = document.activeElement ? document.activeElement.tagName : "";
    const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (!inField && (!infoLayer || infoLayer.hidden) && (!pop || pop.hidden)) {
      if (e.key === "ArrowRight") { e.preventDefault(); stepCameraDepth(1); return; }
      if (e.key === "ArrowLeft") { e.preventDefault(); stepCameraDepth(-1); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); stepCameraSibling(1); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); stepCameraSibling(-1); return; }
      if (e.key === "n" || e.key === "]") { e.preventDefault(); jumpToNextIssue(); return; }
      if (e.key === "Home" || e.key === "0") { e.preventDefault(); focusGraphStart(); return; }
    }
  }
  if (e.key !== "Escape") return;
  // The info dialog has the first claim on Escape: it is the only modal of the Cockpit.
  const infoLayer = document.getElementById("infoLayer");
  if (infoLayer && !infoLayer.hidden) {
    setInfoOpen(false);
    return;
  }
  // The popover has the first claim on Escape: it is the thing under the cursor.
  const pop = document.getElementById("filtersPopover");
  if (pop && !pop.hidden) {
    setFiltersOpen(false, true);
    return;
  }
  // Then the layers that hang over the canvas, the topmost one first.
  if (drawerOpen) {
    setDrawerOpen(false);
    return;
  }
  // The topmost window closes before anything else: it is the thing under the cursor.
  if (closeTopDetailWindow()) {
    return;
  }
  if (mapActive) {
    const openMapInspector = document.querySelector("#systemMapMount .lc-map-panel.is-open");
    if (!openMapInspector && typeof setSystemMapOpen === "function") {
      setSystemMapOpen(false);
    }
    return;
  }
  const prevEscKey = selectedNode ? selectedNode.graphKey : null;
  if (selectedNode) {
    selectedNode = null;
    const prevAnchor = prevEscKey && lastGraphModel ? lastGraphModel.nodes.get(prevEscKey) : null;
    clickAnchorPos = prevAnchor ? { key: prevEscKey, x: prevAnchor.x, y: prevAnchor.y } : null;
    renderAll(false);
  }
});

/* The way back to the whole graph: the focus ends, the other nodes come back. */
document.getElementById("fullGraphBtn").addEventListener("click", () => {
  selectedNode = null;
  renderAll(true);
});

/* Collapsible inline filter controls: toggling never jumps the camera or the lockup. */
document.getElementById("filtersToggleBtn")?.addEventListener("click", () => {
  filtersExpanded = !filtersExpanded;
  renderAll(false);
});
document.getElementById("aiDraftFilterBtn")?.addEventListener("click", (ev) => {
  if (ev.currentTarget.disabled) return;
  aiDraftOnly = !aiDraftOnly;
  selectedNode = null;
  renderAll(false);
});
document.getElementById("filtersClearBtn")?.addEventListener("click", () => {
  stateFilter = "all";
  requirementReviewFilter = "all";
  alignmentReviewFilter = "all";
  aiDraftOnly = false;
  selectedNode = null;
  renderAll(false);
});
/* The pull-tab opens the drawer that hangs from the top edge. */
document.getElementById("projectsDrawerBtn").addEventListener("click", () => {
  setDrawerOpen(!drawerOpen);
});
document.getElementById("drawerCloseBtn")?.addEventListener("click", () => setDrawerOpen(false));
document.getElementById("drawerBackdrop")?.addEventListener("click", () => setDrawerOpen(false));
document.getElementById("projectDetailsBtn")?.addEventListener("click", () => openProjectWindow(inspectedSystemId || selectedSystemId));

let stateReloadSeq = 0;

function showStageLoading(label) {
  const vp = document.getElementById("graphViewport");
  const loading = document.getElementById("stageLoading");
  const lbl = document.getElementById("stageLoadingLabel");
  if (lbl) lbl.textContent = label || "Loading workspace…";
  if (vp) vp.hidden = true;
  if (loading) {
    loading.hidden = false;
    loading.setAttribute("aria-busy", "true");
  }
}

function hideStageLoading() {
  const vp = document.getElementById("graphViewport");
  const loading = document.getElementById("stageLoading");
  if (loading) {
    loading.hidden = true;
    loading.removeAttribute("aria-busy");
  }
  if (vp) vp.hidden = typeof systemMapOpen !== "undefined" && systemMapOpen;
}

if (LIVE) {
  document.getElementById("refreshBtn")?.addEventListener("click", async (ev) => {
    const seq = ++stateReloadSeq;
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.dataset.pending = "true";
    showStageLoading("Re-scanning workspace files…");
    try {
      const res = await fetch("/api/state");
      if (seq !== stateReloadSeq) return;
      if (!res.ok) throw new Error("The report could not be read (" + res.status + ").");
      const state = await res.json();
      if (seq !== stateReloadSeq) return;
      report = state.report;
      proposals = state.proposals || {};
      hideStageLoading();
      toast("Re-scanned workspace files.");
      renderAll(false);
    } catch (err) {
      if (seq !== stateReloadSeq) return;
      hideStageLoading();
      toast("The re-scan failed: " + (err && err.message ? err.message : String(err)), true);
    } finally {
      if (seq === stateReloadSeq) {
        btn.disabled = false;
        delete btn.dataset.pending;
      }
    }
  });
}

// The theme and the extension switches are read before the first paint, so the
// cockpit never shows the wrong theme or a switched-off panel for a moment.
initTheme();
if (typeof syncEmbedPaneChrome === "function") syncEmbedPaneChrome();
readExtVisibility();

if (!applyCockpitDeepLink()) {
  renderAll(true);
}
window.addEventListener("hashchange", applyCockpitDeepLink);
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    if (lastGraphModel) {
      renderChainGraph(false);
      if (selectedNode && camFocusKey) frameCameraOn(camFocusKey, false);
      else if (!selectedNode) focusGraphStart();
    }
  });
}
window.addEventListener("resize", () => {
  syncTopBarHeight();
  focusGraphStart();
});
`
