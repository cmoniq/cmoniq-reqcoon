/**
 * Sticky ancestor vertical alignment: glides active parent cards beside the
 * focused child while restoring a focused PRQ/EPI/UC (and its descendants)
 * cleanly back to its natural full-top `baseY` when returning left, without
 * resetting unrelated peer UCs while browsing SRQs.
 */
export const SCRIPT_STICKY_ANCESTORS = `let stickyAnimRaf = 0;

function applyNodeYPositions(svg, model) {
  svg.querySelectorAll("foreignObject.node-fo").forEach(fo => {
    const n = model.nodes.get(fo.getAttribute("data-node-key"));
    if (n) fo.setAttribute("y", String(Math.round(n.y) - NODE_PAD_TOP));
  });
  if (typeof schematicEdgePath !== "function") return;
  svg.querySelectorAll("[data-edge-from][data-edge-to]").forEach(el => {
    const a = model.nodes.get(el.getAttribute("data-edge-from"));
    const b = model.nodes.get(el.getAttribute("data-edge-to"));
    if (!a || !b) return;
    if (el.tagName.toLowerCase() === "circle") {
      const p2 = portOf(b);
      el.setAttribute("cx", String(p2.x + 4));
      el.setAttribute("cy", String(p2.y));
    } else {
      el.setAttribute("d", schematicEdgePath(a, b));
    }
  });
  svg.querySelectorAll("circle.edge-port-dot[data-port-from]").forEach(dot => {
    const a = model.nodes.get(dot.getAttribute("data-port-from"));
    if (!a) return;
    const p1 = outPortOf(a);
    dot.setAttribute("cx", String(p1.x));
    dot.setAttribute("cy", String(p1.y));
  });
}

/** Keeps every ancestor aligned beside the focused child; when focus returns to
    a PRQ/EPI/UC itself, glides that card and its descendants back to baseY so
    the full-top state is always reachable again. */
function syncStickyAncestors(animate = false, durationMs = 580) {
  const model = lastGraphModel;
  const svg = document.getElementById("chainSvg");
  if (!model || !svg || !model.nodes.size) return;
  const focusNode = camFocusKey ? model.nodes.get(camFocusKey) : null;
  if (!focusNode) return;

  const ancestors = new Set();
  let cur = model.parentOf ? model.parentOf.get(camFocusKey) : null;
  const guard = new Set();
  while (cur && model.nodes.has(cur) && !guard.has(cur)) {
    guard.add(cur); ancestors.add(cur); cur = model.parentOf.get(cur) || null;
  }

  const descendants = new Set();
  const q = [camFocusKey];
  while (q.length) {
    const k = q.shift();
    for (const ck of (model.childrenOf && model.childrenOf.get(k)) || []) {
      if (model.nodes.has(ck) && !descendants.has(ck)) {
        descendants.add(ck);
        q.push(ck);
      }
    }
  }

  const focusBaseY = typeof focusNode.baseY === "number" ? focusNode.baseY : focusNode.y;
  focusNode.targetY = focusBaseY;
  const moves = [];

  for (const n of model.nodes.values()) {
    let targetY = null;
    if (n.key === focusNode.key) {
      targetY = focusBaseY;
    } else if (descendants.has(n.key)) {
      targetY = typeof n.baseY === "number" ? n.baseY : n.y;
    } else if (ancestors.has(n.key)) {
      const baseY = typeof n.baseY === "number" ? n.baseY : n.y;
      const minY = typeof n.laneMinY === "number" ? n.laneMinY : baseY;
      const maxY = typeof n.laneMaxY === "number" ? n.laneMaxY : baseY;
      targetY = Math.round(Math.max(minY, Math.min(maxY, focusBaseY + (focusNode.h - n.h) / 2)));
    } else {
      continue;
    }
    n.targetY = targetY;
    if (Math.abs(n.y - targetY) >= 1) moves.push({ n, fromY: n.y, targetY });
  }
  if (!moves.length) return;
  if (stickyAnimRaf && typeof cancelAnimationFrame === "function") { cancelAnimationFrame(stickyAnimRaf); stickyAnimRaf = 0; }
  const reduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!animate || reduced || durationMs <= 0 || typeof requestAnimationFrame !== "function" || typeof performance === "undefined") {
    for (const m of moves) m.n.y = m.targetY;
    applyNodeYPositions(svg, model);
    return;
  }
  const t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / durationMs);
    const ease = 1 - Math.pow(1 - p, 4);
    for (const m of moves) m.n.y = m.fromY + (m.targetY - m.fromY) * ease;
    applyNodeYPositions(svg, model);
    if (p < 1) stickyAnimRaf = requestAnimationFrame(tick);
    else { for (const m of moves) m.n.y = m.targetY; applyNodeYPositions(svg, model); stickyAnimRaf = 0; }
  };
  stickyAnimRaf = requestAnimationFrame(tick);
}
`
