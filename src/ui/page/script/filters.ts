/**
 * The filters of the canvas: the alignment, the two kinds of review and the drafts.
 *
 * The filters decide which cards the canvas shows. They keep their own state,
 * because the reader expects them to stay where they were.
 */
export const SCRIPT_FILTERS = `const ALIGNMENT_FILTERS = [
  ["all", "All"],
  ["aligned", "Up to date"],
  ["stale", "Needs review"],
  ["unimplemented", "Planned"],
  ["drifted", "Broken"],
  ["orphan", "Unlinked"],
];
/* The requirement review: what the human and what the agent say about the
   requirement itself — the verdicts of both, apart. */
const REQUIREMENT_REVIEW_FILTERS = [
  ["all", "All"],
  ["unreviewed", "Unreviewed"],
  ["accepted", "Accepted"],
  ["disputed", "Disputed"],
  ["sound", "Sound"],
  ["flawed", "Flawed"],
  ["unavailable", "Unavailable"],
];
/* The alignment review: what the human and what the agent say about the
   fulfilment of the requirement. */
const ALIGNMENT_REVIEW_FILTERS = [
  ["all", "All"],
  ["unreviewed", "Unreviewed"],
  ["fulfilled", "Fulfilled"],
  ["violated", "Violated"],
  ["aligned", "Aligned"],
  ["drifted", "Drifted"],
  ["unavailable", "Unavailable"],
];

/**
 * The filter chips are built once and afterwards only restyled.
 *
 * Rebuilding them on every render would throw away the keyboard focus of the
 * chip the user has just pressed.
 */
const CHIP_TONE = {
  aligned: "chip-aligned", accepted: "chip-aligned", fulfilled: "chip-aligned", sound: "chip-aligned",
  stale: "chip-stale", unreviewed: "chip-stale",
  drifted: "chip-drifted", disputed: "chip-drifted", violated: "chip-drifted", flawed: "chip-drifted",
  unimplemented: "chip-unimplemented",
  orphan: "chip-orphan",
};

function countFacetMatches(overrides) {
  const sys = curSystem();
  const srqs = (sys && sys.srqs) || [];
  let n = 0;
  for (const s of srqs) {
    if (srqMatchesWith(s, overrides)) n++;
  }
  return n;
}

function renderFilterBar() {
  const bar = document.getElementById("filterBar");
  if (!bar) return;
  if (bar.childElementCount !== ALIGNMENT_FILTERS.length) {
    bar.innerHTML = ALIGNMENT_FILTERS.map(([k, lbl]) => \`<button type="button" class="lc-chip chip \${CHIP_TONE[k] || ""}" data-flt="\${k}" aria-pressed="false" aria-checked="false"><span class="lc-chip-track chip-track" aria-hidden="true"><span class="lc-chip-thumb chip-thumb"></span></span><span>\${lbl}</span><span class="lc-chip-count chip-count" data-flt-count="\${k}">0</span></button>\`).join("");
    bar.querySelectorAll("[data-flt]").forEach(b => b.addEventListener("click", () => {
      if (b.disabled) return;
      stateFilter = b.dataset.flt;
      selectedNode = null;
      renderAll(false);
    }));
  }
  bar.querySelectorAll("[data-flt]").forEach(b => {
    const k = b.dataset.flt;
    const on = stateFilter === k;
    const cnt = countFacetMatches({ stateFilter: k });
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.disabled = k !== "all" && !on && cnt === 0;
    const cntEl = b.querySelector("[data-flt-count]");
    if (cntEl) cntEl.textContent = String(cnt);
  });
}

/**
 * One group of filter chips for one kind of review.
 *
 * The chips are built once and afterwards only restyled: rebuilding them on
 * every render would throw away the keyboard focus of the chip the user has
 * just pressed.
 */
function renderReviewFilterGroup(barId, filters, active, facetKey, onPick) {
  const bar = document.getElementById(barId);
  if (!bar) return;
  if (bar.childElementCount !== filters.length) {
    bar.innerHTML = filters.map(([k, lbl]) => \`<button type="button" class="lc-chip chip \${CHIP_TONE[k] || ""}" data-rflt="\${k}" aria-pressed="false" aria-checked="false"><span class="lc-chip-track chip-track" aria-hidden="true"><span class="lc-chip-thumb chip-thumb"></span></span><span>\${lbl}</span><span class="lc-chip-count chip-count" data-rflt-count="\${k}">0</span></button>\`).join("");
    bar.querySelectorAll("[data-rflt]").forEach(b => b.addEventListener("click", () => {
      if (b.disabled) return;
      onPick(b.dataset.rflt);
      selectedNode = null;
      renderAll(false);
    }));
  }
  bar.querySelectorAll("[data-rflt]").forEach(b => {
    const k = b.dataset.rflt;
    const on = active === k;
    const cnt = countFacetMatches({ [facetKey]: k });
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.disabled = k !== "all" && !on && cnt === 0;
    const cntEl = b.querySelector("[data-rflt-count]");
    if (cntEl) cntEl.textContent = String(cnt);
  });
}

/* The group of the requirement review: it filters by the state of the
   requirement review, never by the state of the alignment review. */
function renderRequirementReviewFilterBar() {
  renderReviewFilterGroup("requirementReviewFilterBar", REQUIREMENT_REVIEW_FILTERS, requirementReviewFilter, "requirementReviewFilter", v => { requirementReviewFilter = v; });
}

/* The group of the alignment review. */
function renderAlignmentReviewFilterBar() {
  renderReviewFilterGroup("alignmentReviewFilterBar", ALIGNMENT_REVIEW_FILTERS, alignmentReviewFilter, "alignmentReviewFilter", v => { alignmentReviewFilter = v; });
}

/**
 * Whether a card matches a chip of the requirement review.
 *
 * Every chip names the verdict of one reviewer: the human verdicts for the
 * human, the agentic verdicts for the agent. "Unreviewed" is the state of
 * SRQ-REQ-071 — a requirement that neither the human nor the agent has looked
 * at — and "unavailable" says that the records could not be read.
 */
function requirementReviewMatches(filter, review) {
  if (filter === "all") return true;
  const state = review?.state ?? "unavailable";
  if (filter === "unreviewed" || filter === "unavailable") return state === filter;
  if (filter === "accepted" || filter === "disputed") return review?.human === filter;
  return review?.agentic === filter;
}

/** Whether a card matches a chip of the alignment review. */
function alignmentReviewMatches(filter, review) {
  if (filter === "all") return true;
  const state = review?.state ?? "unavailable";
  if (filter === "unreviewed" || filter === "unavailable") return state === filter;
  if (filter === "fulfilled" || filter === "violated") return review?.human === filter;
  return review?.agentic === filter;
}

/* How many filters differ from their default: the badge on the filters button. */
function activeFilterCount() {
  let n = 0;
  if (stateFilter !== "all") n++;
  if (requirementReviewFilter !== "all") n++;
  if (alignmentReviewFilter !== "all") n++;
  if (aiDraftOnly) n++;
  return n;
}

/* Whether the tree hides the branches that carry nothing: a filter narrows the
   view, and an empty branch says nothing in that case. */
function filtersActive() {
  return stateFilter !== "all" || requirementReviewFilter !== "all" || alignmentReviewFilter !== "all" || aiDraftOnly;
}

function renderFilterBadge() {
  const n = activeFilterCount();
  const badge = document.getElementById("filtersBadge");
  if (badge) {
    badge.textContent = String(n);
    badge.hidden = n === 0;
  }
  const toggleBtn = document.getElementById("filtersToggleBtn");
  const panel = document.getElementById("canvasFilters");
  if (toggleBtn) toggleBtn.setAttribute("aria-expanded", filtersExpanded ? "true" : "false");
  if (panel) panel.hidden = !filtersExpanded;
  const clear = document.getElementById("filtersClearBtn");
  if (clear) clear.hidden = n === 0;
  // The provenance filter carries its own faceted count and disables when 0 cards match.
  const ai = document.getElementById("aiDraftFilterBtn");
  if (ai) {
    const aiCnt = countFacetMatches({ aiDraftOnly: true });
    ai.setAttribute("aria-pressed", aiDraftOnly ? "true" : "false");
    ai.setAttribute("aria-checked", aiDraftOnly ? "true" : "false");
    ai.classList.toggle("active", aiDraftOnly);
    ai.disabled = !aiDraftOnly && aiCnt === 0;
    const cntEl = document.getElementById("aiDraftFilterCount");
    if (cntEl) cntEl.textContent = String(aiCnt);
  }
}

const TIER_FILTERS = [
  ["VIS", "Vision Statements", "Vision Statements (VIS)"],
  ["PRQ", "Product Intents", "Product Intents (PRQ)"],
  ["EPI", "Epics",           "Epics (EPI)"],
  ["UC",  "Use Cases",       "Use Cases (UC)"],
  ["SRQ", "Requirements",    "Requirements (SRQ)"],
];

function canvasHeaderClearance(isFiltersOpen) {
  const hdr = typeof document !== "undefined" ? document.getElementById("canvasHeader") : null;
  const measured = hdr ? hdr.offsetHeight : 0;
  const narrowReqflect = typeof window !== "undefined" && window.innerWidth <= 880 && Boolean(document.querySelector("reqflect-srq"));
  const baseMin = narrowReqflect ? 212 : 156;
  if (isFiltersOpen) return Math.max(296, measured + 68);
  return Math.max(baseMin, measured + 56);
}

/** Renders the active project's finalized wordmark lockup and active version badge above the canvas filters. */
function renderCanvasProjectLockup() {
  const host = document.getElementById("canvasProjectLockup");
  if (!host) return;
  const sys = curSystem();
  if (!sys) { host.innerHTML = ""; return; }
  const slug = resolveBrandSlug(sys.id);
  const verLabel = sys.systemVersion
    ? sys.systemVersion.configurationName
    : sys.release
      ? (sys.release.name ? sys.release.name + " · " : "") + sys.release.tag + " (" + sys.release.revision.slice(0, 7) + ")"
      : (report && report.versionConfigurationName) || "unversioned";
  if (host.dataset.lockupSlug === slug && host.dataset.lockupSys === sys.id && host.dataset.lockupVer === verLabel) return;
  host.dataset.lockupSlug = slug;
  host.dataset.lockupSys = sys.id;
  host.dataset.lockupVer = verLabel;
  const tpl = document.getElementById("lc-lockup-tpl-" + slug);
  if (tpl && tpl.content) {
    host.innerHTML = "";
    host.appendChild(tpl.content.cloneNode(true));
    const lockup = host.querySelector(".lc-lockup");
    if (lockup) {
      lockup.style.setProperty("--lc-size", "44px");
      lockup.style.setProperty("--lc-gap", "13px");
    }
  } else {
    const symId = "bm-" + slug;
    const markHtml = document.getElementById(symId)
      ? \`<svg class="lc-lockup__mark" viewBox="0 0 32 32" aria-hidden="true"><use href="#\${esc(symId)}"/></svg>\`
      : "";
    const label = systemDisplayName(sys);
    host.innerHTML = \`<span class="lc-lockup" style="--lc-size:44px;--lc-gap:13px;" aria-label="\${esc(label)}">\${markHtml}<span class="lc-lockup__word">\${esc(label)}</span></span>\`;
  }
  const badge = document.createElement("span");
  badge.className = "lc-meta-chip proj-meta-chip canvas-version-badge";
  badge.dataset.activeVersion = "true";
  badge.innerHTML = \`<strong>Version</strong><span>\${esc(verLabel)}</span>\`;
  host.appendChild(badge);
}

/** Renders centered architectural column headers (PRQ / EPI / UC / SRQ) directly above each column. */
function renderTierFilterBar() {
  const bar = document.getElementById("tierFilterBar");
  const hdr = document.getElementById("canvasHeader");
  if (hdr && lastGraphModel) {
    if (typeof lastGraphModel.headerX === "number") hdr.style.left = Math.round(lastGraphModel.headerX) + "px";
    if (typeof lastGraphModel.headerY === "number") hdr.style.top = Math.round(lastGraphModel.headerY) + "px";
  }
  if (!bar) return;
  if (lastGraphModel && typeof lastGraphModel.tierRowY === "number") {
    bar.style.top = Math.round(lastGraphModel.tierRowY) + "px";
  }
  const counts = (lastGraphModel && lastGraphModel.allTierCounts) || { VIS: 0, PRQ: 0, EPI: 0, UC: 0, SRQ: 0 };
  const present = TIER_FILTERS.filter(([t]) => (counts[t] || 0) > 0);
  bar.hidden = present.length === 0;
  if (present.length === 0) {
    bar.dataset.tierSig = "";
    bar.innerHTML = "";
    return;
  }

  const keySig = present.map(([t]) => t).join(",");
  if (bar.dataset.tierSig !== keySig) {
    bar.dataset.tierSig = keySig;
    bar.innerHTML = present.map(([t, name, title]) =>
      \`<button type="button" class="lc-column-head tier-col-head tier-\${t.toLowerCase()}" data-kind="\${t.toLowerCase()}" data-tier-flt="\${t}" aria-pressed="true" title="Show or hide all \${esc(title)}"><span class="lc-column-code tch-code">\${t}</span><span class="lc-column-name tch-name">\${esc(name)}</span><span class="lc-count tch-count" data-tier-count="\${t}">0</span></button>\`
    ).join("");
    bar.querySelectorAll("[data-tier-flt]").forEach(btn => btn.addEventListener("click", () => {
      const tier = btn.dataset.tierFlt;
      const curCounts = (lastGraphModel && lastGraphModel.allTierCounts) || {};
      const activePresent = TIER_FILTERS.filter(([t]) => (curCounts[t] || 0) > 0 && visibleTiers[t] !== false);
      if (visibleTiers[tier] !== false && activePresent.length <= 1) {
        toast("Keep at least one level visible.");
        return;
      }
      const nextOn = visibleTiers[tier] === false;
      visibleTiers[tier] = nextOn;
      // If hiding the tier of the active card, step focus up to its nearest still-visible ancestor.
      if (!nextOn && lastGraphModel && camFocusKey && lastGraphModel.nodes.has(camFocusKey)) {
        let cur = camFocusKey;
        const guard = new Set();
        while (cur && !guard.has(cur)) {
          guard.add(cur);
          const cn = lastGraphModel.nodes.get(cur);
          if (cn && visibleTiers[cn.tier] !== false) break;
          cur = lastGraphModel.parentOf ? lastGraphModel.parentOf.get(cur) : null;
        }
        camFocusKey = cur || null;
      }
      if (!nextOn && selectedNode && selectedNode.kind === tier) selectedNode = null;
      renderAll(false);
    }));
  }

  const hasAnyActive = present.some(([t]) => visibleTiers[t] !== false);
  const colX = (lastGraphModel && lastGraphModel.tierColX) || {};
  const colW = (lastGraphModel && lastGraphModel.tierColW) || {};
  bar.querySelectorAll("[data-tier-flt]").forEach(btn => {
    const t = btn.dataset.tierFlt;
    const on = !hasAnyActive || visibleTiers[t] !== false;
    btn.classList.toggle("active", on);
    btn.classList.toggle("is-hidden-tier", !on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    if (typeof colX[t] === "number") {
      const w = typeof colW[t] === "number" ? colW[t] : 404;
      btn.style.left = Math.round(colX[t] + w / 2) + "px";
    }
    const cntEl = btn.querySelector("[data-tier-count]");
    if (cntEl) cntEl.textContent = String(counts[t] || 0);
  });
}

/* The filters popover: one panel, opened and closed from the one button. */
function setFiltersOpen(open, restoreFocus) {
  const pop = document.getElementById("filtersPopover");
  const btn = document.getElementById("filtersBtn");
  if (!pop || !btn) return;
  pop.hidden = !open;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  if (!open && restoreFocus) btn.focus();
}

/* ==========================================================================
   THE THEME — the OS decides until the user decides.
   The manual choice is stored, so it survives a reload and beats the OS.
   ========================================================================== */
`
