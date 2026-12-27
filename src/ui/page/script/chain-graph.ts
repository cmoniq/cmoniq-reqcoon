/**
 * The chain graph: the lineage of the selected node, alone on the canvas.
 *
 * Selecting a node leaves the cards that do not belong to its chain; the
 * control in the canvas brings the full graph back.
 */
export const SCRIPT_CHAIN_GRAPH = `function renderChainGraph(resetCam = false, isMeasuredPass = false) {
  const sys = curSystem();
  const svg = document.getElementById("chainSvg");
  if (!sys) { svg.innerHTML = ""; return; }

  const prevSnapshot = new Map(prevNodePos);
  const graph = buildTopDownGraph(sys);
  /* Pin the clicked card to its exact canvas coordinates so selecting/deselecting
     never jumps the camera; surrounding nodes slowly glide into formation around it. */
  if (clickAnchorPos && !resetCam && graph.nodes.has(clickAnchorPos.key)) {
    const anchorNow = graph.nodes.get(clickAnchorPos.key);
    const shiftX = Math.round(clickAnchorPos.x - anchorNow.x);
    const shiftY = Math.round(clickAnchorPos.y - anchorNow.y);
    if (shiftX !== 0 || shiftY !== 0) {
      for (const n of graph.nodes.values()) {
        n.x += shiftX;
        n.y += shiftY;
        if (typeof n.trunkX === "number") n.trunkX += shiftX;
      }
      for (const g of graph.groups || []) {
        g.x += shiftX;
        g.y += shiftY;
      }
      if (graph.focusBox) { graph.focusBox.x += shiftX; graph.focusBox.y += shiftY; }
      if (graph.tierColX) for (const t of Object.keys(graph.tierColX)) graph.tierColX[t] += shiftX;
      if (typeof graph.headerX === "number") graph.headerX += shiftX;
      if (typeof graph.headerMaxX === "number") graph.headerMaxX += shiftX;
      if (typeof graph.headerY === "number") graph.headerY += shiftY;
      if (typeof graph.tierRowY === "number") graph.tierRowY += shiftY;
      if (typeof graph.topAnchorY === "number") graph.topAnchorY += shiftY;
    }
  }
  clickAnchorPos = null;
  lastGraphModel = graph;
  lastFocusBox = graph.focusBox;
  lastFullBounds = { w: graph.totalW, h: graph.totalH };
  const activeKey = selectedNode ? selectedNode.graphKey : null;
  if (activeKey && graph.nodes.has(activeKey)) camFocusKey = activeKey;
  else if (!camFocusKey || !graph.nodes.has(camFocusKey)) {
    camFocusKey = defaultCameraAnchor(graph);
    camIssueIndex = -1;
  }
  /* SVG markers for crisp Ligne Claire directional schematic arrowheads (tip at x=8.5). */
  let out = [\`<defs>
    <marker id="edgeArrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">
      <path class="lc-graph-arrow edge-arrow-fill" d="M 1 1.5 L 8.5 5 L 1 8.5 z" />
    </marker>
    <marker id="edgeArrowHi" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto">
      <path class="lc-graph-arrow is-active edge-arrow-hi" d="M 1 1.5 L 8.5 5 L 1 8.5 z" />
    </marker>
    <marker id="edgeArrowErr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto">
      <path class="lc-graph-arrow edge-arrow-err" data-edge="incident" d="M 1 1.5 L 8.5 5 L 1 8.5 z" />
    </marker>
  </defs>
  <g id="chainLayer" transform="translate(\${cam.x},\${cam.y}) scale(\${cam.scale})">\`];

  /* LAYER 0 — whisper-quiet UC cluster guides (no bulky PRQ/EPI background boxes). */
  out.push('<g class="layer-groups">');
  for (const g of graph.groups || []) {
    if (g.kind !== "uc" && g.kind !== "orphan") continue;
    const activeGroup = camFocusKey === g.key || (graph.parentOf && graph.parentOf.get(camFocusKey) === g.key);
    const groupDim = graph.isFocused && graph.dimTierOf && (graph.dimTierOf.get(g.key) || 0) >= 2 ? "dim-far is-dim-far" : "";
    const groupTone = g.kind === "orphan" ? ' data-tone="other"' : "";
    out.push(\`
      <rect class="lc-graph-group group-plate group-\${esc(g.kind)} \${activeGroup ? "cam-active is-active" : ""} \${groupDim}"\${groupTone} data-group-key="\${esc(g.key)}" x="\${g.x}" y="\${g.y}" width="\${g.w}" height="\${g.h}" rx="10" />
      <text class="lc-graph-group-label group-label \${activeGroup ? "cam-active is-active" : ""} \${groupDim}" data-group-key="\${esc(g.key)}" x="\${g.x + 12}" y="\${g.y + 18}">\${esc(g.label)}</text>
    \`);
  }
  out.push("</g>");

  /* What the machine and the humans said about the nodes of the chain: the
     lookups the conduits and the seals are built from. */
  const srqById = new Map((sys.srqs || []).map(s => [s.id, s]));
  const ucById = new Map();
  const prqById = new Map();
  for (const prq of sys.prqs || []) {
    prqById.set(prq.id, prq);
    for (const epi of prq.epics || []) for (const uc of epi.ucs || []) ucById.set(uc.id, uc);
  }
  for (const uc of sys.unattachedUcs || []) ucById.set(uc.id, uc);
  const markerOn = extVisible.reqoncile;
  const penOn = extVisible.rattorney;
  function signalsOf(node) {
    const obj = node.kind === "SRQ" ? srqById.get(node.id)
      : node.kind === "UC" ? ucById.get(node.id)
      : node.kind === "PRQ" ? prqById.get(node.id)
      : null;
    if (!obj) return { audit: null, wip: 0 };
    return { audit: obj.semanticAudit || null, wip: obj.activeRequests ? obj.activeRequests.length : 0 };
  }

  /* LAYER 1 — fresh zero-crossing Ligne Claire schematic edges (highlighted edges emitted last so blue always paints on top). */
  out.push('<g class="layer-edges-base">');
  const baseEdgesHtml = [], hiEdgesHtml = [], edgePaths = [];
  const parentPorts = new Map();
  for (const e of graph.edges) {
    const a = graph.nodes.get(e.from), b = graph.nodes.get(e.to);
    if (!a || !b) continue;
    const dimA = graph.dimTierOf ? (graph.dimTierOf.get(e.from) || 0) : 0;
    const dimB = graph.dimTierOf ? (graph.dimTierOf.get(e.to) || 0) : 0;
    const edgeDim = Math.max(dimA, dimB);
    const inActiveLineage = graph.isFocused && edgeDim === 0;
    const isHi = inActiveLineage || (!graph.isFocused && (e.from === camFocusKey || e.to === camFocusKey));
    const dimCls = edgeDim === 1 ? "dim-near is-dim-near" : edgeDim >= 2 ? "dim-far is-dim-far" : "";
    const cls = ["lc-graph-edge", "g-edge", isHi ? "hi is-active" : "", dimCls, e.style === "test" ? "edge-test" : e.style === "doc" ? "edge-doc" : e.style === "incident" ? "edge-incident" : ""].filter(Boolean).join(" ");
    const edgeAttr = e.style === "test" ? ' data-edge="test"' : e.style === "doc" ? ' data-edge="document"' : e.style === "incident" ? ' data-edge="incident"' : "";
    const d = schematicEdgePath(a, b);
    const p1 = outPortOf(a), p2 = portOf(b);
    const marker = e.style === "incident" ? "url(#edgeArrowErr)" : isHi ? "url(#edgeArrowHi)" : "url(#edgeArrow)";
    const pathHtml = \`<path class="\${cls}"\${edgeAttr} data-edge-from="\${esc(e.from)}" data-edge-to="\${esc(e.to)}" d="\${d}" marker-end="\${marker}" />\`;
    (isHi ? hiEdgesHtml : baseEdgesHtml).push(pathHtml);
    edgePaths.push({ d: d, x2: p2.x, y2: p2.y, from: e.from, to: e.to });
    const prevPt = parentPorts.get(e.from);
    if (!prevPt || isHi || edgeDim < prevPt.dim) {
      parentPorts.set(e.from, { from: e.from, x: p1.x, y: p1.y, hi: isHi, dim: edgeDim });
    }
  }
  out.push(...baseEdgesHtml, ...hiEdgesHtml, "</g>");

  /* LAYER 2 — the conduits. The marker of reqoncile is a broad wash, the pen of
     rattorney a fine line; they run beside each other, never on each other. */
  out.push('<g class="layer-conduits">');
  if (markerOn) {
    for (const ep of edgePaths) {
      const a = graph.nodes.get(ep.from), b = graph.nodes.get(ep.to);
      if (!a || !b) continue;
      const audit = signalsOf(a).audit || signalsOf(b).audit;
      if (!audit) continue;
      const strong = audit.verdict === "drifted";
      out.push(\`<path class="conduit-marker-flow \${strong ? "strong" : ""}" fill="none" stroke="var(--ext-reqoncile-wash)" stroke-width="\${strong ? 8 : 6}" stroke-linecap="round" opacity="\${strong ? "0.42" : "0.24"}" data-edge-from="\${esc(ep.from)}" data-edge-to="\${esc(ep.to)}" d="\${ep.d}" />\`);
    }
  }
  if (penOn) {
    for (const ep of edgePaths) {
      const a = graph.nodes.get(ep.from), b = graph.nodes.get(ep.to);
      if (!a || !b) continue;
      const wip = signalsOf(a).wip + signalsOf(b).wip;
      if (!wip) continue;
      // The pen runs four units beside the broad marker stroke, never on it.
      out.push(\`<path class="conduit-pen-flow" transform="translate(4,0)" fill="none" stroke="var(--ext-rattorney-line)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="4 3" data-edge-from="\${esc(ep.from)}" data-edge-to="\${esc(ep.to)}" d="\${ep.d}" />\`);
      out.push(\`<circle class="conduit-pen-dot" fill="var(--ext-rattorney-line)" data-edge-from="\${esc(ep.from)}" data-edge-to="\${esc(ep.to)}" cx="\${ep.x2 + 4}" cy="\${ep.y2}" r="2.4" />\`);
    }
  }
  out.push("</g>");

  /* Compact signal-over-noise state label for the ticket stub: quiet when stale,
     decisive when Broken or Synced. */
  function stubStateLabel(state) {
    if (state === "aligned") return "Synced";
    if (state === "stale") return "Stale";
    if (state === "drifted") return "Broken";
    if (state === "unimplemented") return "Planned";
    if (state === "orphan") return "Unlinked";
    return alignmentLabel(state);
  }

  /* Concise rollup breakdown for PRQ / EPI / UC parent cards. */
  function rollupSummaryHtml(rollup) {
    if (!rollup || !rollup.total) return "";
    const parts = [];
    if (rollup.drifted) parts.push(\`<span class="ru-bad" data-tone="bad">✕ \${rollup.drifted}</span>\`);
    if (rollup.aligned) parts.push(\`<span class="ru-good" data-tone="good">✓ \${rollup.aligned}</span>\`);
    if (rollup.stale) parts.push(\`<span class="ru-stale" data-tone="warn">◔ \${rollup.stale}</span>\`);
    if (rollup.unimplemented) parts.push(\`<span class="ru-open" data-tone="open">○ \${rollup.unimplemented}</span>\`);
    return parts.length ? \`<span class="lc-tally node-rollup">\${parts.join("")}</span>\` : "";
  }

  /* LAYER 3 — the nodes: untruncated Ligne Claire cards with integrated inspection stubs (PRQ, EPI, UC, SRQ only). */
  out.push('<g class="layer-nodes">');

  for (const n of graph.nodes.values()) {
    const isSel = activeKey === n.key;
    const isCamActive = camFocusKey === n.key;
    const dimTier = graph.dimTierOf ? (graph.dimTierOf.get(n.key) || 0) : 0;
    const dimCls = dimTier === 1 ? "dim-near is-dim-near" : dimTier >= 2 ? "dim-far is-dim-far" : "";
    const isAttention = n.state === "drifted" || n.incident || n.testFailed;
    const cls = [
      "lc-card-ticket",
      "node-card",
      n.orphan ? "n-orphan is-orphan" : "",
      isAttention ? "n-attention is-attention" : "",
      isSel ? "selected is-selected" : "",
      isCamActive ? "cam-active is-active" : "",
      dimCls,
    ].filter(Boolean).join(" ");
    const titleCls = n.kind === "SRQ" ? "lc-card-prose node-title req-hero" : "lc-card-prose node-title";
    const sig = signalsOf(n);

    /* Automated state: shown ONCE inside the ticket stub (quiet when merely stale,
       high-contrast when Broken or Synced). */
    const telemetry = n.testFailed
      ? '<span class="lc-telemetry-tag telemetry-tag st-drifted"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>! Failed</span>'
      : n.incident
        ? '<span class="lc-telemetry-tag telemetry-tag st-drifted"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span>! Drift</span>'
        : \`<span class="lc-telemetry-tag telemetry-tag st-\${esc(n.state)}\${n.state === "stale" ? " st-quiet" : ""}"><span class="lc-telemetry-led telemetry-led" aria-hidden="true"></span><span class="state-glyph" aria-hidden="true">\${esc(alignmentGlyph(n.state))}</span> \${esc(stubStateLabel(n.state))}</span>\`;

    /* Reviews: clearly labeled Requirement & Alignment rows inside the perforated stub, muted when untouched. */
    const srq = n.kind === "SRQ" ? srqById.get(n.id) : null;
    const artefact = n.kind === "UC" ? ucById.get(n.id) : n.kind === "PRQ" ? prqById.get(n.id) : null;
    const review = srq || artefact;
    const reqState = review && review.requirementReview ? review.requirementReview.state : "";
    const alignState = srq && srq.alignmentReview ? srq.alignmentReview.state : "";
    const pills = [
      reviewPill("Req", "requirement", reqState),
      reviewPill("Align", "alignment", alignState),
      disagreementMark(review && review.requirementReview),
      disagreementMark(srq && srq.alignmentReview),
    ].join("");

    const markerTag = markerOn && sig.audit
      ? \`<span class="lc-meta-chip conduit-marker-tag" data-tone="warn">L2 \${esc(auditGlyph(sig.audit.verdict))}</span>\`
      : "";
    const penTag = penOn && sig.wip
      ? \`<span class="lc-meta-chip conduit-pen-tag" data-tone="good">WIP · \${sig.wip}</span>\`
      : "";

    const titleHtml = n.kind === "SRQ" ? formatInlineCode(n.title) : esc(n.title);
    const rollupHtml = n.rollup ? rollupSummaryHtml(n.rollup) : "";

    out.push(\`
      <foreignObject class="node-fo" data-node-key="\${esc(n.key)}" x="\${n.x - NODE_PAD_X}" y="\${n.y - NODE_PAD_TOP}" width="\${n.w + NODE_PAD_X * 2}" height="\${n.h + NODE_PAD_TOP + 10}">
        <div xmlns="http://www.w3.org/1999/xhtml" class="node-frame" style="width:\${n.w + NODE_PAD_X * 2}px;height:\${n.h + NODE_PAD_TOP + 10}px;padding:\${NODE_PAD_TOP}px \${NODE_PAD_X}px 10px \${NODE_PAD_X}px;">
          <div class="\${cls} \${kindClass(n.kind)}" data-key="\${esc(n.key)}" data-kind="\${esc(n.kind)}" data-id="\${esc(n.id)}" role="button" tabindex="0" aria-label="\${esc(n.title)}">
            <div class="lc-card-stripe node-stripe \${kindClass(n.kind)}" data-kind="\${esc(n.kind.toLowerCase())}"></div>
            <div class="lc-card-body node-body">
              <div class="lc-card-meta node-meta-row">
                <span class="node-id-head">\${esc(n.id)}</span>
                \${n.footRight ? \`<span class="node-meta-count">\${esc(n.footRight)}</span>\` : ""}
                \${rollupHtml}
                \${(markerTag || penTag) ? \`<span class="node-ext-tags">\${markerTag}\${penTag}</span>\` : ""}
              </div>
              <div class="\${titleCls}">\${titleHtml}</div>
              \${n.subtitle ? \`<div class="lc-small-print node-sub">\${esc(n.subtitle)}</div>\` : ""}
            </div>
            <div class="lc-card-stub node-stub">
              <span class="lc-stub-notch top stub-notch stub-notch-top" aria-hidden="true"></span>
              <button xmlns="http://www.w3.org/1999/xhtml" type="button" class="lc-button lc-button-small node-open" data-kind="\${esc(n.kind)}" data-id="\${esc(n.id)}" title="Details" aria-label="\${esc("Details of " + n.title)}">Details</button>
              <div class="node-tags">
                \${telemetry}
                \${pills}
              </div>
              <span class="lc-stub-notch bot stub-notch stub-notch-bot" aria-hidden="true"></span>
            </div>
          </div>
        </div>
      </foreignObject>
    \`);
  }

  out.push("</g>");
  /* LAYER 4 — output port rivets seated cleanly on each parent card's right contour. */
  out.push('<g class="layer-ports">');
  for (const pt of parentPorts.values()) {
    const ptDim = pt.dim === 1 ? "dim-near is-dim-near" : pt.dim >= 2 ? "dim-far is-dim-far" : "";
    out.push(\`<circle class="lc-graph-port edge-port-dot \${pt.hi ? "hi is-active" : ""} \${ptDim}" data-port-from="\${esc(pt.from)}" cx="\${pt.x}" cy="\${pt.y}" r="3.4" />\`);
  }
  out.push("</g>");
  out.push("</g>");
  svg.innerHTML = out.join("");

  /* Measure exact intrinsic content height of every card in the browser so cards never
     clip text or stubs and never waste empty space below short text. */
  if (!isMeasuredPass && typeof window !== "undefined") {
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
    if (changed) { renderChainGraph(resetCam, true); return; }
  }

  /* Snapshot current node positions and slowly glide reorganized nodes from their
     previous coordinates (FLIP) instead of jumping abruptly. */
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
  prevNodePos = nextSnapshot;

  svg.querySelectorAll(".node-card").forEach(el => {
    const selectCard = () => {
      const clickedKey = el.dataset.key;
      const clickedKind = el.dataset.kind;
      const clickedId = el.dataset.id;
      const curPos = lastGraphModel && lastGraphModel.nodes.get(clickedKey);
      clickAnchorPos = curPos ? { key: clickedKey, x: curPos.x, y: curPos.y } : null;
      if (selectedNode && selectedNode.graphKey === clickedKey) {
        selectedNode = null;
      } else {
        selectedNode = { kind: clickedKind, id: clickedId, graphKey: clickedKey };
      }
      camFocusKey = clickedKey;
      renderDag();
      renderChainGraph(false);
      frameCameraOn(clickedKey, true);
    };
    el.addEventListener("click", (ev) => {
      if (camSuppressClick) return;
      ev.stopPropagation();
      selectCard();
    });
    // The card is a button for the keyboard as well: Enter and Space do what a click does.
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        ev.stopPropagation();
        selectCard();
      }
    });
    /* The camera follows the focus of the keyboard: the ring of a card must
       never be drawn outside the frame. A click leaves the canvas where it
       is — the reader has his finger on the card he wants. */
    el.addEventListener("focusin", () => { if (focusByKeyboard) focusNodeInView(el); });
  });

  /* The details of a card have their own button: it opens the window of the
     card and leaves the selection alone. Lighting a card up and looking into
     it are two acts, and the card carries a control for each of them. */
  svg.querySelectorAll(".node-open").forEach(btn => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      openEntityWindow(btn.dataset.kind, curSystem(), btn.dataset.id);
    });
  });
  if (typeof syncDetailButtonStates === "function") syncDetailButtonStates();

  syncStickyAncestors();
  if (resetCam) focusGraphStart();
  renderCamHud();
  /* The way back appears with the focus: the other nodes are hidden, and the
     reader needs one clear way to ask for them again. */
  const fullBtn = document.getElementById("fullGraphBtn");
  if (fullBtn) fullBtn.hidden = !graph.isFocused;
}
`
