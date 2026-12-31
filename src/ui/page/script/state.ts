/**
 * The state of the page: the selection, the view, the camera, the drawer.
 *
 * The script begins with what the page knows and how it reads itself: the
 * labels of the states, the glyphs and the small helpers of the markup.
 */
export const SCRIPT_STATE = `let selectedSystemId = report.systems[0]?.id || null;
let selectedNode = null; // null or { kind, id, graphKey }
let stateFilter = "all";
/* The two kinds of review get a filter each: the reader filters by the kind of
   review, never by a mixture of the two. */
let requirementReviewFilter = "all";
let alignmentReviewFilter = "all";
let aiDraftOnly = false;
let filtersExpanded = false;
const ALL_TIERS = ["VIS", "PRQ", "EPI", "UC", "SRQ"];
let visibleTiers = { VIS: true, PRQ: true, EPI: true, UC: true, SRQ: true };

/* The canvas camera carries position and Ctrl+scroll zoom scale, always clamped
   within the visible nodes' boundary so the user never scrolls into empty void. */
let cam = { x: 24, y: 16, scale: 1 };
const CAM_MIN_SCALE = 0.35;
const CAM_MAX_SCALE = 2.2;
let camSuppressClick = false;
/* Guided Depth-Step Camera state: tracks the active anchor node in the grouped
   hierarchy, the scroll mode ("guided" steps PRQ -> EPI -> UC -> SRQ; "free"
   scrolls pixel-by-pixel), the running rAF animation, and the issue cursor. */
let camFocusKey = null;
let camMode = "guided";
let camEdgeDir = 1;
let camAnimRaf = 0;
let camWheelAcc = 0;
let camWheelLockUntil = 0;
let lastGraphModel = null;
let camIssueIndex = -1;
/* Previous rendered canvas coordinates + clicked card anchor so selecting a node
   never jumps the camera and instead glides surviving nodes smoothly into place. */
let prevNodePos = new Map();
let clickAnchorPos = null;
/* Real DOM-measured card heights so no requirement card ever clips its text or stub. */
const measuredCardHeights = new Map();

/* The camera follows the keyboard, not the mouse. A click on a card must not
   move the canvas under the pointer: the card would slide away before the
   button is released and the click would land on the background. */
let focusByKeyboard = false;
document.addEventListener("keydown", () => { focusByKeyboard = true; }, true);
document.addEventListener("mousedown", () => { focusByKeyboard = false; }, true);
let lastFocusBox = { x: 0, y: 0, w: 900, h: 600 };
let lastFullBounds = { w: 1200, h: 700 };

/* The projects drawer and the projection over the projects. */
let drawerOpen = false;
/* Project currently preselected (inspected) inside the Projects drawer, distinct
   from selectedSystemId which is the project loaded in the main Cockpit canvas. */
let inspectedSystemId = selectedSystemId;
/* The places of the project circles in the graph of the drawer: the beams of the
   projector aim at them, so the layout of the graph has to be known before. */
const dagPositions = new Map();
const DAG_VIEW_W = 820;
let dagViewH = 240;

/* The accent of a project circle: the manifest names a colour, the palette gives it a token. */
const SYSTEM_ACCENT = {
  info: "var(--kind-uc)", primary: "var(--accent-primary)", accent: "var(--kind-epi)",
  error: "var(--status-drifted)", warning: "var(--status-stale)", success: "var(--status-aligned)",
  purple: "var(--kind-epi)", base: "var(--text-quiet)"
};
/* The state of a node, as a token: the colour of the dot never carries the state alone. */
const STATE_COLOR = {
  aligned: "var(--status-aligned)", stale: "var(--status-stale)", drifted: "var(--status-drifted)",
  unimplemented: "var(--status-unimplemented)", orphan: "var(--status-orphan)", "ai-generated": "var(--status-ai-draft)"
};
/* The automated alignment status: what the gates and the audits prove on their own. */
const ALIGNMENT_LABEL = {
  aligned: "Up to date",
  stale: "Needs review",
  drifted: "Broken",
  unimplemented: "Planned",
  orphan: "Unlinked",
  "ai-generated": "AI-drafted",
};
/* The glyph carries the state next to the colour — colour alone never says it. */
const ALIGNMENT_GLYPH = {
  aligned: "✓",
  stale: "◔",
  drifted: "✕",
  unimplemented: "○",
  orphan: "◌",
  "ai-generated": "✦",
};
/* The reviews of the human: the family of the human — a sheet that is checked,
   crossed or empty, and a sheet that could not be read — so that no glyph ever
   means an automated state in one place and a human decision in another. */
const HUMAN_GLYPH = {
  accepted: "☑",
  disputed: "☒",
  fulfilled: "☑",
  violated: "☒",
  unreviewed: "☐",
  unavailable: "◫",
};
/* The reviews of the agent: the family of the machine — the check mark and the
   cross, and the empty circle of what nobody looked at yet. */
const AGENT_GLYPH = {
  sound: "✓",
  flawed: "✕",
  aligned: "✓",
  drifted: "✕",
  unaudited: "○",
};
/* The four kinds of review, one column each: the requirement review and the
   alignment review, each of them once by the human and once by the agent. */
const REQUIREMENT_HUMAN_LABEL = {
  accepted: "Accepted",
  disputed: "Disputed",
  unreviewed: "Unreviewed",
  unavailable: "Unavailable",
};
const REQUIREMENT_AGENT_LABEL = {
  sound: "Sound",
  flawed: "Flawed",
  unaudited: "Unaudited",
};
const ALIGNMENT_HUMAN_LABEL = {
  fulfilled: "Fulfilled",
  violated: "Violated",
  unreviewed: "Unreviewed",
  unavailable: "Unavailable",
};
const ALIGNMENT_AGENT_LABEL = {
  aligned: "Aligned",
  drifted: "Drifted",
  unaudited: "Unaudited",
};
/* The verdicts of the human: they are the ones that carry the marker of the
   human on a card. */
const HUMAN_VERDICTS = ["accepted", "disputed", "fulfilled", "violated"];
/* The presence of a thing on the disk: neither a state of the agent nor a
   decision of the human. Its glyphs are a family of their own — a diamond that
   is solid where the thing lies and hollow where it does not — so that no
   glyph ever means two things. */
const PRESENCE_GLYPH = {
  present: "◆",
  missing: "◇",
};
/* The kinds — the labels live here, the colours live in the palette. */
const KIND_META = {
  SYSTEM: { label: "System",        short: "System" },
  VIS:    { label: "Vision",         short: "Vision" },
  PRQ:    { label: "Product Intent", short: "Intent" },
  EPI:    { label: "Epic",           short: "Epic" },
  UC:     { label: "Use Case",       short: "Use Case" },
  SRQ:    { label: "Requirement",    short: "Requirement" },
  IMPL:   { label: "Implementation", short: "Code" },
  TEST:   { label: "Test",           short: "Test" },
  DOC:    { label: "Documentation",  short: "Doc" },
  WF:     { label: "Workflow",       short: "Workflow" },
};

/* The functional proof of an alignment — the state of the last recorded test run. */
const TEST_STATUS = {
  passed:         { label: "Tests pass",        dot: "aligned" },
  failed:         { label: "Tests fail",        dot: "drifted" },
  error:          { label: "Tests could not run", dot: "drifted" },
  "not-run":      { label: "Tests not run yet",  dot: "stale" },
  "not-configured": { label: "No tests declared", dot: "unknown" },
  unknown:        { label: "No test result",     dot: "unknown" },
};

function testStatusMeta(status) { return TEST_STATUS[status] || TEST_STATUS.unknown; }

function testStatusPill(status) {
  const key = Object.prototype.hasOwnProperty.call(TEST_STATUS, status) ? status : "unknown";
  const m = TEST_STATUS[key];
  const tone = m.dot === "aligned" ? "good" : m.dot === "drifted" ? "bad" : m.dot === "stale" ? "warn" : "";
  return \`<span class="lc-meta-chip pill test-\${esc(key)}"\${tone ? \` data-tone="\${tone}"\` : ""}>\${esc(m.label)}</span>\`;
}

function esc(s) { return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
/* The CSS class of a kind: the palette names the hue, the class carries it. */
function kindClass(kind) { return "kind-" + String(kind || "").toLowerCase(); }

/* Compact frame padding around each card for its hard-offset cardstock shadow. */
const NODE_PAD_X = 8;
const NODE_PAD_TOP = 8;

/** Input anchor: exact vertical center of a card's left ink contour. */
function portOf(node) {
  return { x: Math.round(node.x), y: Math.round(node.y + node.h / 2) };
}
/** Output anchor: exact vertical center of a card's right ink contour. */
function outPortOf(node) {
  return { x: Math.round(node.x + node.w), y: Math.round(node.y + node.h / 2) };
}
function fileName(p) { const parts = String(p || "").split("/"); return parts[parts.length - 1] || p; }
function dirName(p) { const parts = String(p || "").split("/"); return parts.length > 1 ? parts.slice(0, -1).join("/") + "/" : ""; }
/* The automated alignment status of a node: the label and the glyph that carries it. */
function alignmentLabel(st) { return ALIGNMENT_LABEL[st] || st; }
function alignmentGlyph(st) { return ALIGNMENT_GLYPH[st] || "•"; }
/* The human review status of a requirement: never mixed with the automated status. */
function humanGlyph(st) { return HUMAN_GLYPH[st] || HUMAN_GLYPH.unreviewed; }
/* The columns of the reviews: the human one and the agent one are named apart, so
   that no reader mistakes one kind of review for another. */
function requirementHumanLabel(st) { return REQUIREMENT_HUMAN_LABEL[st] || REQUIREMENT_HUMAN_LABEL.unreviewed; }
function requirementAgentLabel(st) { return REQUIREMENT_AGENT_LABEL[st] || REQUIREMENT_AGENT_LABEL.unaudited; }
function alignmentHumanLabel(st) { return ALIGNMENT_HUMAN_LABEL[st] || ALIGNMENT_HUMAN_LABEL.unreviewed; }
function alignmentAgentLabel(st) { return ALIGNMENT_AGENT_LABEL[st] || ALIGNMENT_AGENT_LABEL.unaudited; }
function agentGlyph(st) { return AGENT_GLYPH[st] || AGENT_GLYPH.unaudited; }
/* The two pills of a card: the requirement review and the alignment review.
   The verdict of the agent comes first; the verdict of the human takes its place
   when there is one, and then wears the marker of the human. */
function reviewPill(label, kind, state) {
  if (!state) return "";
  const human = HUMAN_VERDICTS.indexOf(state) >= 0;
  const quiet = state === "unaudited" || state === "unreviewed" || state === "unavailable";
  const good = state === "accepted" || state === "fulfilled" || state === "sound" || state === "aligned";
  const bad = state === "disputed" || state === "violated" || state === "flawed" || state === "drifted";
  const toneCls = good ? " rp-good" : bad ? " rp-bad" : "";
  const glyph = quiet ? "·" : (human ? humanGlyph(state) : agentGlyph(state));
  const text = quiet
    ? "—"
    : (kind === "requirement"
      ? (human ? requirementHumanLabel(state) : requirementAgentLabel(state))
      : (human ? alignmentHumanLabel(state) : alignmentAgentLabel(state)));
  const titleText = label + ": " + (kind === "requirement"
    ? (human ? requirementHumanLabel(state) : requirementAgentLabel(state))
    : (human ? alignmentHumanLabel(state) : alignmentAgentLabel(state)));
  return \`<span class="lc-review-pill review-pill rp-\${esc(label.toLowerCase())} rp-\${esc(state)}\${toneCls}\${human ? " rp-human" : ""}\${quiet ? " rp-quiet" : ""}" title="\${esc(titleText)}"><span class="rp-key">\${esc(label)}</span><span class="rp-val"><span class="state-glyph" aria-hidden="true">\${esc(glyph)}</span> \${esc(text)}</span></span>\`;
}
/* The disagreement of the human and the agent: a mark of its own, never a verdict. */
function disagreementMark(review) {
  if (!review) return "";
  const expected = { accepted: "sound", disputed: "flawed", fulfilled: "aligned", violated: "drifted" }[review.human];
  if (!expected || expected === review.agentic) return "";
  return \`<span class="lc-attention-mark disagreement-mark" title="The human and the agent disagree about this requirement">≠</span>\`;
}
/* The presence of a thing on the disk: the glyph of its own family, so that a
   mark on the disk never looks like a verdict of the agent or of the human. */
function presenceGlyph(exists) { return exists ? PRESENCE_GLYPH.present : PRESENCE_GLYPH.missing; }

/* The verdict of the semantic audit, as the marker of reqoncile writes it.
   There are only two verdicts: an audit that did not run has no mark at all. */
function auditGlyph(verdict) {
  if (verdict === "aligned") return "✓";
  return "✕";
}

/**
 * The tags of the conduits that reach a node: the broad marker of reqoncile and
 * the fine pen of rattorney, each in its own medium.
 */
function renderConduitTags(obj) {
  if (!obj) return "";
  const markerTag = extVisible.reqoncile && obj.semanticAudit
    ? \`<span class="lc-meta-chip conduit-marker-tag" data-tone="warn">L2 \${esc(auditGlyph(obj.semanticAudit.verdict))}</span>\`
    : "";
  const penTag = extVisible.rattorney && obj.activeRequests && obj.activeRequests.length
    ? \`<span class="lc-meta-chip conduit-pen-tag" data-tone="good">WIP · \${obj.activeRequests.length}</span>\`
    : "";
  if (!markerTag && !penTag) return "";
  return \`<span class="tree-conduits">\${markerTag}\${penTag}</span>\`;
}
/* Inline code in a requirement text: escaped first, so the markup is never injected. */
function formatInlineCode(text) { return esc(text).replace(/\`([^\`]+)\`/g, "<code>$1</code>"); }
/* A directory path that breaks anywhere: a long path must never widen the pane. */
function dirNameHtml(p) { return esc(dirName(p)).replace(/\\//g, "/<wbr>"); }
/**
 * The mirror of the server's evidence rule (src/ui/review-rules.ts).
 *
 * The server records the decision of the developer and never refuses it; this keeps the
 * Cockpit from hiding the evidence that speaks against the decision.
 */
function contradictsFulfilment(s, findings) {
  const reasons = [];
  if (s.testStatus === "failed") reasons.push("The functional test of this requirement fails.");
  if (s.docState === "violated") reasons.push("The documented state of this requirement is violated.");
  if (s.semanticAudit && s.semanticAudit.verdict === "drifted" && s.semanticAudit.matchesCurrentHashes) reasons.push("The semantic audit found drift in the files of today.");
  if ((findings || []).some(f => f.kind === "broken-link" && f.nodeId === s.id)) reasons.push("A linked file of this requirement is missing on disk.");
  return reasons;
}
function toast(msg, isError) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("error", Boolean(isError));
  el.classList.toggle("is-error", Boolean(isError));
  el.hidden = false;
  clearTimeout(window.__tt); window.__tt = setTimeout(() => { el.hidden = true; }, 3500);
}
function curSystem() { return report.systems.find(s => s.id === selectedSystemId) || report.systems[0] || null; }

const BRAND_MARK_ALIAS = { "alignment-cockpit": "reqcoon", agentic_ide_adapter_interface: "ide-adapter", taskcbara: "taskybara" };
function resolveBrandSlug(id) { return BRAND_MARK_ALIAS[id] || id; }
function systemDisplayName(sysOrId) {
  if (!sysOrId) return "";
  if (typeof sysOrId === "object") return sysOrId.name || BRAND_MARK_ALIAS[sysOrId.id] || sysOrId.id || "";
  const found = (report && report.systems || []).find(s => s.id === sysOrId);
  return (found && found.name) || BRAND_MARK_ALIAS[sysOrId] || sysOrId;
}

/* Requirement cards always show the complete requirement text without truncation. */
function srqCardTitle(reqText) {
  return String(reqText || "").trim();
}

/** Top-Right Projects Graph (circles) + visual downward indicator when System is driving bottom-right */
`
