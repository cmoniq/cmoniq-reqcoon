/**
 * Camera spatial scroll-indicator overlay and docked bottom Camera HUD bezel.
 */
export const SCRIPT_CAMERA_HUD = `function renderCamOverlay() {
  const overlay = document.getElementById("camOverlay");
  const vp = document.getElementById("graphViewport");
  if (!overlay || !vp) return;
  const model = lastGraphModel;
  const anchorKey = defaultCameraAnchor(model);
  const r = vp.getBoundingClientRect();
  if (camMode !== "guided" || !model || !anchorKey || !model.nodes.has(anchorKey) || r.width < 120 || r.height < 120) {
    overlay.innerHTML = "";
    overlay.hidden = true;
    return;
  }
  overlay.hidden = false;

  const W = Math.round(r.width);
  const H = Math.round(r.height);
  overlay.setAttribute("viewBox", \`0 0 \${W} \${H}\`);

  const cur = model.nodes.get(anchorKey);
  const nb = scrollNeighborsFor(model, anchorKey);
  const sc = cam.scale || 1;
  const cardLeft = cam.x + cur.x * sc;
  const cardTop = cam.y + cur.y * sc;
  const cardW = cur.w * sc;
  const cardH = cur.h * sc;
  const ax = cardLeft + cardW / 2;
  const ay = cardTop + cardH / 2;

  const padX = 36;
  const padTop = 76; // clear the 28px Projects pull-tab
  const padBot = 92; // clear the bottom Camera HUD

  // Project each scroll helper right outside the currently active card's own perimeter
  // along the direction toward the target card, clamped safely inside the visible frame.
  const projectAroundCard = (dx, dy, orbitPad) => {
    const adx = Math.abs(dx) || 0.0001;
    const ady = Math.abs(dy) || 0.0001;
    const rx = cardW / 2 + orbitPad;
    const ry = cardH / 2 + orbitPad;
    const t = Math.min(rx / adx, ry / ady);
    return {
      x: Math.max(padX, Math.min(W - padX, ax + dx * t)),
      y: Math.max(padTop, Math.min(H - padBot, ay + dy * t)),
    };
  };

  const items = [];
  const collect = (info, scrollDir) => {
    if (!info || !info.node) return;
    const tn = info.node;
    const tx = cam.x + (tn.x + tn.w / 2) * sc;
    const ty = cam.y + (tn.y + tn.h / 2) * sc;
    const dx = tx - ax;
    const dy = ty - ay;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const deg = (Math.atan2(uy, ux) * 180) / Math.PI;
    const isJump = Boolean(info.crossTier || info.crossParent || Math.abs(dx) >= 140 * sc || dist >= 460 * sc);
    const orbitPad = isJump ? 34 : 28;
    const pt = projectAroundCard(ux, uy, orbitPad);
    items.push({ info, scrollDir, ux, uy, deg, isJump, x: pt.x, y: pt.y });
  };

  collect(nb.prev, "up");
  collect(nb.next, "down");

  // If up and down guides project onto nearly the same spot around the card, nudge cleanly apart.
  if (items.length === 2) {
    const sep = Math.hypot(items[0].x - items[1].x, items[0].y - items[1].y);
    if (sep < 54) {
      const tx = -items[0].uy, ty = items[0].ux;
      items[0].x = Math.max(padX, Math.min(W - padX, items[0].x - tx * 28));
      items[0].y = Math.max(padTop, Math.min(H - padBot, items[0].y - ty * 28));
      items[1].x = Math.max(padX, Math.min(W - padX, items[1].x + tx * 28));
      items[1].y = Math.max(padTop, Math.min(H - padBot, items[1].y + ty * 28));
    }
  }

  const parts = [];
  for (const it of items) {
    const radius = it.isJump ? 15.5 : 13.5;
    const cls = ["lc-direction-puck", "cam-dir-guide", it.scrollDir === "down" ? "dir-down is-next" : "dir-up", it.isJump ? "is-jump" : ""].filter(Boolean).join(" ");
    const tip = (it.scrollDir === "down" ? "Scroll down" : "Scroll up") + (it.isJump ? " (jump)" : "");
    // Short trajectory vector ray extending outward ahead of the jump chevrons (never over card text).
    const ray = it.isJump
      ? \`<line class="lc-puck-sign cam-dir-ray" stroke-dasharray="4 3" opacity="0.6" x1="\${(it.x + it.ux * (radius + 18)).toFixed(1)}" y1="\${(it.y + it.uy * (radius + 18)).toFixed(1)}" x2="\${(it.x + it.ux * (radius + 44)).toFixed(1)}" y2="\${(it.y + it.uy * (radius + 44)).toFixed(1)}" />\`
      : "";
    // Leading directional chevron(s) pointing at exact screen-space vector angle.
    const chevrons = it.isJump
      ? \`<g class="cam-dir-chevrons" transform="rotate(\${it.deg.toFixed(1)})">
           <path class="lc-puck-sign cam-dir-chev" d="M \${radius + 3} -6.5 L \${radius + 9.5} 0 L \${radius + 3} 6.5" />
           <path class="lc-puck-sign cam-dir-chev cam-dir-chev-2" opacity="0.68" d="M \${radius + 9.5} -6.5 L \${radius + 16} 0 L \${radius + 9.5} 6.5" />
         </g>\`
      : \`<g class="cam-dir-chevrons" transform="rotate(\${it.deg.toFixed(1)})">
           <path class="lc-puck-sign cam-dir-chev" d="M \${radius + 2.5} -5.5 L \${radius + 8.5} 0 L \${radius + 2.5} 5.5" />
         </g>\`;
    // Upright miniature scroll-wheel icon inside the puck: top-arrow = scroll up, bottom-arrow = scroll down.
    const wheelIcon = it.scrollDir === "down"
      ? \`<g class="cam-wheel-ico" aria-hidden="true">
           <rect class="lc-puck-sign cam-wheel-body" x="-5" y="-7.5" width="10" height="15" rx="5" />
           <line class="lc-puck-sign cam-wheel-tick" x1="0" y1="-2.5" x2="0" y2="3.2" />
           <path class="lc-puck-sign cam-wheel-tip" d="M -2.6 1.2 L 0 4.2 L 2.6 1.2" />
         </g>\`
      : \`<g class="cam-wheel-ico" aria-hidden="true">
           <rect class="lc-puck-sign cam-wheel-body" x="-5" y="-7.5" width="10" height="15" rx="5" />
           <line class="lc-puck-sign cam-wheel-tick" x1="0" y1="2.5" x2="0" y2="-3.2" />
           <path class="lc-puck-sign cam-wheel-tip" d="M -2.6 -1.2 L 0 -4.2 L 2.6 -1.2" />
         </g>\`;

    parts.push(\`
      <g class="\${cls}" data-cam-target="\${esc(it.info.key)}" data-cam-dir="\${it.info.nextEdgeDir || ""}" role="button" tabindex="0" aria-label="\${esc(tip)}">
        <title>\${esc(tip)}</title>
        \${ray}
        <g transform="translate(\${it.x.toFixed(1)},\${it.y.toFixed(1)})">
          \${it.isJump ? \`<circle class="lc-puck-halo cam-dir-halo" r="\${radius + 4}" />\` : ""}
          <circle class="lc-puck-face cam-dir-puck" r="\${radius}" />
          \${chevrons}
          \${wheelIcon}
        </g>
      </g>
    \`);
  }

  overlay.innerHTML = parts.join("");
  overlay.querySelectorAll("[data-cam-target]").forEach(el => {
    const go = (ev) => {
      ev.stopPropagation();
      const nextDir = Number(el.dataset.camDir);
      if (nextDir === 1 || nextDir === -1) camEdgeDir = nextDir;
      const target = el.dataset.camTarget;
      if (target) frameCameraOn(target, true);
    };
    el.addEventListener("click", go);
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        go(ev);
      }
    });
  });
}

/** Renders the floating Camera HUD (breadcrumb trail, sibling index, Next Issue badge, scroll mode). */
function renderCamHud() {
  const hud = document.getElementById("camHud");
  if (!hud) return;
  const model = lastGraphModel;
  if (!model || !model.nodes.size) { hud.hidden = true; renderCamOverlay(); return; }
  hud.hidden = false;

  const anchorKey = defaultCameraAnchor(model);
  camFocusKey = anchorKey;
  const bcEl = document.getElementById("camBreadcrumb");
  if (bcEl) {
    const path = breadcrumbPathFor(model, anchorKey);
    bcEl.innerHTML = path.map((n, i) => {
      const isLast = i === path.length - 1;
      return (i > 0 ? '<span class="lc-crumb-sep cam-crumb-sep" aria-hidden="true">/</span>' : '')
        + \`<button type="button" class="lc-crumb cam-crumb \${isLast ? "active is-active" : ""}" data-cam-key="\${esc(n.key)}" title="\${esc(n.title)}">\${esc(n.id)}</button>\`;
    }).join("");
    bcEl.querySelectorAll("[data-cam-key]").forEach(btn => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        frameCameraOn(btn.dataset.camKey, true);
      });
    });
  }

  const curNode = anchorKey ? model.nodes.get(anchorKey) : null;
  const peers = curNode ? (model.tierOrder.get(curNode.tier) || []) : [];
  const peerIdx = curNode ? peers.indexOf(anchorKey) : -1;
  const posEl = document.getElementById("camSiblingPos");
  if (posEl) posEl.textContent = peers.length ? \`\${peerIdx + 1}/\${peers.length}\` : "—";

  const nb = scrollNeighborsFor(model, anchorKey);
  const upBtn = document.getElementById("camUpBtn");
  const downBtn = document.getElementById("camDownBtn");
  if (upBtn) upBtn.disabled = !anchorKey || !model.parentOf.has(anchorKey);
  if (downBtn) downBtn.disabled = !anchorKey || ((model.childrenOf.get(anchorKey) || []).length === 0 && !nb.next);

  renderCamOverlay();

  const issues = collectCameraIssues(model);
  const brokenCount = issues.filter(i => i.rank === 0).length;
  const issueBtn = document.getElementById("camNextIssueBtn");
  if (issueBtn) {
    issueBtn.classList.remove("warn", "clean");
    if (issues.length === 0) {
      issueBtn.textContent = "All clear";
      issueBtn.classList.add("clean");
      issueBtn.disabled = true;
    } else if (brokenCount > 0) {
      issueBtn.innerHTML = \`<span>Next issue (\${issues.length})</span><kbd class="lc-kbd">N</kbd>\`;
      issueBtn.disabled = false;
    } else {
      issueBtn.innerHTML = \`<span>Next review (\${issues.length})</span><kbd class="lc-kbd">N</kbd>\`;
      issueBtn.classList.add("warn");
      issueBtn.disabled = false;
    }
  }

  const modeBtn = document.getElementById("camModeBtn");
  if (modeBtn) {
    const guided = camMode === "guided";
    modeBtn.setAttribute("aria-pressed", guided ? "true" : "false");
    modeBtn.textContent = guided ? "Guided scroll" : "Free scroll";
  }
}

/**
 * The camera follows the focus. The graph is a camera and not a scroll area,
 * so a card that the keyboard reaches outside the frame would show its focus
 * ring nowhere. The canvas pans by the distance that brings the card back.
 */
`
