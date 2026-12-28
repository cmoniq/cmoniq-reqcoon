/**
 * Guided Depth-Step Camera: clamping, smooth panning, sticky ancestor alignment,
 * focus framing, breadcrumb paths, and keyboard/wheel stepping.
 */
export const SCRIPT_CAMERA = `function nodeBoundsOf(model) {
  if (!model || !model.nodes || !model.nodes.size) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let minCenterY = Infinity, maxCenterY = -Infinity;
  for (const n of model.nodes.values()) {
    const ny = typeof n.targetY === "number" ? n.targetY : n.y;
    const cy = ny + n.h / 2;
    if (n.x < minX) minX = n.x; if (ny < minY) minY = ny;
    if (n.x + n.w > maxX) maxX = n.x + n.w; if (ny + n.h > maxY) maxY = ny + n.h;
    if (cy < minCenterY) minCenterY = cy; if (cy > maxCenterY) maxCenterY = cy;
  }
  if (typeof model.headerX === "number" && model.headerX < minX) minX = model.headerX;
  const filterRight = (typeof model.headerX === "number" ? model.headerX : 36) + 1140;
  if (typeof model.headerMaxX === "number" && model.headerMaxX > maxX) maxX = model.headerMaxX;
  if (filterRight > maxX) maxX = filterRight;
  if (typeof model.topAnchorY === "number" && model.topAnchorY < minCenterY) minCenterY = model.topAnchorY;
  const worldMinY = typeof model.headerY === "number" ? Math.min(minY, model.headerY) : minY;
  return { minX, minY, worldMinY, maxX, maxY, minCenterY, maxCenterY };
}

function canvasTopClearance(r) {
  const vp = typeof document !== "undefined" ? document.getElementById("graphViewport") : null;
  const hasChip = Boolean(vp && vp.querySelector(":scope > .lc-overlay-chip, :scope > .reqflect-chip"));
  if (r.width <= 880) return 56;
  return hasChip ? 52 : 44;
}

function viewportCenterY(r) {
  const topClear = canvasTopClearance(r);
  const botClear = r.width <= 880 ? 128 : 92;
  return topClear + Math.max(120, r.height - topClear - botClear) / 2;
}

/** Clamps (tx, ty) to the full world bounds (from top lockup/filters to bottom/rightmost cards)
    at every zoom scale so zooming in never traps or cuts off any region of the canvas. */
function clampCameraPoint(tx, ty, scale = cam.scale) {
  const vp = document.getElementById("graphViewport");
  const b = nodeBoundsOf(lastGraphModel);
  if (!vp || !b) return { x: Math.round(tx), y: Math.round(ty) };
  const r = vp.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return { x: Math.round(tx), y: Math.round(ty) };
  const padX = Math.min(120, Math.round(r.width * 0.14));
  const leftEdge = padX - b.minX * scale;
  const rightEdge = (r.width - padX) - b.maxX * scale;
  const minX = Math.min(leftEdge, rightEdge);
  const maxX = Math.max(leftEdge, rightEdge);
  const centerY = viewportCenterY(r);
  const topClear = canvasTopClearance(r);
  const topBound = Math.max(centerY - b.minCenterY * scale, topClear - b.worldMinY * scale);
  const botBound = Math.min(centerY - b.maxCenterY * scale, (r.height - (r.width <= 880 ? 132 : 96)) - b.maxY * scale);
  const minY = Math.min(topBound, botBound);
  const maxY = Math.max(topBound, botBound);
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, tx))),
    y: Math.round(Math.max(minY, Math.min(maxY, ty))),
  };
}

function applyCamera() {
  const clamped = clampCameraPoint(cam.x, cam.y, cam.scale);
  cam.x = clamped.x;
  cam.y = clamped.y;
  const g = document.getElementById("chainLayer");
  if (g) g.setAttribute("transform", \`translate(\${cam.x},\${cam.y}) scale(\${cam.scale})\`);
  const hdr = document.getElementById("canvasWorldHeader");
  if (hdr) hdr.style.transform = \`translate(\${cam.x}px,\${cam.y}px) scale(\${cam.scale})\`;
  if (typeof renderCamOverlay === "function") renderCamOverlay();
}

function stopCameraAnim() {
  if (camAnimRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(camAnimRaf);
  camAnimRaf = 0;
}

/** Smoothly glides the camera to (targetX, targetY) using silky quartic ease-out motion. */
function animateCameraTo(targetX, targetY, durationMs = 580) {
  stopCameraAnim();
  const clamped = clampCameraPoint(targetX, targetY, cam.scale);
  targetX = clamped.x;
  targetY = clamped.y;
  const reduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sx = cam.x, sy = cam.y, dx = targetX - sx, dy = targetY - sy;
  if (reduced || durationMs <= 0 || typeof requestAnimationFrame !== "function" || typeof performance === "undefined" || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) {
    cam.x = Math.round(targetX); cam.y = Math.round(targetY); applyCamera(); return;
  }
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / durationMs);
    const ease = 1 - Math.pow(1 - p, 4);
    cam.x = Math.round(sx + dx * ease);
    cam.y = Math.round(sy + dy * ease);
    applyCamera();
    if (p < 1) camAnimRaf = requestAnimationFrame(step);
    else camAnimRaf = 0;
  };
  camAnimRaf = requestAnimationFrame(step);
}

/** Returns prev (scroll-up) and next (scroll-down) targets: siblings within a column;
    at top/bottom keep stepping in camEdgeDir (+1 right / -1 left) until hitting an outer edge. */
function scrollNeighborsFor(model, key) {
  if (!model || !model.tierOrder || !key || !model.nodes.has(key)) return { prev: null, next: null };
  const curNode = model.nodes.get(key);
  const tiers = ["VIS", "PRQ", "EPI", "UC", "SRQ"];
  const peers = model.tierOrder.get(curNode.tier) || [];
  const idx = peers.indexOf(key);
  if (idx < 0) return { prev: null, next: null };
  const curParent = model.parentOf ? model.parentOf.get(key) : null;
  const tIdx = tiers.indexOf(curNode.tier);
  const findRight = (pickLast) => {
    const kids = (model.childrenOf.get(key) || []).filter(k => model.nodes.has(k));
    if (kids.length) return pickLast ? kids[kids.length - 1] : kids[0];
    for (let i = tIdx + 1; i < tiers.length; i++) {
      const nextPeers = model.tierOrder.get(tiers[i]) || [];
      if (nextPeers.length) return pickLast ? nextPeers[nextPeers.length - 1] : nextPeers[0];
    }
    return null;
  };
  const findLeft = (pickLast) => {
    if (curParent && model.nodes.has(curParent)) return curParent;
    for (let i = tIdx - 1; i >= 0; i--) {
      const prevPeers = model.tierOrder.get(tiers[i]) || [];
      if (prevPeers.length) return pickLast ? prevPeers[prevPeers.length - 1] : prevPeers[0];
    }
    return null;
  };
  const boundaryTarget = (pickLast) => {
    const primaryDir = camEdgeDir < 0 ? -1 : 1;
    const primary = primaryDir > 0 ? findRight(pickLast) : findLeft(pickLast);
    if (primary) return { key: primary, nextEdgeDir: primaryDir };
    const flippedDir = -primaryDir;
    const flipped = flippedDir > 0 ? findRight(pickLast) : findLeft(pickLast);
    return flipped ? { key: flipped, nextEdgeDir: flippedDir } : null;
  };
  const describe = (entry) => {
    const targetKey = typeof entry === "string" ? entry : (entry && entry.key);
    if (!targetKey || !model.nodes.has(targetKey)) return null;
    const tn = model.nodes.get(targetKey);
    const tParent = model.parentOf ? model.parentOf.get(targetKey) : null;
    const crossTier = tn.tier !== curNode.tier;
    const nextEdgeDir = typeof entry === "object" && entry ? entry.nextEdgeDir : null;
    return { key: targetKey, node: tn, crossTier, crossParent: !crossTier && curParent && tParent && curParent !== tParent, nextEdgeDir };
  };
  return {
    prev: describe(idx > 0 ? peers[idx - 1] : boundaryTarget(false)),
    next: describe(idx + 1 < peers.length ? peers[idx + 1] : boundaryTarget(true)),
  };
}

/** Syncs the single active card, its lineage dimming (when focused), and cluster highlight in place. */
function syncCameraHighlight(skipSticky = false) {
  const svg = document.getElementById("chainSvg");
  const model = lastGraphModel;
  if (!svg || !model) return;
  if (!skipSticky) syncStickyAncestors(false);
  const focusActive = Boolean(selectedNode && camFocusKey && model.nodes.has(camFocusKey));
  const activeSet = focusActive ? new Set([camFocusKey]) : null;
  if (activeSet) {
    for (const dir of ["up", "down"]) {
      const q = [camFocusKey];
      while (q.length) {
        const cur = q.shift();
        for (const e of model.edges) {
          const next = dir === "down" ? (e.from === cur ? e.to : null) : (e.to === cur ? e.from : null);
          if (next && !activeSet.has(next)) { activeSet.add(next); q.push(next); }
        }
      }
    }
  }
  const activeParent = focusActive ? (model.parentOf.get(camFocusKey) || null) : null;
  const tierOf = (k) => !focusActive || activeSet.has(k) ? 0 : (activeParent && model.parentOf.get(k) === activeParent ? 1 : 2);
  svg.querySelectorAll(".node-card").forEach(el => {
    const k = el.dataset.key;
    const isActive = k === camFocusKey;
    const dt = tierOf(k);
    el.classList.toggle("cam-active", isActive);
    el.classList.toggle("is-active", isActive);
    el.classList.toggle("selected", focusActive && isActive);
    el.classList.toggle("is-selected", focusActive && isActive);
    el.classList.toggle("dim-near", dt === 1);
    el.classList.toggle("is-dim-near", dt === 1);
    el.classList.toggle("dim-far", dt >= 2);
    el.classList.toggle("is-dim-far", dt >= 2);
  });
  if (typeof syncEdgeLayerOrder === "function") syncEdgeLayerOrder(svg, focusActive, tierOf);
  const groupKey = camFocusKey && (model.groupByKey.has(camFocusKey) ? camFocusKey : (model.parentOf.get(camFocusKey) && model.groupByKey.has(model.parentOf.get(camFocusKey)) ? model.parentOf.get(camFocusKey) : null));
  svg.querySelectorAll("[data-group-key]").forEach(el => {
    const gk = el.getAttribute("data-group-key");
    el.classList.toggle("cam-active", gk === groupKey);
    el.classList.toggle("is-active", gk === groupKey);
    el.classList.toggle("dim-far", focusActive && tierOf(gk) >= 2);
    el.classList.toggle("is-dim-far", focusActive && tierOf(gk) >= 2);
  });
}

/** Vertically centers the active node inside #graphViewport and keeps its parent visible to the left. */
function frameCameraOn(key, animate = true) {
  const model = lastGraphModel;
  const vp = document.getElementById("graphViewport");
  if (!model || !vp || !key || !model.nodes.has(key)) return;
  const node = model.nodes.get(key);
  camFocusKey = key;
  if (selectedNode) selectedNode = { kind: node.kind, id: node.id, graphKey: key };
  const glideMs = animate ? 580 : 0;
  syncStickyAncestors(animate, glideMs);
  const r = vp.getBoundingClientRect();
  if (r.width >= 10 && r.height >= 10) {
    const sc = cam.scale || 1;
    const hasParent = model.parentOf && model.parentOf.has(key);
    let desiredLeft = hasParent ? Math.min(490, Math.round(r.width * 0.39))
      : (!model.edges.length ? Math.max(48, Math.round((r.width - node.w * sc) / 2)) : Math.min(80, Math.round(r.width * 0.06)));
    desiredLeft = Math.max(24, Math.min(desiredLeft, r.width - node.w * sc - 24));
    const targetNodeY = typeof node.targetY === "number" ? node.targetY : node.y;
    const tx = desiredLeft - node.x * sc;
    const topClear = canvasTopClearance(r);
    const b = nodeBoundsOf(model);
    let ty = viewportCenterY(r) - (targetNodeY + node.h / 2) * sc;
    if (b && targetNodeY <= b.minY + 48) {
      ty = Math.max(ty, topClear - b.worldMinY * sc);
    }
    animateCameraTo(tx, ty, glideMs);
  }
  syncCameraHighlight(true);
  renderCamHud();
}

/** Returns the default starting anchor key (active camera focus, selected node, or first node). */
function defaultCameraAnchor(model) {
  if (!model) return null;
  if (camFocusKey && model.nodes.has(camFocusKey)) return camFocusKey;
  if (selectedNode && model.nodes.has(selectedNode.graphKey)) return selectedNode.graphKey;
  for (const t of ["VIS", "PRQ", "EPI", "UC", "SRQ"]) {
    const list = model.tierOrder.get(t);
    if (list && list.length) return list[0];
  }
  return null;
}

/** Ancestor chain [VIS?, PRQ, EPI?, UC?, SRQ?] leading down to key. */
function breadcrumbPathFor(model, key) {
  const chain = [];
  let cur = key;
  const guard = new Set();
  while (cur && model.nodes.has(cur) && !guard.has(cur)) {
    guard.add(cur);
    chain.unshift(model.nodes.get(cur));
    cur = model.parentOf.get(cur) || null;
  }
  return chain;
}

/** Returns prioritized issue SRQ keys (broken/drifted first, then stale, then unreviewed). */
function collectCameraIssues(model) {
  if (!model) return [];
  const sys = curSystem();
  const srqById = new Map((sys && sys.srqs ? sys.srqs : []).map(s => [s.id, s]));
  const items = [];
  const srqKeys = model.tierOrder.get("SRQ") || [];
  if (srqKeys.length) {
    for (const key of srqKeys) {
      const n = model.nodes.get(key);
      const s = srqById.get(n.id);
      const broken = n.state === "drifted" || n.incident || n.testFailed
        || (s && s.alignmentReview && (s.alignmentReview.human === "violated" || s.alignmentReview.agentic === "drifted"))
        || (s && s.requirementReview && (s.requirementReview.human === "disputed" || s.requirementReview.agentic === "flawed"));
      const unrev = s && ((s.alignmentReview && s.alignmentReview.state === "unreviewed") || (s.requirementReview && s.requirementReview.state === "unreviewed"));
      if (broken) items.push({ key, rank: 0 });
      else if (n.state === "stale") items.push({ key, rank: 1 });
      else if (unrev) items.push({ key, rank: 2 });
    }
  } else {
    const deepTier = ["UC", "EPI", "PRQ", "VIS"].find(t => (model.tierOrder.get(t) || []).length);
    for (const key of (deepTier ? model.tierOrder.get(deepTier) : [])) {
      const n = model.nodes.get(key);
      if (n.state === "drifted") items.push({ key, rank: 0 });
      else if (n.state === "stale") items.push({ key, rank: 1 });
    }
  }
  items.sort((a, b) => a.rank - b.rank);
  return items;
}

/** Steps the Guided Depth-Step Camera down (+1: into children) or up (-1: to parent). */
function stepCameraDepth(dir) {
  const model = lastGraphModel;
  const curKey = defaultCameraAnchor(model);
  if (!model || !curKey) return;
  camEdgeDir = dir > 0 ? 1 : -1;
  if (dir > 0) {
    const kids = (model.childrenOf.get(curKey) || []).filter(k => model.nodes.has(k));
    if (kids.length) { frameCameraOn(kids[0], true); return; }
    stepCameraSibling(1);
  } else {
    const parent = model.parentOf.get(curKey);
    if (parent && model.nodes.has(parent)) frameCameraOn(parent, true);
    else focusGraphStart();
  }
}

/** Glides the camera along the guided scroll target (-1 up, +1 down). */
function stepCameraSibling(delta) {
  const model = lastGraphModel;
  const curKey = defaultCameraAnchor(model);
  if (!model || !curKey) return;
  const nb = scrollNeighborsFor(model, curKey);
  const target = delta < 0 ? nb.prev : nb.next;
  if (!target || !target.key) return;
  if (target.nextEdgeDir === 1 || target.nextEdgeDir === -1) camEdgeDir = target.nextEdgeDir;
  frameCameraOn(target.key, true);
}

/** Glides the camera smoothly straight to the next broken/drifted/stale/unreviewed requirement. */
function jumpToNextIssue() {
  const model = lastGraphModel;
  if (!model) return;
  const issues = collectCameraIssues(model);
  if (!issues.length) return;
  camIssueIndex = (camIssueIndex + 1) % issues.length;
  frameCameraOn(issues[camIssueIndex].key, true);
}

function focusNodeInView(card) {
  const vp = document.getElementById("graphViewport");
  if (!vp || !card) return;
  const v = vp.getBoundingClientRect();
  if (v.width < 10 || v.height < 10) return;
  const r = card.getBoundingClientRect();
  const margin = 48;
  const dx = r.left < v.left + margin ? r.left - (v.left + margin)
    : r.right > v.right - margin ? r.right - (v.right - margin) : 0;
  const dy = r.top < v.top + margin ? r.top - (v.top + margin)
    : r.bottom > v.bottom - margin ? r.bottom - (v.bottom - margin) : 0;
  if (!dx && !dy) return;
  animateCameraTo(cam.x - dx, cam.y - dy, 220);
}

/** Centers cleanly on the active root/lineage at scale 1. */
function focusGraphStart() {
  const vp = document.getElementById("graphViewport");
  if (!vp) return;
  const r = vp.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return;
  cam.scale = 1;
  const model = lastGraphModel;
  const anchor = defaultCameraAnchor(model);
  if (model && anchor && model.nodes.has(anchor)) { frameCameraOn(anchor, false); return; }
  cam.x = 24; cam.y = 24; applyCamera();
}
`
