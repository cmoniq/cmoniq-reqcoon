/**
 * Left-to-Right hierarchical subtree measurement and card placement for the top-down graph.
 */
export const SCRIPT_TOP_DOWN_LAYOUT = `function layoutTopDownGraph(ctx) {
  const { tiers, sysPresentTiers, visibleNodes, edges, childrenOf, parentOf, activeByTier, allTierCounts, dimTierOf, activeSet, isFocused } = ctx;
  const dims = {
    VIS: { w: 416, minH: 136 },
    PRQ: { w: 416, minH: 136 },
    EPI: { w: 404, minH: 136 },
    UC:  { w: 404, minH: 136 },
    SRQ: { w: 492, minH: 150 },
  };

  /** Estimates wrapped line count so full untruncated requirement text always fits cleanly. */
  function estimateWrappedLines(text, maxCharsPerLine) {
    const words = String(text || "").trim().split(/\\s+/).filter(Boolean);
    if (!words.length) return 1;
    let lines = 1, col = 0;
    for (const w of words) {
      const codePad = w.indexOf("\`") >= 0 ? 3 : 0;
      const len = w.length + codePad;
      if (col === 0) {
        lines += Math.max(0, Math.ceil(len / maxCharsPerLine) - 1);
        col = len % maxCharsPerLine || maxCharsPerLine;
      } else if (col + 1 + len <= maxCharsPerLine) {
        col += 1 + len;
      } else {
        lines += 1;
        lines += Math.max(0, Math.ceil(len / maxCharsPerLine) - 1);
        col = len % maxCharsPerLine || maxCharsPerLine;
      }
    }
    return lines;
  }

  for (const n of visibleNodes.values()) {
    const d = dims[n.tier] || dims.SRQ;
    n.w = d.w;
    const textColPx = n.w - 178;
    const charsPerLine = Math.max(22, Math.floor(textColPx / (n.tier === "SRQ" ? 8.8 : 9.4)));
    const lines = estimateWrappedLines(n.title, charsPerLine);
    const lineH = n.tier === "SRQ" ? 25.2 : 22.5;
    const chromeH = n.tier === "SRQ" ? 64 : 62;
    const estH = Math.max(d.minH, Math.ceil(chromeH + lines * lineH));
    const hasMeasured = typeof measuredCardHeights !== "undefined" && measuredCardHeights.has(n.key);
    n.h = hasMeasured ? Math.max(d.minH, measuredCardHeights.get(n.key)) : estH;
  }

  /* Left-to-Right hierarchical layout: PRQ -> EPI -> UC -> SRQ (1-col stack).
     Every parent sits top-aligned directly to the left of its own connected children. */
  const groups = [];
  const groupByKey = new Map();
  const placed = new Set();

  const COL_GAP_X = 68;
  const SRQ_GAP_Y = 20;
  const UC_PAD_X = 18, UC_PAD_TOP = 28, UC_PAD_BOT = 18;
  const UC_GAP_Y = 34, EPI_GAP_Y = 44, PRQ_GAP_Y = 56;
  const leftPad = 36;
  const isFiltersOpen = typeof filtersExpanded !== "undefined" && Boolean(filtersExpanded);
  const topPad = typeof canvasHeaderClearance === "function" ? canvasHeaderClearance(isFiltersOpen) : (isFiltersOpen ? 304 : 156);

  // Invariant column X slots for all tiers present in this system so toggling any tier
  // or filter chip NEVER shifts any column or tier switch horizontally.
  const presentTiers = (sysPresentTiers && sysPresentTiers.length)
    ? sysPresentTiers
    : tiers.filter(t => (allTierCounts && allTierCounts[t] > 0) || (activeByTier.get(t) || []).length > 0);
  const canonicalColX = {};
  const canonicalColW = {};
  let slotX = leftPad;
  const hasSrqSlot = presentTiers.indexOf("SRQ") >= 0;
  for (const t of presentTiers) {
    if (t === "UC" && hasSrqSlot && slotX > leftPad) slotX += UC_PAD_X;
    const colW = dims[t] ? dims[t].w : 404;
    canonicalColX[t] = slotX;
    canonicalColW[t] = colW;
    slotX += colW + COL_GAP_X;
  }
  const colXOf = (tier, fallbackX) => (typeof canonicalColX[tier] === "number" ? canonicalColX[tier] : fallbackX);

  function measureLeaf(key) {
    const n = visibleNodes.get(key);
    return { kind: "leaf", key, w: n.w, h: n.h, topPad: 0, botPad: 0 };
  }

  function placeLeaf(plan, originX, originY) {
    const n = visibleNodes.get(plan.key);
    n.x = colXOf(n.tier, originX);
    n.y = originY;
    placed.add(plan.key);
  }

  function measureUc(ucKey) {
    const uc = visibleNodes.get(ucKey);
    const srqKeys = (childrenOf.get(ucKey) || []).filter(k => visibleNodes.get(k)?.tier === "SRQ");
    if (!srqKeys.length) {
      return { kind: "uc", key: ucKey, srqKeys: [], w: uc.w, h: uc.h, topPad: 0, botPad: 0 };
    }
    const srqsW = srqKeys.reduce((acc, k) => Math.max(acc, visibleNodes.get(k).w), 0);
    const srqsH = srqKeys.reduce((acc, k) => acc + visibleNodes.get(k).h, 0) + Math.max(0, srqKeys.length - 1) * SRQ_GAP_Y;
    const innerW = uc.w + COL_GAP_X + srqsW;
    const innerH = Math.max(uc.h, srqsH);
    return {
      kind: "uc",
      key: ucKey,
      srqKeys,
      w: innerW + UC_PAD_X * 2,
      h: UC_PAD_TOP + innerH + UC_PAD_BOT,
      topPad: UC_PAD_TOP,
      botPad: UC_PAD_BOT,
    };
  }

  function placeUc(plan, originX, originY) {
    const uc = visibleNodes.get(plan.key);
    const ux = colXOf("UC", originX + (plan.srqKeys.length ? UC_PAD_X : 0));
    if (!plan.srqKeys.length) {
      uc.x = ux;
      uc.y = originY;
      placed.add(plan.key);
      return;
    }
    uc.x = ux;
    uc.y = originY + UC_PAD_TOP;
    placed.add(plan.key);

    const sx = colXOf("SRQ", uc.x + uc.w + COL_GAP_X);
    let sy = uc.y;
    let maxSrqRight = sx;
    for (const sk of plan.srqKeys) {
      const sn = visibleNodes.get(sk);
      sn.x = sx;
      sn.y = sy;
      placed.add(sk);
      if (sn.x + sn.w > maxSrqRight) maxSrqRight = sn.x + sn.w;
      sy += sn.h + SRQ_GAP_Y;
    }

    const gx = uc.x - UC_PAD_X;
    const g = {
      key: plan.key,
      kind: "uc",
      label: uc.id + " · " + plan.srqKeys.length + (plan.srqKeys.length === 1 ? " SRQ" : " SRQs"),
      x: gx,
      y: originY,
      w: (maxSrqRight + UC_PAD_X) - gx,
      h: plan.h,
    };
    groups.push(g);
    groupByKey.set(plan.key, g);
  }

  function measureChildPlan(key) {
    const n = visibleNodes.get(key);
    if (!n) return null;
    if (n.tier === "VIS") return measureVis(key);
    if (n.tier === "EPI") return measureEpic(key);
    if (n.tier === "UC") return measureUc(key);
    return measureLeaf(key);
  }

  function placeChildPlan(plan, x, y) {
    if (plan.kind === "vis") placeVis(plan, x, y);
    else if (plan.kind === "epi") placeEpic(plan, x, y);
    else if (plan.kind === "uc") placeUc(plan, x, y);
    else if (plan.kind === "prq") placePrq(plan, x, y);
    else placeLeaf(plan, x, y);
  }

  /* The vision tier: a vision statement stands to the left of the product requirements that name it. */
  function measureVis(visKey) {
    const vis = visibleNodes.get(visKey);
    const childPlans = (childrenOf.get(visKey) || []).map(measureChildPlan).filter(Boolean);
    const gapY = PRQ_GAP_Y;
    const kidsW = childPlans.reduce((acc, p) => Math.max(acc, p.w), 0);
    const kidsH = childPlans.reduce((acc, p) => acc + p.h, 0) + Math.max(0, childPlans.length - 1) * gapY;
    const topPad = childPlans.length && childPlans[0].topPad ? childPlans[0].topPad : 0;
    return { kind: "vis", key: visKey, childPlans, gapY, topPad, botPad: 0, w: vis.w + (childPlans.length ? COL_GAP_X + kidsW : 0), h: Math.max(vis.h + topPad, kidsH) };
  }

  function placeVis(plan, originX, originY) {
    const vis = visibleNodes.get(plan.key);
    vis.x = colXOf("VIS", originX);
    vis.y = originY + plan.topPad;
    placed.add(plan.key);
    let cy = originY;
    for (const cp of plan.childPlans) { placeChildPlan(cp, vis.x + vis.w + COL_GAP_X, cy); cy += cp.h + plan.gapY; }
  }

  function measureEpic(epiKey) {
    const epi = visibleNodes.get(epiKey);
    const childPlans = (childrenOf.get(epiKey) || []).map(measureChildPlan).filter(Boolean);
    const gapY = childPlans.some(p => p.kind === "uc" && p.srqKeys.length) ? UC_GAP_Y : SRQ_GAP_Y;
    const kidsW = childPlans.reduce((acc, p) => Math.max(acc, p.w), 0);
    const kidsH = childPlans.reduce((acc, p) => acc + p.h, 0) + Math.max(0, childPlans.length - 1) * gapY;
    const topPadIn = childPlans.length && childPlans[0].topPad ? childPlans[0].topPad : 0;
    const botPad = childPlans.length ? childPlans[childPlans.length - 1].botPad : 0;
    return {
      kind: "epi",
      key: epiKey,
      childPlans,
      gapY,
      topPad: topPadIn,
      botPad,
      w: epi.w + (childPlans.length ? COL_GAP_X + kidsW : 0),
      h: Math.max(epi.h + topPadIn, kidsH),
    };
  }

  function placeEpic(plan, originX, originY) {
    const epi = visibleNodes.get(plan.key);
    epi.x = colXOf("EPI", originX);
    epi.y = originY + plan.topPad;
    placed.add(plan.key);
    if (plan.childPlans.length) {
      const ux = epi.x + epi.w + COL_GAP_X;
      let uy = originY;
      for (const cp of plan.childPlans) {
        placeChildPlan(cp, ux, uy);
        uy += cp.h + plan.gapY;
      }
    }
    const g = {
      key: plan.key,
      kind: "epi",
      label: epi.id + " · " + plan.childPlans.length,
      x: epi.x,
      y: originY,
      w: plan.w,
      h: plan.h,
      botPad: plan.botPad,
    };
    groups.push(g);
    groupByKey.set(plan.key, g);
  }

  function measurePrq(prqKey) {
    const prq = visibleNodes.get(prqKey);
    const childPlans = (childrenOf.get(prqKey) || []).map(measureChildPlan).filter(Boolean);
    const gapY = childPlans.some(p => p.kind === "epi" || (p.kind === "uc" && p.srqKeys.length)) ? EPI_GAP_Y : SRQ_GAP_Y;
    const kidsW = childPlans.reduce((acc, p) => Math.max(acc, p.w), 0);
    const kidsH = childPlans.reduce((acc, p) => acc + p.h, 0) + Math.max(0, childPlans.length - 1) * gapY;
    const topPadIn = childPlans.length && childPlans[0].topPad ? childPlans[0].topPad : 0;
    const botPad = childPlans.length ? childPlans[childPlans.length - 1].botPad : 0;
    return {
      kind: "prq",
      key: prqKey,
      childPlans,
      gapY,
      topPad: topPadIn,
      botPad,
      w: prq.w + (childPlans.length ? COL_GAP_X + kidsW : 0),
      h: Math.max(prq.h + topPadIn, kidsH),
    };
  }

  function placePrq(plan, originX, originY) {
    const prq = visibleNodes.get(plan.key);
    prq.x = colXOf("PRQ", originX);
    prq.y = originY + plan.topPad;
    placed.add(plan.key);
    if (plan.childPlans.length) {
      const cx = prq.x + prq.w + COL_GAP_X;
      let cy = originY;
      for (const cp of plan.childPlans) {
        placeChildPlan(cp, cx, cy);
        cy += cp.h + plan.gapY;
      }
    }
    const g = {
      key: plan.key,
      kind: "prq",
      label: prq.id,
      x: prq.x,
      y: originY,
      w: plan.w,
      h: plan.h,
      botPad: plan.botPad,
    };
    groups.push(g);
    groupByKey.set(plan.key, g);
  }

  // Stack top-level visible roots vertically (each card always lands in its invariant column X).
  const rootPlans = [];
  for (const vis of activeByTier.get("VIS")) {
    if (!parentOf.has(vis.key)) rootPlans.push(measureVis(vis.key));
  }
  for (const prq of activeByTier.get("PRQ")) {
    if (!parentOf.has(prq.key)) rootPlans.push(measurePrq(prq.key));
  }
  for (const epi of activeByTier.get("EPI")) {
    if (!parentOf.has(epi.key)) rootPlans.push(measureEpic(epi.key));
  }
  for (const uc of activeByTier.get("UC")) {
    if (!parentOf.has(uc.key)) rootPlans.push(measureUc(uc.key));
  }
  for (const srq of activeByTier.get("SRQ")) {
    if (!parentOf.has(srq.key)) rootPlans.push(measureLeaf(srq.key));
  }

  // Keep the first row of cards vertically steady at topPad + UC_PAD_TOP whether SRQ plates exist or not.
  const firstTopShift = (rootPlans.length && !rootPlans[0].topPad) ? UC_PAD_TOP : 0;
  let cursorY = topPad + firstTopShift;
  let maxW = 880;
  const rootGapY = edges.length ? PRQ_GAP_Y : SRQ_GAP_Y;
  for (const rp of rootPlans) {
    placeChildPlan(rp, leftPad, cursorY);
    cursorY += rp.h + rootGapY;
    if (leftPad + rp.w > maxW) maxW = leftPad + rp.w;
  }
  for (const n of visibleNodes.values()) {
    if (n.x + n.w > maxW) maxW = n.x + n.w;
  }

  // Unattached / orphan nodes get their own quiet vertical column below roots.
  const leftovers = [];
  for (const [k, n] of visibleNodes.entries()) {
    if (!placed.has(k)) leftovers.push(n);
  }
  if (leftovers.length) {
    const gx = leftPad, gy = cursorY;
    let ly = gy + UC_PAD_TOP;
    let lw = 0;
    for (const n of leftovers) {
      n.x = gx + UC_PAD_X;
      n.y = ly;
      placed.add(n.key);
      ly += n.h + SRQ_GAP_Y;
      if (n.w > lw) lw = n.w;
    }
    const gw = lw + UC_PAD_X * 2;
    const gh = ly - gy - SRQ_GAP_Y + UC_PAD_BOT;
    groups.push({ key: "__orphans__", kind: "orphan", label: "UNATTACHED · " + leftovers.length, x: gx, y: gy, w: gw, h: gh });
    cursorY += gh + PRQ_GAP_Y;
    if (gx + gw > maxW) maxW = gx + gw;
  }

  const groupRank = { prq: 0, epi: 1, uc: 2, orphan: 2 };
  groups.sort((a, b) => (groupRank[a.kind] ?? 2) - (groupRank[b.kind] ?? 2));

  // Record base Y and vertical subtree lane bounds for every node so parent
  // ancestors can glide smoothly beside the active child without colliding with siblings.
  for (const n of visibleNodes.values()) {
    n.baseY = n.y;
    const g = groupByKey.get(n.key);
    n.laneMinY = n.baseY;
    const gBotPad = g && typeof g.botPad === "number" ? g.botPad : UC_PAD_BOT;
    n.laneMaxY = g ? Math.max(n.baseY, g.y + g.h - gBotPad - n.h) : n.baseY;
  }

  const totalW = Math.max(880, maxW + leftPad);
  const totalH = Math.max(420, cursorY + 72);
  const focusBox = { x: leftPad - 12, y: topPad - 12, w: totalW - leftPad * 2 + 24, h: totalH - topPad };

  // Build top-to-bottom ordered tier lists and continuous cross-level scroll sequence.
  const tierOrder = new Map(tiers.map(t => [t, []]));
  const linearOrder = [];
  for (const t of tiers) {
    const list = activeByTier.get(t).slice().sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const keys = list.map(n => n.key);
    tierOrder.set(t, keys);
    for (const k of keys) linearOrder.push(k);
  }

  const headerX = leftPad;
  const headerY = 0;
  const tierRowY = topPad - 44;
  const lastTier = presentTiers[presentTiers.length - 1];
  const headerMaxX = lastTier && typeof canonicalColX[lastTier] === "number"
    ? canonicalColX[lastTier] + (dims[lastTier] ? dims[lastTier].w : 404)
    : maxW;
  const topAnchorY = topPad + UC_PAD_TOP + 68;

  return {
    nodes: visibleNodes,
    edges,
    groups,
    groupByKey,
    childrenOf,
    parentOf,
    tierOrder,
    linearOrder,
    allTierCounts,
    tierColX: canonicalColX,
    tierColW: canonicalColW,
    headerX,
    headerY,
    headerMaxX,
    tierRowY,
    topAnchorY,
    dimTierOf,
    activeSet,
    focusBox,
    totalW,
    totalH,
    isFocused,
  };
}
`
