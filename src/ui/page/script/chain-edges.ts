/**
 * Orthogonal rounded-corner schematic edge path geometry for the chain graph.
 */
export const SCRIPT_CHAIN_EDGES = `/** Converts orthogonal waypoints into a crisp rounded-corner schematic SVG path. */
function roundedOrthoPath(rawPts, radius = 9) {
  const pts = [];
  for (const p of rawPts) {
    const prev = pts[pts.length - 1];
    if (!prev || Math.abs(prev.x - p.x) > 0.5 || Math.abs(prev.y - p.y) > 0.5) pts.push(p);
  }
  if (pts.length < 2) return "";
  // Remove collinear middle points so corners always bend 90 degrees cleanly.
  const clean = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = clean[clean.length - 1], b = pts[i], c = pts[i + 1];
    const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
    const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
    if (!sameX && !sameY) clean.push(b);
  }
  clean.push(pts[pts.length - 1]);
  if (clean.length === 2) return \`M \${clean[0].x} \${clean[0].y} L \${clean[1].x} \${clean[1].y}\`;
  let d = \`M \${clean[0].x} \${clean[0].y}\`;
  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1], cur = clean[i], next = clean[i + 1];
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    const x1 = cur.x - ((cur.x - prev.x) / d1) * r;
    const y1 = cur.y - ((cur.y - prev.y) / d1) * r;
    const x2 = cur.x + ((next.x - cur.x) / d2) * r;
    const y2 = cur.y + ((next.y - cur.y) / d2) * r;
    d += \` L \${x1.toFixed(1)} \${y1.toFixed(1)} Q \${cur.x} \${cur.y} \${x2.toFixed(1)} \${y2.toFixed(1)}\`;
  }
  const last = clean[clean.length - 1];
  d += \` L \${last.x} \${last.y}\`;
  return d;
}

/** Zero-crossing Left-to-Right schematic bracket from parent right-center to child left-center. */
function schematicEdgePath(a, b) {
  const p1 = outPortOf(a);
  const p2 = portOf(b);
  const endX = p2.x; // arrowhead tip (refX=8.5) kisses the left ink contour flush
  const busX = Math.round(p1.x + Math.min(34, Math.max(16, (endX - p1.x) / 2)));
  return roundedOrthoPath([
    { x: p1.x, y: p1.y },
    { x: busX, y: p1.y },
    { x: busX, y: p2.y },
    { x: endX, y: p2.y },
  ], 10);
}

/** Keeps highlighted (blue) edges, arrowheads, and port rivets painted on top of all grey edges. */
function syncEdgeLayerOrder(svg, focusActive, tierOf) {
  const hiEdges = [];
  const hiPorts = new Set();
  const portDim = new Map();
  svg.querySelectorAll("path.g-edge").forEach(el => {
    const a = el.getAttribute("data-edge-from"), b = el.getAttribute("data-edge-to");
    const dt = Math.max(tierOf(a), tierOf(b));
    const hi = focusActive ? dt === 0 : (a === camFocusKey || b === camFocusKey);
    el.classList.toggle("hi", hi);
    el.classList.toggle("is-active", hi);
    el.classList.toggle("dim-near", dt === 1);
    el.classList.toggle("is-dim-near", dt === 1);
    el.classList.toggle("dim-far", dt >= 2);
    el.classList.toggle("is-dim-far", dt >= 2);
    if (!el.classList.contains("edge-incident")) {
      el.setAttribute("marker-end", hi ? "url(#edgeArrowHi)" : "url(#edgeArrow)");
    }
    if (hi) { hiEdges.push(el); hiPorts.add(a); }
    const prev = portDim.get(a);
    if (prev === undefined || dt < prev) portDim.set(a, dt);
  });
  for (const el of hiEdges) if (el.parentNode) el.parentNode.appendChild(el);
  const hiDots = [];
  svg.querySelectorAll("circle.edge-port-dot").forEach(dot => {
    const from = dot.getAttribute("data-port-from");
    const hi = hiPorts.has(from);
    const dt = portDim.get(from) || 0;
    dot.classList.toggle("hi", hi);
    dot.classList.toggle("is-active", hi);
    dot.classList.toggle("dim-near", !hi && dt === 1);
    dot.classList.toggle("is-dim-near", !hi && dt === 1);
    dot.classList.toggle("dim-far", !hi && dt >= 2);
    dot.classList.toggle("is-dim-far", !hi && dt >= 2);
    if (hi) hiDots.push(dot);
  });
  for (const dot of hiDots) if (dot.parentNode) dot.parentNode.appendChild(dot);
}

`
