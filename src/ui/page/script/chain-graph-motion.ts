/**
 * Post-render card measurement and FLIP transition motion for the chain graph (SRQ-REQ-032).
 *
 * Kept separate from `chain-graph.ts` so SVG rendering and browser measurement/motion each
 * stay concise under the file-size budget.
 */
export const SCRIPT_CHAIN_GRAPH_MOTION = `/**
 * Measure exact intrinsic content height of every rendered card so cards never
 * clip text or stubs and never waste empty space below short text.
 */
function measureChainCardHeights(svg, graph) {
  if (typeof window === "undefined") return false;
  let changed = false;
  svg.querySelectorAll(".node-card").forEach(card => {
    const k = card.dataset.key;
    const n = graph.nodes.get(k);
    if (!n) return;
    const body = card.querySelector(".node-body");
    const stub = card.querySelector(".node-stub");
    let bodyH = 0;
    if (body && body.children.length) {
      for (const ch of body.children) bodyH += ch.offsetHeight || 0;
      bodyH += Math.max(0, body.children.length - 1) * 9 + 31;
    }
    let stubH = 0;
    if (stub) {
      const openBtn = stub.querySelector(".node-open");
      const tags = stub.querySelector(".node-tags");
      stubH = (openBtn ? openBtn.offsetHeight : 0) + (tags ? tags.offsetHeight : 0) + 32;
    }
    const exact = Math.ceil(Math.max(bodyH, stubH)) + 6;
    if (exact > 60 && Math.abs(exact - n.h) > 3) {
      measuredCardHeights.set(k, exact);
      changed = true;
    }
  });
  return changed;
}

/**
 * Snapshot current node positions and glide reorganized nodes from their previous
 * coordinates (FLIP) instead of jumping abruptly.
 */
function animateChainGraphFlip(svg, graph, prevSnapshot, resetCam) {
  const nextSnapshot = new Map();
  for (const n of graph.nodes.values()) nextSnapshot.set(n.key, { x: n.x, y: n.y });
  const reducedMotion = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!resetCam && !reducedMotion && prevSnapshot.size > 0 && typeof requestAnimationFrame === "function") {
    const moving = [];
    const entering = [];
    svg.querySelectorAll("foreignObject.node-fo").forEach(fo => {
      const k = fo.getAttribute("data-node-key");
      const prev = prevSnapshot.get(k);
      const cur = nextSnapshot.get(k);
      if (prev && cur) {
        const dx = Math.round(prev.x - cur.x);
        const dy = Math.round(prev.y - cur.y);
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          fo.style.transition = "none";
          fo.style.transform = \`translate(\${dx}px, \${dy}px)\`;
          moving.push(fo);
        }
      } else if (!prev) {
        fo.style.transition = "none";
        fo.style.opacity = "0";
        entering.push(fo);
      }
    });
    const edgeLayer = svg.querySelector(".layer-edges-base");
    const groupLayer = svg.querySelector(".layer-groups");
    if (moving.length || entering.length) {
      if (edgeLayer) { edgeLayer.style.transition = "none"; edgeLayer.style.opacity = "0"; }
      if (groupLayer) { groupLayer.style.transition = "none"; groupLayer.style.opacity = "0"; }
      void svg.getBoundingClientRect();
      requestAnimationFrame(() => {
        for (const fo of moving) {
          fo.style.transition = "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)";
          fo.style.transform = "translate(0px, 0px)";
        }
        for (const fo of entering) {
          fo.style.transition = "opacity 540ms ease-out 120ms";
          fo.style.opacity = "1";
        }
        if (edgeLayer) { edgeLayer.style.transition = "opacity 460ms ease-out 240ms"; edgeLayer.style.opacity = "1"; }
        if (groupLayer) { groupLayer.style.transition = "opacity 460ms ease-out 240ms"; groupLayer.style.opacity = "1"; }
      });
    }
  }
  return nextSnapshot;
}
`
