/**
 * Algorithmic placement for floating detail windows: prefers full natural size
 * while avoiding the origin card, the camera HUD, and already-open windows.
 */
export const SCRIPT_WINDOW_PLACEMENT = `/**
 * Where the focus came from. The card that opened the window was replaced by
 * the re-render of the graph, so the card of today is looked up again by its
 * kind and its id. Without this the focus would be lost on the body when the
 * window closes, and the keyboard would start again at the top of the page.
 */
function windowOpener(spec) {
  const active = document.activeElement;
  if (active && active !== document.body && document.contains(active)) return active;
  if (!spec || !spec.kind || !spec.id) return null;
  try {
    return document.querySelector('#chainSvg .node-card[data-kind="' + spec.kind + '"][data-id="' + spec.id + '"]');
  } catch (err) {
    return null;
  }
}

/** Finds the visual origin card/element for a detail window so the popup never covers it. */
function resolveOriginRect(spec) {
  const candidates = [];
  if (spec && spec.anchorEl && document.contains(spec.anchorEl)) candidates.push(spec.anchorEl);
  if (spec && spec.kind && spec.id) {
    try {
      if (spec.kind === "PROJECT") {
        const drawer = document.getElementById("projectsDrawer");
        if (drawer && drawer.classList.contains("open")) {
          const plaque = document.querySelector('#dagSvg [data-sys="' + spec.id + '"]');
          if (plaque) candidates.push(plaque);
        }
      } else {
        const card = document.querySelector('#chainSvg .node-card[data-kind="' + spec.kind + '"][data-id="' + spec.id + '"]');
        if (card) candidates.push(card);
      }
    } catch (err) {
      // ignore selector escaping edge cases
    }
  }
  for (const el of candidates) {
    if (!el || typeof el.getBoundingClientRect !== "function") continue;
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) return r;
  }
  return null;
}

/** Algorithmically chooses the best available non-overlapping placement for a floating detail window,
    strongly preferring a side where the popup fits at its full natural size without clipping,
    avoiding the origin card, #camHud, and already-open windows. */
function placeDetailWindow(win, spec) {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const pad = 12;
  const gap = 12;
  const topBar = document.querySelector(".top-bar");
  const topFloor = (topBar && typeof topBar.getBoundingClientRect === "function"
    ? Math.ceil(topBar.getBoundingClientRect().bottom)
    : 0) + 10;
  const camHud = document.getElementById("camHud");
  const hudReserve = (camHud && !camHud.hidden && typeof camHud.getBoundingClientRect === "function")
    ? Math.max(0, Math.ceil(vh - camHud.getBoundingClientRect().top) + 10)
    : 0;
  const maxY = Math.max(topFloor + 180, vh - pad - hudReserve);
  const maxX = vw - pad;
  const fullAvailW = Math.max(260, maxX - pad);
  const fullAvailH = Math.max(180, maxY - topFloor);

  // Base desired width + generous ceiling so the popup uses open space to the right whenever available.
  const minWantW = win.kind === "PROJECT" ? 620 : 480;
  const maxRightW = win.kind === "PROJECT" ? 960 : 860;
  const wantW = Math.min(minWantW, fullAvailW);
  const measureHeightAt = (w) => {
    let h = Math.min(fullAvailH, 740);
    if (!win.el) return h;
    win.el.style.width = w + "px";
    win.el.classList.toggle("is-wide", w >= 660);
    win.el.style.maxHeight = fullAvailH + "px";
    const head = win.el.querySelector(".float-win-head");
    const tabs = win.el.querySelector(".float-win-tabs");
    const body = win.el.querySelector(".float-win-body");
    const headH = head ? Math.ceil(head.getBoundingClientRect().height) : 46;
    const tabsH = tabs ? Math.ceil(tabs.getBoundingClientRect().height) : 0;
    const bodyScrollH = body ? Math.ceil(body.scrollHeight) : 0;
    const naturalH = headH + tabsH + bodyScrollH + 8;
    if (naturalH > 80) h = Math.min(fullAvailH, naturalH);
    else if (typeof win.el.getBoundingClientRect === "function") {
      const mr = win.el.getBoundingClientRect();
      if (mr.height > 40) h = Math.min(fullAvailH, Math.ceil(mr.height));
    }
    return h;
  };
  const wantH = measureHeightAt(wantW);

  const origin = resolveOriginRect(spec);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const overlapArea = (ax, ay, aw, ah, bx, by, bw, bh) => {
    const ox = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
    const oy = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
    return ox * oy;
  };
  const existingRects = [...openWindows.values()]
    .filter(w => w && w.el && w.key !== win.key)
    .map(w => {
      const r = typeof w.el.getBoundingClientRect === "function" ? w.el.getBoundingClientRect() : null;
      return r && r.width > 10 ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: w.x, y: w.y, w: minWantW, h: 360 };
    });

  let chosen = null;
  if (origin) {
    const originCx = (origin.left + origin.right) / 2;
    const originCy = (origin.top + origin.bottom) / 2;

    const rawCandidates = [
      // Right of origin: preferred whenever open space is available, expanding to use it cleanly.
      {
        side: "right",
        pref: 520,
        availW: Math.floor(maxX - (origin.right + gap)),
        availH: fullAvailH,
        expand: true,
        place: (fw, fh) => ({
          x: Math.round(origin.right + gap),
          y: Math.round(clamp(origin.top, topFloor, maxY - fh)),
        }),
      },
      // Left of origin: full viewport height available
      {
        side: "left",
        pref: 350,
        availW: Math.floor((origin.left - gap) - pad),
        availH: fullAvailH,
        expand: true,
        place: (fw, fh) => ({
          x: Math.round(Math.max(pad, origin.left - gap - fw)),
          y: Math.round(clamp(origin.top, topFloor, maxY - fh)),
        }),
      },
      // Below origin: full viewport width available
      {
        side: "below",
        pref: 250,
        availW: fullAvailW,
        availH: Math.floor(maxY - (origin.bottom + gap)),
        expand: false,
        place: (fw, fh) => ({
          x: Math.round(clamp(origin.left, pad, maxX - fw)),
          y: Math.round(origin.bottom + gap),
        }),
      },
      // Above origin: full viewport width available
      {
        side: "above",
        pref: 150,
        availW: fullAvailW,
        availH: Math.floor((origin.top - gap) - topFloor),
        expand: false,
        place: (fw, fh) => ({
          x: Math.round(clamp(origin.left, pad, maxX - fw)),
          y: Math.round(Math.max(topFloor, origin.top - gap - fh)),
        }),
      },
    ];

    let bestScore = -Infinity;
    for (const c of rawCandidates) {
      if (c.availW < 220 || c.availH < 140) continue;
      // When placing on the right (or left) with room to spare, expand into the available space.
      const fitW = c.expand && c.availW >= wantW
        ? Math.min(maxRightW, c.availW)
        : Math.min(wantW, c.availW);
      const effH = fitW !== wantW ? measureHeightAt(fitW) : wantH;
      const fitH = Math.min(effH, c.availH);
      const pos = c.place(fitW, fitH);
      const fitsFullW = fitW >= wantW - 1;
      const fitsFullH = fitH >= effH - 1;
      const fitsFull = fitsFullW && fitsFullH;
      const areaRatio = (fitW * fitH) / Math.max(1, wantW * effH);
      const heightRatio = fitH / Math.max(1, effH);
      const widthRatio = fitW / Math.max(1, wantW);

      let winOverlap = 0;
      for (const er of existingRects) {
        winOverlap += overlapArea(pos.x, pos.y, fitW, fitH, er.x, er.y, er.w, er.h);
      }
      const overlapRatio = Math.min(1, winOverlap / Math.max(1, fitW * fitH));

      const cx = pos.x + fitW / 2;
      const cy = pos.y + fitH / 2;
      const dist = Math.hypot(cx - originCx, cy - originCy);

      const score =
        (fitsFull ? 1000000 : 0) +
        (fitsFullW ? 250000 : 0) +
        (c.side === "right" && fitW > wantW ? 60000 : 0) +
        areaRatio * 120000 +
        heightRatio * 40000 +
        widthRatio * 20000 -
        overlapRatio * 90000 +
        c.pref -
        dist * 0.15;

      if (score > bestScore) {
        bestScore = score;
        chosen = {
          x: pos.x,
          y: pos.y,
          wCap: fitW,
          hCap: Math.min(fullAvailH, c.availH),
        };
      }
    }
  }

  if (!chosen) {
    const fallbackW = Math.min(maxRightW, Math.max(wantW, Math.round(fullAvailW * 0.62)));
    const fallbackH = measureHeightAt(fallbackW);
    const offset = (openWindows.size % 5) * 28;
    chosen = {
      x: Math.round(clamp(Math.round((vw - fallbackW) / 2) + offset, pad, maxX - fallbackW)),
      y: Math.round(clamp(topFloor + 10 + offset, topFloor, Math.max(topFloor, maxY - fallbackH))),
      wCap: fallbackW,
      hCap: fullAvailH,
    };
  }

  win.x = chosen.x;
  win.y = chosen.y;
  if (win.el) {
    win.el.style.left = win.x + "px";
    win.el.style.top = win.y + "px";
    win.el.style.width = chosen.wCap + "px";
    win.el.classList.toggle("is-wide", chosen.wCap >= 660);
    win.el.style.maxHeight = chosen.hCap + "px";
  }
}
`
