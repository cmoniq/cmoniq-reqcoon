/**
 * The top-down graph: hierarchical subtree grouping and the Guided Depth-Step Camera.
 *
 * Every parent sits directly above its own connected children (PRQ -> EPI -> UC -> SRQ),
 * with each UC framing its specific connected SRQs in a distinct visual cluster plate.
 * The camera carries a place and no scale: wheel scrolling animates step-by-step through
 * the hierarchy in Guided mode (or pans freely when toggled / with Shift), accompanied by
 * breadcrumb, sibling stepper, keyboard arrows, and Next Issue jump controls.
 */
export const SCRIPT_TOP_DOWN_GRAPH = `function srqMatchesWith(s, ov) {
  const sf = ov && "stateFilter" in ov ? ov.stateFilter : stateFilter;
  const rf = ov && "requirementReviewFilter" in ov ? ov.requirementReviewFilter : requirementReviewFilter;
  const af = ov && "alignmentReviewFilter" in ov ? ov.alignmentReviewFilter : alignmentReviewFilter;
  const ai = ov && "aiDraftOnly" in ov ? ov.aiDraftOnly : aiDraftOnly;
  if (sf === "aligned" && s.alignmentState !== "aligned") return false;
  if (sf === "stale" && s.alignmentState !== "stale") return false;
  if (sf === "drifted" && s.alignmentState !== "drifted" && !s.unalignedChangeIncident) return false;
  if (sf === "unimplemented" && s.alignmentState !== "unimplemented") return false;
  if (sf === "orphan" && s.alignmentState !== "orphan") return false;
  if (ai && !s.isAiDraft) return false;
  if (!requirementReviewMatches(rf, s.requirementReview)) return false;
  if (!alignmentReviewMatches(af, s.alignmentReview)) return false;
  return true;
}

function srqMatches(s) {
  return srqMatchesWith(s, null);
}

/**
 * Hierarchically grouped Left-to-Right Graph with 2-tier transparency focus:
 * - Unfocused: every PRQ branch flows cleanly Left -> Right (PRQ -> EPI -> UC -> SRQ).
 * - Focused (node selected):
 *   1) All sibling/other requirement cards stay visible (never hidden) so spatial
 *      structure remains intact.
 *   2) Active lineage (selected + ancestors + descendants) stays at full opacity (tier 0).
 *   3) Children of the same parent dim gently (tier 1: dim-near).
 *   4) Other parents and children of other parents dim further (tier 2: dim-far).
 */
function buildTopDownGraph(sys) {
  const tiers = ["VIS", "PRQ", "EPI", "UC", "SRQ"];
  const allNodes = new Map();
  const allEdges = [];
  const seenEdges = new Set();

  function addNode(tier, key, kind, id, title, subtitle, state, extra = {}) {
    if (allNodes.has(key)) return allNodes.get(key);
    const n = { tier, key, kind, id, title, subtitle, state, ...extra };
    allNodes.set(key, n);
    return n;
  }
  function addEdge(fromKey, toKey, style = "chain") {
    const ek = fromKey + "->" + toKey;
    if (seenEdges.has(ek)) return;
    seenEdges.add(ek);
    allEdges.push({ from: fromKey, to: toKey, style });
  }

  const placedUcs = new Set();

  /* The vision tier: the vision statements of the project, above the product
     requirements that name them. */
  for (const vis of sys.visions || []) {
    addNode("VIS", "VIS:" + vis.id, "VIS", vis.id, vis.title, vis.verifiedDate ? "verified " + vis.verifiedDate : "", vis.rollup.state, {
      footRight: \`\${vis.prqs.length} intents\`,
      rollup: vis.rollup,
    });
  }

  for (const prq of sys.prqs || []) {
    const prqKey = "PRQ:" + prq.id;
    let prqAdded = false;
    const ensurePrq = () => {
      if (!prqAdded) {
        addNode("PRQ", prqKey, "PRQ", prq.id, prq.title, "", prq.rollup.state, {
          footRight: \`\${prq.rollup.total} reqs\`,
          rollup: prq.rollup,
        });
        prqAdded = true;
      }
    };

    /* The upward link: the vision statements this product requirement names. The
       product requirement joins them when it is on the canvas — a vision statement
       without its product requirements says nothing. */
    const visionKeys = (prq.visions || []).map((id) => "VIS:" + id).filter((key) => allNodes.has(key));
    const joinVision = () => {
      if (!prqAdded && filtersActive()) return;
      ensurePrq();
      for (const visKey of visionKeys) addEdge(visKey, prqKey, "chain");
    };

    const processUc = (uc, parentKey) => {
      const srqs = uc.srqs.filter(srqMatches);
      if ((filtersActive()) && srqs.length === 0) return false;
      const ucKey = "UC:" + uc.id;
      addNode("UC", ucKey, "UC", uc.id, uc.title, "", uc.rollup.state, {
        footRight: \`\${uc.rollup.total} reqs\`,
        rollup: uc.rollup,
      });
      if (parentKey) addEdge(parentKey, ucKey, "chain");
      placedUcs.add(uc.id);

      for (const s of srqs) {
        const srqKey = "SRQ:" + s.id;
        const fileCount = s.impl.length + s.tests.length + s.docs.length;
        addNode("SRQ", srqKey, "SRQ", s.id, srqCardTitle(s.requirement), "", s.alignmentState, {
          footRight: fileCount ? \`\${fileCount} file\${fileCount === 1 ? "" : "s"}\` : "",
          incident: s.unalignedChangeIncident,
          testFailed: s.testStatus === "failed",
        });
        addEdge(ucKey, srqKey, "chain");
      }
      return true;
    };

    for (const epi of prq.epics || []) {
      const matchingUcs = (epi.ucs || []).filter(uc => !filtersActive() || uc.srqs.some(srqMatches));
      const baseEpiKey = "EPI:" + epi.id;
      const hasNewUcs = matchingUcs.some(uc => !placedUcs.has(uc.id));
      // When multiple PRQs share one Epic ID (e.g., EPI-HRN-001) with disjoint UCs per PRQ,
      // scope a branch epic node to this PRQ so every PRQ displays its own requirements beside it.
      const epiKey = (allNodes.has(baseEpiKey) && hasNewUcs) ? (baseEpiKey + "@" + prq.id) : baseEpiKey;
      const branchSrqCount = matchingUcs.reduce((sum, uc) => sum + uc.srqs.filter(srqMatches).length, 0);
      let anyUc = false;
      for (const uc of matchingUcs) {
        ensurePrq();
        if (!allNodes.has(epiKey)) {
          addNode("EPI", epiKey, "EPI", epi.id, epi.title, "", epi.rollup.state, {
            footRight: \`\${epiKey === baseEpiKey ? epi.rollup.total : branchSrqCount} reqs\`,
            rollup: epi.rollup,
          });
        }
        addEdge(prqKey, epiKey, "chain");
        processUc(uc, epiKey);
        anyUc = true;
      }
      if (!anyUc && stateFilter === "all") {
        ensurePrq();
        if (!allNodes.has(epiKey)) {
          addNode("EPI", epiKey, "EPI", epi.id, epi.title, "", epi.rollup.state, { footRight: "0 reqs", rollup: epi.rollup });
        }
        addEdge(prqKey, epiKey, "chain");
      }
    }
    for (const uc of prq.directUcs || []) {
      const srqs = uc.srqs.filter(srqMatches);
      if ((filtersActive()) && srqs.length === 0) continue;
      ensurePrq();
      processUc(uc, prqKey);
    }
    joinVision();
  }

  for (const uc of sys.unattachedUcs || []) {
    const srqs = uc.srqs.filter(srqMatches);
    if ((filtersActive()) && srqs.length === 0) continue;
    const ucKey = "UC:" + uc.id;
    addNode("UC", ucKey, "UC", uc.id, uc.title, "", uc.rollup.state, {
      footRight: \`\${uc.rollup.total} reqs\`,
      rollup: uc.rollup,
    });
    for (const s of srqs) {
      const srqKey = "SRQ:" + s.id;
      const fileCount = s.impl.length + s.tests.length + s.docs.length;
      addNode("SRQ", srqKey, "SRQ", s.id, srqCardTitle(s.requirement), "", s.alignmentState, {
        footRight: fileCount ? \`\${fileCount} file\${fileCount === 1 ? "" : "s"}\` : "",
        incident: s.unalignedChangeIncident,
        testFailed: s.testStatus === "failed",
      });
      addEdge(ucKey, srqKey, "chain");
    }
  }

  const allTierCounts = { VIS: 0, PRQ: 0, EPI: 0, UC: 0, SRQ: 0 };
  for (const n of allNodes.values()) {
    if (Object.prototype.hasOwnProperty.call(allTierCounts, n.tier)) allTierCounts[n.tier]++;
  }
  const hasVisibleTier = tiers.some(t => (typeof visibleTiers === "undefined" || visibleTiers[t] !== false) && allTierCounts[t] > 0);
  const tierAllowed = (t) => !hasVisibleTier || typeof visibleTiers === "undefined" || visibleTiers[t] !== false;

  const visibleNodes = new Map();
  const activeByTier = new Map(tiers.map(t => [t, []]));

  for (const [k, n] of allNodes.entries()) {
    if (!tierAllowed(n.tier)) continue;
    visibleNodes.set(k, n);
    activeByTier.get(n.tier).push(n);
  }

  // Bridge edges cleanly across any hidden intermediate tiers (e.g. PRQ -> [EPI hidden] -> UC).
  const rawKids = new Map();
  for (const e of allEdges) {
    if (!rawKids.has(e.from)) rawKids.set(e.from, []);
    rawKids.get(e.from).push(e);
  }
  const edges = [];
  const bridgedSeen = new Set();
  for (const startKey of visibleNodes.keys()) {
    const queue = (rawKids.get(startKey) || []).map(e => ({ key: e.to, style: e.style }));
    const visited = new Set([startKey]);
    while (queue.length) {
      const cur = queue.shift();
      if (visited.has(cur.key)) continue;
      visited.add(cur.key);
      if (visibleNodes.has(cur.key)) {
        const ek = startKey + "->" + cur.key;
        if (!bridgedSeen.has(ek)) {
          bridgedSeen.add(ek);
          edges.push({ from: startKey, to: cur.key, style: cur.style });
        }
      } else {
        for (const nxt of rawKids.get(cur.key) || []) queue.push({ key: nxt.to, style: cur.style });
      }
    }
  }

  // Build structural parent -> children ownership maps for visible nodes.
  const childrenOf = new Map();
  const parentOf = new Map();
  for (const k of visibleNodes.keys()) childrenOf.set(k, []);
  for (const e of edges) {
    if (!parentOf.has(e.to)) {
      parentOf.set(e.to, e.from);
      childrenOf.get(e.from).push(e.to);
    }
  }

  // Compute active lineage over the currently visible edges when a node is selected.
  const activeKey = selectedNode ? selectedNode.graphKey : null;
  let activeSet = null;
  if (activeKey && visibleNodes.has(activeKey)) {
    activeSet = new Set([activeKey]);
    const walk = (dir) => {
      const q = [activeKey];
      while (q.length) {
        const cur = q.shift();
        for (const e of edges) {
          const next = dir === "down" ? (e.from === cur ? e.to : null) : (e.to === cur ? e.from : null);
          if (next && !activeSet.has(next)) { activeSet.add(next); q.push(next); }
        }
      }
    };
    walk("up");
    walk("down");
  }
  const isFocused = Boolean(activeSet);

  /* Two-tier transparency map when a node is selected:
     0 = active lineage (selected node, its ancestors, and its descendants)
     1 = children of the same parent (slightly transparent)
     2 = other parents and children of other parents (more transparent) */
  const dimTierOf = new Map();
  const activeParent = isFocused ? (parentOf.get(activeKey) || null) : null;
  for (const k of visibleNodes.keys()) {
    if (!isFocused || activeSet.has(k)) {
      dimTierOf.set(k, 0);
    } else if (activeParent && parentOf.get(k) === activeParent) {
      dimTierOf.set(k, 1);
    } else {
      dimTierOf.set(k, 2);
    }
  }

  const sysPresentTiers = [];
  const hasVision = (sys.visions || []).length > 0;
  const hasPrq = (sys.prqs || []).length > 0;
  const hasEpi = (sys.prqs || []).some(p => (p.epics || []).length > 0);
  const hasUc = (sys.unattachedUcs || []).length > 0 || (sys.prqs || []).some(p => (p.directUcs || []).length > 0 || (p.epics || []).some(e => (e.ucs || []).length > 0));
  const hasSrq = (sys.srqs || []).length > 0;
  if (hasVision) sysPresentTiers.push("VIS");
  if (hasPrq) sysPresentTiers.push("PRQ");
  if (hasEpi) sysPresentTiers.push("EPI");
  if (hasUc) sysPresentTiers.push("UC");
  if (hasSrq) sysPresentTiers.push("SRQ");

  return layoutTopDownGraph({
    tiers,
    sysPresentTiers,
    visibleNodes,
    edges,
    childrenOf,
    parentOf,
    activeByTier,
    allTierCounts,
    dimTierOf,
    activeSet,
    isFocused,
  });
}
`
