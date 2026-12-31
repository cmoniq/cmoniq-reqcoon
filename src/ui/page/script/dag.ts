/**
 * The graph of the projects: the circles that the drawer draws.
 *
 * The circles are the second view of the page. They are drawn once and then
 * moved by the projector, so their own place is a separate concern.
 */
export const SCRIPT_DAG = `function renderDag() {
  const svg = document.getElementById("dagSvg");
  const sys = curSystem();
  const tabSys = document.getElementById("projectsTabSys");
  if (tabSys) tabSys.textContent = sys ? systemDisplayName(sys) : "—";
  /* The button names the project it belongs to: a reader hears which one. */
  const detailsBtn = document.getElementById("projectDetailsBtn");
  if (detailsBtn) detailsBtn.setAttribute("aria-label", sys ? "Details of " + systemDisplayName(sys) : "Details of the project");

  const isSystemActive = !selectedNode;
  document.getElementById("systemsPane")?.classList.toggle("driving-below", isSystemActive);

  const systems = report.systems;
  const edges = report.edges || [];
  if (!inspectedSystemId || !systems.some(s => s.id === inspectedSystemId)) {
    inspectedSystemId = selectedSystemId;
  }
  const activeInspectId = inspectedSystemId || selectedSystemId;
  dagPositions.clear();
  if (!systems.length) { svg.innerHTML = ""; dagViewH = 240; return; }

  /* Canonical project brand-mark lookup against the embedded #lc-icon-sprite. */
  const brandMarkIdFor = (id) => {
    const symId = "bm-" + resolveBrandSlug(id);
    return document.getElementById(symId) ? symId : "";
  };

  /* Large, legible project plaques with boxed 32x32 app icons, no redundant stripe,
     and generous right breathing room for the Load / Active icon button. */
  const cardH = 74, hh = cardH / 2, cardRx = 16;
  const labelFor = (s) => {
    const name = systemDisplayName(s);
    return name.length > 18 ? name.slice(0, 17) + "…" : name;
  };
  const widthFor = (s) => {
    const lbl = labelFor(s);
    const hasIcon = Boolean(brandMarkIdFor(s.id));
    return Math.max(hasIcon ? 226 : 172, Math.min(324, Math.round(lbl.length * 11 + (hasIcon ? 138 : 82))));
  };
  const pos = new Map();

  /* Algorithmic degree-centrality + force-directed layout:
     - Most connected hub projects anchor the center of the constellation.
     - Connected projects attract into tight clusters around their shared hubs.
     - Per-card dynamic AABB repulsion leaves clean corridors for dependency curves. */
  const deg = new Map(systems.map(s => [s.id, 0]));
  const adj = new Map(systems.map(s => [s.id, new Set()]));
  for (const e of edges) {
    if (!deg.has(e.from) || !deg.has(e.to) || e.from === e.to) continue;
    if (!adj.get(e.from).has(e.to)) {
      adj.get(e.from).add(e.to);
      adj.get(e.to).add(e.from);
      deg.set(e.from, deg.get(e.from) + 1);
      deg.set(e.to, deg.get(e.to) + 1);
    }
  }
  const ordered = systems.slice().sort((a, b) => (deg.get(b.id) - deg.get(a.id)) || a.id.localeCompare(b.id));
  const maxDeg = Math.max(1, ...deg.values());

  // Seed hubs at center and neighbours in compact concentric rings.
  const sim = ordered.map((s, idx) => {
    const w = widthFor(s);
    const hw = w / 2;
    if (idx === 0) return { id: s.id, x: 0, y: 0, vx: 0, vy: 0, d: deg.get(s.id), w, hw, hh };
    const ring = idx <= 6 ? 1 : idx <= 14 ? 2 : 3;
    const slot = ring === 1 ? (idx - 1) : ring === 2 ? (idx - 7) : (idx - 15);
    const totalInRing = ring === 1 ? Math.min(6, ordered.length - 1) : ring === 2 ? Math.min(8, Math.max(1, ordered.length - 7)) : Math.max(1, ordered.length - 15);
    const angle = (slot / totalInRing) * Math.PI * 2 - Math.PI / 2 + (ring === 2 ? 0.35 : 0);
    const rx = ring * 165;
    const ry = ring * 124;
    return { id: s.id, x: Math.cos(angle) * rx, y: Math.sin(angle) * ry, vx: 0, vy: 0, d: deg.get(s.id), w, hw, hh };
  });
  const simById = new Map(sim.map(n => [n.id, n]));

  const gapX = 26;
  const gapY = 24;
  for (let iter = 0; iter < 160; iter++) {
    const cool = 1 - iter / 170;
    // 1. Attraction along dependency edges so connected projects cluster together.
    for (const e of edges) {
      const a = simById.get(e.from), b = simById.get(e.to);
      if (!a || !b || a === b) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ideal = Math.max(185, (a.hw + b.hw) + 26);
      const pull = (dist - ideal) * 0.036 * cool;
      const fx = (dx / dist) * pull, fy = (dy / dist) * pull;
      a.vx += fx; a.vy += fy;
      b.vx -= fx; b.vy -= fy;
    }
    // 2. Centrality gravity: stronger horizontal pull keeps constellation compact & tall so cards scale large.
    for (const n of sim) {
      const weight = 0.018 + (n.d / maxDeg) * 0.072;
      n.vx -= n.x * (weight * 1.75) * cool;
      n.vy -= n.y * (weight * 0.72) * cool;
    }
    // 3. Per-card dynamic AABB collision repulsion for crisp connection corridors.
    for (let i = 0; i < sim.length; i++) {
      for (let j = i + 1; j < sim.length; j++) {
        const a = sim[i], b = sim[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const ox = (a.hw + b.hw + gapX) - Math.abs(dx);
        const oy = (a.hh + b.hh + gapY) - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          if (ox * 0.92 < oy) {
            const push = (ox / 2 + 1) * (dx >= 0 ? 1 : -1);
            a.x -= push * 0.52; b.x += push * 0.52;
          } else {
            const push = (oy / 2 + 1) * (dy >= 0 ? 1 : -1);
            a.y -= push * 0.52; b.y += push * 0.52;
          }
        }
      }
    }
    for (const n of sim) {
      n.x += n.vx * 0.45;
      n.y += n.vy * 0.45;
      n.vx *= 0.65;
      n.vy *= 0.65;
    }
  }
  // Final deterministic overlap sweep to guarantee crisp separation.
  for (let pass = 0; pass < 28; pass++) {
    let movedAny = false;
    for (let i = 0; i < sim.length; i++) {
      for (let j = i + 1; j < sim.length; j++) {
        const a = sim[i], b = sim[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const ox = (a.hw + b.hw + gapX) - Math.abs(dx);
        const oy = (a.hh + b.hh + gapY) - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          movedAny = true;
          if (ox * 0.92 < oy) {
            const push = (ox / 2 + 1) * (dx >= 0 ? 1 : -1);
            a.x -= push; b.x += push;
          } else {
            const push = (oy / 2 + 1) * (dy >= 0 ? 1 : -1);
            a.y -= push; b.y += push;
          }
        }
      }
    }
    if (!movedAny) break;
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const n of sim) {
    if (n.x - n.hw < minX) minX = n.x - n.hw;
    if (n.x + n.hw > maxX) maxX = n.x + n.hw;
    if (n.y - n.hh < minY) minY = n.y - n.hh;
    if (n.y + n.hh > maxY) maxY = n.y + n.hh;
  }
  const padX = 18;
  const padTop = 34; // clear the top-left reqflect chip cleanly
  const padBot = 18;
  const spanW = Math.max(360, maxX - minX);
  const spanH = Math.max(180, maxY - minY);
  const viewW = Math.round(spanW + padX * 2);
  const viewH = Math.round(spanH + padTop + padBot);
  const offsetX = padX - minX;
  const offsetY = padTop - minY;
  for (const n of sim) {
    pos.set(n.id, { cx: Math.round(n.x + offsetX), cy: Math.round(n.y + offsetY), w: n.w, hw: n.hw, hh: n.hh });
  }
  dagViewH = viewH;
  svg.setAttribute("viewBox", \`0 0 \${viewW} \${viewH}\`);

  function rectEdgePoint(p, dx, dy, pad) {
    const ax = Math.abs(dx) || 0.0001, ay = Math.abs(dy) || 0.0001;
    const t = Math.min((p.hw + pad) / ax, (p.hh + pad) / ay);
    return { x: p.cx + dx * t, y: p.cy + dy * t };
  }

  const pairCount = new Map();
  edges.forEach(e => {
    const k = e.from < e.to ? e.from + "|" + e.to : e.to + "|" + e.from;
    pairCount.set(k, (pairCount.get(k) || 0) + 1);
  });

  let parts = [\`<defs>
    <marker id="arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="lc-graph-arrow dag-arr-muted"/>
    </marker>
    <marker id="arrHi" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto">
      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" class="lc-graph-arrow is-active dag-arr-hi"/>
    </marker>
  </defs>\`];

  const hasInspectedEdges = edges.some(e => e.from === activeInspectId || e.to === activeInspectId);
  parts.push('<g class="dag-edges-layer">');
  edges.forEach((e) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) return;
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    const dist = Math.hypot(dx, dy) || 1;
    const p1 = rectEdgePoint(a, dx, dy, 2);
    const p2 = rectEdgePoint(b, -dx, -dy, 5);
    const pairKey = e.from < e.to ? e.from + "|" + e.to : e.to + "|" + e.from;
    const bend = (pairCount.get(pairKey) || 1) > 1 ? 20 : Math.min(16, Math.max(7, dist * 0.055));
    const nx = -dy / dist, ny = dx / dist;
    const mx = (p1.x + p2.x) / 2 + nx * bend;
    const my = (p1.y + p2.y) / 2 + ny * bend;
    const isHi = e.from === activeInspectId || e.to === activeInspectId;
    const isDim = hasInspectedEdges && !isHi;
    const cls = ["lc-graph-edge", "dag-edge", isHi ? "hi is-active" : "", isDim ? "dim is-dim-near" : ""].filter(Boolean).join(" ");
    parts.push(\`<path class="\${cls}" data-from="\${esc(e.from)}" data-to="\${esc(e.to)}" d="M \${p1.x.toFixed(1)} \${p1.y.toFixed(1)} Q \${mx.toFixed(1)} \${my.toFixed(1)} \${p2.x.toFixed(1)} \${p2.y.toFixed(1)}" marker-end="url(#\${isHi ? "arrHi" : "arr"})"><title>\${esc(systemDisplayName(e.from) + " → " + systemDisplayName(e.to) + (e.kind ? " (" + e.kind + ")" : ""))}</title></path>\`);
    parts.push(\`<circle class="lc-graph-port dag-port-dot \${isHi ? "hi is-active" : ""} \${isDim ? "dim is-dim-near" : ""}" data-from="\${esc(e.from)}" data-to="\${esc(e.to)}" cx="\${p1.x.toFixed(1)}" cy="\${p1.y.toFixed(1)}" r="2.6" />\`);
  });
  parts.push("</g>");

  const rizzOn = typeof rizzIsActive === "function" && rizzIsActive();

  systems.forEach(s => {
    const p = pos.get(s.id);
    const cardW = p.w, hw = p.hw;
    const accent = SYSTEM_ACCENT[s.colour] || SYSTEM_ACCENT.info;
    const stColor = STATE_COLOR[s.rollup.state] || "var(--text-quiet)";
    const isLoaded = s.id === selectedSystemId;
    const isInspected = s.id === activeInspectId;
    const hasHandbook = Boolean(s.instructionSet && s.instructionSet.linked);
    const attachedDomains = (s.instructionSet && s.instructionSet.domains) || [];
    const hasRizz = rizzOn && (hasHandbook || attachedDomains.length > 0);
    const cls = ["lc-graph-node", "sys-circle-g", isLoaded ? "selected is-current" : "", isInspected ? "inspected is-selected" : ""].filter(Boolean).join(" ");
    const displayName = systemDisplayName(s);
    const labelText = labelFor(s);
    const drifted = s.rollup && s.rollup.drifted ? \` · ✕\${s.rollup.drifted}\` : "";

    const isExt = s.mode === "external";
    dagPositions.set(s.id, { cx: p.cx, cy: p.cy, hw, hh });
    /* Two icon-distinguished controls on each plaque:
       - Clicking the plaque preselects (inspects) it in the side panel & lights up its connections.
       - The right-edge rounded icon badge shows ✓ when already loaded in the main view, or an inline
         Load arrow button (→|) to switch the main Cockpit directly to that project. */
    const actionIcon = isLoaded
      ? \`<g class="sys-loaded-mark" transform="translate(\${hw - 26}, 0)" aria-hidden="true">
           <title>Currently loaded in workspace</title>
           <rect class="sys-loaded-bg" x="-13" y="-13" width="26" height="26" rx="9" fill="var(--status-aligned-bg)" stroke="var(--status-aligned-border)" stroke-width="1.6" />
           <path class="sys-loaded-ico" d="M -5 0.3 L -1.4 3.8 L 5.4 -3.6" fill="none" stroke="var(--status-aligned)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
         </g>\`
      : \`<g class="sys-load-btn" data-load-sys="\${esc(s.id)}" transform="translate(\${hw - 26}, 0)" role="button" tabindex="0" aria-label="\${esc("Load project " + displayName)}">
           <title>\${esc("Load " + displayName + " into workspace")}</title>
           <rect class="sys-load-bg" x="-13" y="-13" width="26" height="26" rx="9" fill="var(--surface-sunken)" stroke="var(--border-control)" stroke-width="1.6" />
           <path class="sys-load-ico" d="M -5.2 0 L 2.8 0 M -0.4 -3.5 L 3.2 0 L -0.4 3.5 M 5.6 -4.6 L 5.6 4.6" fill="none" stroke="var(--text-secondary)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
         </g>\`;

    const rizzPip = hasRizz
      ? \`<polygon class="sys-rizz-pip" fill="var(--status-ai-draft)" stroke="var(--ink-contour)" stroke-width="1.4" points="\${hw - 12},\${-hh - 4.5} \${hw - 6.5},\${-hh + 1} \${hw - 12},\${-hh + 6.5} \${hw - 17.5},\${-hh + 1}"><title>\${esc("rizzstructions: " + [hasHandbook ? "handbook" : "", ...attachedDomains].filter(Boolean).join(", "))}</title></polygon>\`
      : "";

    const markSymId = brandMarkIdFor(s.id);
    const markSvg = markSymId
      ? \`<use class="sys-brand-mark" href="#\${esc(markSymId)}" x="\${-hw + 11}" y="-26" width="52" height="52" />\`
      : "";
    const textX = markSymId ? (-hw + 72) : (-hw + 18);
    const dotX = markSymId ? (-hw + 76) : (-hw + 22);
    const countX = markSymId ? (-hw + 85) : (-hw + 31);

    parts.push(\`
      <g class="\${cls}" data-sys="\${esc(s.id)}" transform="translate(\${p.cx},\${p.cy})" role="button" tabindex="0" aria-label="\${esc("Select the project " + displayName)}">
        <title>\${esc(displayName + (isExt ? " (external slice)" : "") + " — Click to inspect · Double-click or click →| to load")}</title>
        \${isInspected ? \`<rect class="lc-graph-ring sys-inspect-ring" x="\${-hw - 4.5}" y="\${-hh - 4.5}" width="\${cardW + 9}" height="\${cardH + 9}" rx="\${cardRx + 3}" />\` : ""}
        <rect class="lc-graph-shadow sys-shadow" x="\${-hw + 2.5}" y="\${-hh + 3.5}" width="\${cardW}" height="\${cardH}" rx="\${cardRx}" />
        <rect class="lc-graph-plaque sys-plaque" x="\${-hw}" y="\${-hh}" width="\${cardW}" height="\${cardH}" rx="\${cardRx}" \${isExt ? 'stroke-dasharray="5 3"' : ""} />
        \${markSvg}
        <text class="lc-graph-name sys-label" x="\${textX}" y="-3" font-size="18.5">\${esc(labelText)}</text>
        <circle cx="\${dotX}" cy="16" r="4.2" style="fill: \${stColor}" />
        <text class="lc-graph-count sys-count" x="\${countX}" y="20.5">\${s.rollup.total}\${esc(drifted)}</text>
        \${actionIcon}
        \${rizzPip}
      </g>
    \`);
  });

  svg.innerHTML = parts.join("");
  if (typeof applyRizzGraphHighlight === "function") applyRizzGraphHighlight();

  const highlightHoverEdges = (hoverId) => {
    svg.querySelectorAll(".dag-edge, .dag-port-dot").forEach(el => {
      if (!hoverId) {
        el.classList.remove("hover-hi", "hover-dim");
        el.classList.toggle("is-active", el.classList.contains("hi"));
        el.classList.toggle("is-dim-near", el.classList.contains("dim"));
        return;
      }
      const match = el.dataset.from === hoverId || el.dataset.to === hoverId;
      el.classList.toggle("hover-hi", match);
      el.classList.toggle("is-active", match);
      el.classList.toggle("hover-dim", !match);
      el.classList.toggle("is-dim-near", !match);
    });
  };

  svg.querySelectorAll("[data-load-sys]").forEach(btn => {
    const loadProject = (ev) => {
      ev.stopPropagation();
      const targetId = btn.dataset.loadSys;
      if (typeof setSystemMapOpen === "function" && typeof systemMapOpen !== "undefined" && systemMapOpen) {
        setSystemMapOpen(false);
      }
      selectedSystemId = targetId;
      inspectedSystemId = targetId;
      selectedNode = null;
      renderAll(true);
      setDrawerOpen(false);
    };
    btn.addEventListener("click", loadProject);
    btn.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        loadProject(ev);
      }
    });
  });

  svg.querySelectorAll("[data-sys]").forEach(el => {
    const preselectProject = () => {
      inspectedSystemId = el.dataset.sys;
      renderDag();
      renderProjectStrip();
    };
    const selectProject = () => {
      if (typeof setSystemMapOpen === "function" && typeof systemMapOpen !== "undefined" && systemMapOpen) {
        setSystemMapOpen(false);
      }
      selectedSystemId = el.dataset.sys;
      inspectedSystemId = el.dataset.sys;
      selectedNode = null;
      renderAll(true);
      setDrawerOpen(false);
    };
    el.addEventListener("click", preselectProject);
    el.addEventListener("dblclick", selectProject);
    el.addEventListener("mouseenter", () => { focusRizz("project:" + el.dataset.sys); highlightHoverEdges(el.dataset.sys); });
    el.addEventListener("mouseleave", () => { focusRizz(""); highlightHoverEdges(""); });
    el.addEventListener("focus", () => { focusRizz("project:" + el.dataset.sys); highlightHoverEdges(el.dataset.sys); });
    el.addEventListener("blur", () => { focusRizz(""); highlightHoverEdges(""); });
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        selectProject();
      } else if (ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        preselectProject();
      }
    });
  });
}

/* ==========================================================================
   THE PROJECTS DRAWER AND THE OVERHEAD PROJECTOR

   The drawer hangs from the top edge and slides down over the requirements.
   The projector throws its light through a second glass layer that rests on
   the drawer: the general rules and the domains are imprinted on it, and
   their beams fall on the project circles they govern.
   ========================================================================== */

`
