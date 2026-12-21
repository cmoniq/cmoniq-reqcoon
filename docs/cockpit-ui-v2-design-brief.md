# reqcoon Topology Cockpit — Web UI v2 Design Brief

**Author:** Simon (recorded & refined 2026-11-28)
**Scope:** `08_devOps_projects/reqcoon/src/ui/page.ts` and the modules of the page in `08_devOps_projects/reqcoon/src/ui/page/` (plain HTML/CSS/JS, zero external frameworks, WCAG 2.2 AA).
**Status:** Locked Design Brief / Source of Truth for the v2 Cockpit Redesign (`reqcoon-ui-v2-step-1` → `step-5`).

---

## 1. Spatial Architecture (Full-Canvas Requirements + Slide-Down Drawers + Multi-Window Popups)

1. **Full-Viewport Requirements Canvas (Primary Surface):**
   - Completely separate the **Projects** view from the **Requirements** view.
   - The Requirements view (Graph or Tree for the active project) owns **100% of the main viewport** — no permanent right-hand column, no focus strip above it, no footer strip below it (both strips removed 2026-11-29, see §5).
   - **The focus shows the lineage alone (2026-11-29):** selecting a card of the chain graph leaves every card outside its chain off the canvas, and a prominent button in the corner of the canvas (`#fullGraphBtn`, *Show the full graph*) gives the reader the whole graph back. The camera frames the lineage that is left.
2. **Slide-Down Projects Drawer (Top, ~80% Width, Centered):**
   - Slides down from the top edge on demand (triggered via a centered top pull-tab showing the active project, e.g. `Projects · simon-workbench ▾`), centered at **~80% viewport width** (full-width on narrow `< 880px` viewports).
   - Displays the Projects dependency graph (`#dagSvg`) and project summaries.
3. **Overhead-Projector (`Overheadprojektor` / Beamer) `rizzstructions` Layer *On Top of* Projects:**
   - `rizzstructions` (General always-on rules, craft domains, `develop`/`use` project handbooks, skills, reminders) does **not** belong inside a project and must **not** sit as a bar above the requirements header.
   - It slides in as a **second translucent layer directly on top of the Projects drawer** — like **imprinted glass / light thrown from an overhead projector or beamer onto paper** — casting soft luminous projection beams/halos and transparent glass-imprinted domain/skill labels directly over the projects they govern, preserving spatial relationships.
   - **Implementation reading (measured 2026-11-28, Step 6 QA):** the layer is a sibling of the drawer body and takes the box of the project graph, so it grows with the drawer. The **general layer is a wide glass plate across the head of the graph**, with one shaft and one halo falling onto **every** circle: it governs all nine projects, so it cannot lie on a single circle (a plate over the top row would read as if the rules applied to that row only). **A domain is imprinted on the circle of the project it governs.** *Data caveat:* a domain that governs no project has no circle to lie on — it stays listed in the drawer's disclosure, because the light shows what is projected, not the whole registry. The same rule holds for skills: a skill of a project-less domain is not in the light.
4. **Multiple Floating Detail Windows (Replacing the Fixed Details Pane):**
   - Remove the fixed bottom/right details pane completely.
   - Clicking **any** inspectable entity — a Requirement (`PRQ`/`EPI`/`UC`/`SRQ`), File (`IMPL`/`TEST`/`DOC`), Project, or `rizzstructions` Skill/Domain — opens a **floating window popup** (draggable by title bar, resizable or sensibly bounded, `Esc` closes topmost, focus-managed).
   - **Multiple windows simultaneously:** Users can open and position several floating windows side by side (e.g., comparing an SRQ with a connected file or a `rizzstructions` domain). Clicking a window brings it to front (`z-index`); clicking an already-open entity focuses its existing window instead of duplicating it.

---

## 2. Plugin / Extension Architecture & Tactile Visual Identity

All three companion tools (`reqoncile`, `rattorney`, `rizzstructions`) plug into reqcoon as **optional extensions**:
- reqcoon runs **100% standalone** when none are connected (zero extension chrome or switches rendered).
- Each connected extension gets a **real visual On/Off switch** (`role="switch" aria-checked="true|false"` — tactile sliding toggle, **never** a generic pill chip).
- **Shared Tactile Visual Identity Between Switch & Visualization:** Each switch visually matches the exact medium its extension renders on screen:

| Extension | Structural Role | Paper Light Tactile Medium | Calm Ink Dark Equivalent |
|---|---|---|---|
| **`reqoncile`** | Automated alignment checks, Layer 2 semantic findings, reconciliation tasks | **Highlighter / Marker** — broad translucent marker wash, soft highlight strokes & margin check marks | Soft warm amber-ochre translucent wash & marker strokes |
| **`rattorney`** | Ongoing work, active requests/tasks flowing through requirements | **Fountain / Fine Pen** — crisp fine-line ink strokes, underlines, margin annotations, directional flow lines | Crisp verdigris-teal fine ink linework & directional flow |
| **`rizzstructions`** | Governance canopy (skills, project handbooks, domains, reminders) | **Overhead Projector / Beamer Light** — translucent imprinted-glass overlay casting soft luminous projection light onto Projects | Soft translucent glass & gentle warm-violet/amber projection halo over Projects |

**One shape for the marks, the character of each plugin (2026-11-29):** the telemetry, the human seal and the two extension chips share their measure, their font and their edge — they are one family of marks on the card. What separates them is the origin they stand for: the marker of `reqoncile` stays a broad pill, the pen of `rattorney` stays a fine underline, the telemetry keeps its lamp and the seal its stamp. The details button of the card stands in the corner of the card as a small, quiet control (`Details`).

---

## 3. Conduit / Flow Visibility Through Translucent Nodes (`reqoncile` & `rattorney`)

- `reqoncile` and `rattorney` both render **per-node status representations** that remain **visually separate** from each other and from reqcoon's core card.
- **Node translucency:** Graph nodes use subtle translucency (`rgba` paper/ink surface with `backdrop-filter` or translucent fill) so the propagation of `reqoncile` (marker wash) and `rattorney` (pen ink) signals along connected paths/pipes can be tracked visually *through* and *beside* nodes — like **blood flowing through veins or water through pipes**.
- Toggling an extension switch **OFF** cleanly removes all of its flow paths, per-node marks, and overlays.
- **The chains meet the tags (2026-11-29):** the structural edge and the two extension paths start and end on the **status tags** of a card, not on the card itself. The chain leaves the tag of the parent on its left, falls along the rail beside the card and comes back up to the tag of the child. The cards are the leaves of the tree, the tags are its branches.

---

## 4. Unmistakable Visual Separation: Automated Alignment Status vs. Human Review Status

> *"Semantic separation and data type separation should always translate to visual distinctiveness."*

- **Automated Alignment Status** (`aligned`, `stale`, `drifted`, `unimplemented`, `orphan`):
  - **Machine telemetry idiom:** Crisp geometric left-edge status bar + structured monospace telemetry indicator (small square/diamond LED + uppercase/tabular status code), clearly reading as deterministic/automated output.
  - **The status tags hang on the card (2026-11-29):** the machine telemetry, the marker tag and the pen tag form **one cluster** that hangs on the top-left border of the card — outside the box of the card, in a type size that reads at a glance. The cluster stays in the DOM of the card; only its place is outside. The cluster is the branch point of the chains (§3).
  - **The automated family keeps its own glyphs (2026-11-29):** `✓` up to date, `◔` needs review, `✕` broken, `○` planned, `◌` unlinked file, `✦` AI-drafted. No other family may wear them.
- **Human Review Status** (`unreviewed`, `fulfilled`, `violated`):
  - **Human endorsement stamp idiom (2026-11-29):** the seal wears the shape of the family of marks — a monospace label with a crisp left edge in the colour of its state — and hangs in the cluster with the telemetry and the extension tags. It keeps its own colour and its own word (`☑ FULFILLED`, `☒ VIOLATED`, `☐ UNREVIEWED`); the machine keeps its lamp, so the two tell each other apart even in grayscale. (The old double-border seal in a slot of its own is gone: Simon's call that the seal joins the mark family of the card.)
  - **The human family owns its glyphs (2026-11-29):** a sheet that is checked, crossed or empty. No glyph of the automated family ever shows a human decision — in the card, in the row of the tree, in the window of a requirement, in the review panel or in the buttons that record a decision. The legend of the info dialog names the families by what they are (`The states of the agent`, `The decisions of the human`, `The presence on the disk`), so the reader learns them once and reads them everywhere.
  - **Deviation (measured 2026-11-28, Step 5 QA):** the text of the `UNREVIEWED` seal is painted with the secondary text ink (`--text-secondary`), not with the quiet paper grey. Reason: the grey measures **4.19:1** on the raised card of the dark theme (`#928D82` on the translucent card fill) and therefore fails WCAG AA for text; the text ink measures **8.78:1** (dark) and **11.51:1** (light). (2026-11-29: the dashed frame went with the old shape; the seal wears the frame of the family and keeps this ink.)
- **Presence of a thing on the disk** (a file, a skill, a rule set — not a state of a requirement):
  - **The family of the disk owns its glyphs (2026-11-29):** a diamond that is solid where the thing lies (`◆`) and hollow where it does not (`◇`). The skill pills, the scope stats, the file list of the window and the rules of a scope wear it. No glyph of the automated or of the human family ever shows a presence, and the presence wears no lamp of the machine: the presence of a file is not a verdict about it.
- **AI Provenance** (`isAiDraft`):
  - Subtle origin watermark (`✦ AI-drafted`), never styled as a status pill.

---

## 5. UX Hygiene — Eliminating the "Forest of Chips"

Replace the flat row of 15+ identical pill chips with distinct, self-explanatory control archetypes:
- **View Mode (`Graph` | `Tree`):** Joined **segmented control**.
- **Search & Filters:** **one `Filters` popover button** (showing active filter count badge + quick `Clear`, grouping Automated Alignment Status, Human Review Status, File Tiers, and AI-drafted provenance cleanly inside). (2026-11-29: the search input is gone for now — Simon's call; the Cockpit filters by the filters alone.)
- **Projects & OHP Layer:** Centered top **pull-tab handle** (`Projects · <id> ▾`) that slides down the 80%-wide Projects drawer. The OHP light has **no second control**: the `rizzstructions` switch in the top bar's extension zone is the **single** control of the projector — one switch, one state, so no two controls can disagree. (Delivered as implemented, 2026-11-28; the earlier wording asked for an integrated toggle on the pull-tab.)
- **Extensions (`Reqoncile`, `Rattorney`, `Rizzstructions`):** Real **On/Off toggle switches** styled in each extension's tactile medium (marker / pen / OHP beam).
- **Theme (`Paper` / `Ink`):** Compact utility toggle on the top-right; defaults to OS `prefers-color-scheme` and persists manual override in `localStorage`.
- **Info (`ℹ`):** One info button at the right of the Ink button opens a **centred modal dialog** (`role="dialog"`, `aria-modal="true"`) that gives every section and important component of the Cockpit a **mock sketch** that carries the name of the component within the sketch, a one-line explanation and the CSS selector that finds it, together with the legend of the three families of marks. The full-screen Graph canvas (`#graphViewport`) is the one big surface the dialog does not name: every other part of the Cockpit is mocked there. `Esc` and the scrim close it, the focus returns to the button, and the keyboard stays inside the dialog while it is open. (Delivered 2026-11-29; the mock gallery and the nameless Graph canvas added on 2026-11-29.)
- **The focus bar is gone (2026-11-29):** the focused selection is reset with `Esc` or with a click on the background of the canvas — the bar was a second way to say the same thing.
- **The graph footer is gone (2026-11-29):** the state legend moved into the info dialog, where the `✦ AI-drafted` entry stays visible; the zoom buttons and the fit control went with the footer. (2026-11-29, later the same day: the wheel scrolls the canvas like a document, and the Cockpit has no zoom at all — the camera carries a place, not a scale.)

---

## 6. Complete Harmonized Dual Color System (Zero Stray Hex / Neon)

Every color in the UI (surfaces, text, borders, all 5 automated statuses, all 3 human stamps, all 8 node kinds, all 3 extension mediums, explain boxes, SVG edges/text) must derive from one unified two-theme token table — **zero hardcoded hex or unharmonized `rgba(...)` strings anywhere in CSS or JS**.

- **The kind of a node is the style of its card (2026-11-29):** the card wears the hue of its kind — a tinted border and a tinted fill, plus the stripe on its left edge — and carries **no kind badge**. The kind of a node is therefore read from the card itself, not from a pill on it.

### A. Paper Light Theme (`[data-theme="light"]` — Warm Rag Paper & Sumi Ink)
- **Surfaces:** Canvas `#F5F1E6`, Sunken `#ECE7D8`, Panel `#FAF7EE`, Raised Card `#FFFDF6` (translucent node fill `rgba(255, 253, 246, 0.88)`), Hover (`--surface-hover`) `#F1EBDC`, Floating Window `#FFFDF7` (with soft warm shadow `rgba(28, 25, 21, 0.14)`), OHP Glass `rgba(255, 252, 242, 0.72)`, Drawer Scrim (`--scrim-drawer`) `rgba(28, 25, 21, 0.38)`.
- **Ink Text:** Primary `#1C1A17`, Secondary `#3A3731`, Muted `#59554C` (≥ 6.8:1), Quiet `#6C685E` (≥ 5.0:1), Inverse-on-accent `#FFFDF6`.
- **Borders:** Subtle `#DFD9C8`, Strong `#C9C1AD`, Control `#8B8370` (≥ 3.2:1), Focus Ring `#1F5A96`.
- **Accent Wash & Border** (`--accent-wash` / `--accent-border`): Wash `rgba(31, 90, 150, 0.10)`, Border `rgba(31, 90, 150, 0.35)`.
- **Automated Alignment Status (Muted Pigment Ink + Wash):**
  - `aligned`: fg `#3E5C16`, bg `rgba(62, 92, 22, 0.10)`, border `#6D8C3A`
  - `stale`: fg `#855A00`, bg `rgba(133, 90, 0, 0.10)`, border `#B8861B`
  - `drifted`: fg `#9E2A22`, bg `rgba(158, 42, 34, 0.10)`, border `#C44D44`
  - `unimplemented`: fg `#1B636B`, bg `rgba(27, 99, 107, 0.10)`, border `#3E8A93`
  - `orphan`: fg `#5C3E8C`, bg `rgba(92, 62, 140, 0.10)`, border `#8466B3`
- **Human Review Stamps (Distinct Ink Seal Palette):**
  - `fulfilled` stamp: `#235D3A` (forest stamp ink) on `rgba(35, 93, 58, 0.08)`
  - `violated` stamp: `#8C1D24` (crimson wax-seal ink) on `rgba(140, 29, 36, 0.09)`
  - `unreviewed` box: `#6C685E` dashed border (frame only — the text wears the secondary ink, see the deviation in §4)
- **Node Kind Accents (Harmonized Earth/Ink Gamut):**
  - `SYSTEM` `#855A00` · `PRQ` `#1F5A96` · `EPI` `#5C3E8C` · `UC` `#1B636B` · `SRQ` `#A64B17` · `IMPL` `#3E5C16` · `TEST` `#2C6B82` · `DOC` `#59554C`
- **Extension Tactile Mediums:**
  - `reqoncile` (**Marker**): wash `rgba(224, 158, 28, 0.24)`, stroke `#B87A08`, ink `#7A4F00`
  - `rattorney` (**Pen**): ink `#165E68`, fine-line `#1E7A87`, subtle trace `rgba(30, 122, 135, 0.14)`
  - `rizzstructions` (**OHP Light**): beam `rgba(118, 92, 176, 0.14)`, halo `rgba(232, 198, 112, 0.22)`, glass border `rgba(92, 62, 140, 0.35)`, ink `#4C3378`

### B. Calm Charcoal Ink Dark Theme (`[data-theme="dark"]` — Warm Sumi Charcoal, Zero Neon)
- **Surfaces:** Canvas `#1B1A18`, Sunken `#151412`, Panel `#23221F`, Raised Card `#2A2925` (translucent node fill `rgba(42, 41, 37, 0.86)`), Hover (`--surface-hover`) `#34322D`, Floating Window `#2E2C28` (with deep soft shadow `rgba(0, 0, 0, 0.45)`), OHP Glass `rgba(36, 34, 30, 0.76)`, Drawer Scrim (`--scrim-drawer`) `rgba(10, 9, 8, 0.58)`.
- **Stone Text:** Primary `#EAE6DC`, Secondary `#CBC6B9`, Muted `#A6A195` (≥ 6.0:1), Quiet `#928D82` (≥ 4.7:1), Inverse-on-accent `#151412`.
- **Borders:** Subtle `#383530`, Strong `#4B4740`, Control `#6E6960` (≥ 3.1:1), Focus Ring `#7BA9D4`.
- **Accent Wash & Border** (`--accent-wash` / `--accent-border`): Wash `rgba(123, 169, 212, 0.12)`, Border `rgba(123, 169, 212, 0.35)`.
- **Automated Alignment Status (Soft Pigment, Zero Neon):**
  - `aligned`: fg `#9AB362`, bg `rgba(154, 179, 98, 0.12)`, border `#758C45`
  - `stale`: fg `#D9AC4A`, bg `rgba(217, 172, 74, 0.12)`, border `#A8812F`
  - `drifted`: fg `#DE7065`, bg `rgba(222, 112, 101, 0.13)`, border `#B04E45`
  - `unimplemented`: fg `#6BB3B8`, bg `rgba(107, 179, 184, 0.12)`, border `#4A8A8F`
  - `orphan`: fg `#A995D6`, bg `rgba(169, 149, 214, 0.12)`, border `#7E6BA8`
- **Human Review Stamps:**
  - `fulfilled` stamp: `#7BB88E` on `rgba(123, 184, 142, 0.11)`
  - `violated` stamp: `#E0787E` on `rgba(224, 120, 126, 0.12)`
  - `unreviewed` box: `#928D82` dashed border (frame only — the text wears the secondary ink `#CBC6B9`, 8.78:1 on the raised card, see the deviation in §4)
- **Node Kind Accents (Harmonized Muted Gamut):**
  - `SYSTEM` `#D9AC4A` · `PRQ` `#7BA9D4` · `EPI` `#A995D6` · `UC` `#6BB3B8` · `SRQ` `#DB8B52` · `IMPL` `#9AB362` · `TEST` `#77B3C7` · `DOC` `#CBC6B9`
- **Extension Tactile Mediums:**
  - `reqoncile` (**Marker**): wash `rgba(217, 165, 58, 0.20)`, stroke `#D9A53A`, ink `#E8C474`
  - `rattorney` (**Pen**): ink `#74C2C7`, fine-line `#5AA8AD`, subtle trace `rgba(90, 168, 173, 0.16)`
  - `rizzstructions` (**OHP Light**): beam `rgba(169, 149, 214, 0.16)`, halo `rgba(217, 172, 74, 0.14)`, glass border `rgba(169, 149, 214, 0.36)`, ink `#C7B8E8`

### C. The Scroll Bars (2026-11-29)
The scroll bars of the Cockpit wear the token table, in both browser forms:
- **Track:** the sunken surface of the theme (`--surface-sunken`).
- **Thumb:** the border of a control (`--border-control`), the quiet ink (`--text-muted`) under the pointer.
- **Width:** thin, and the WebKit form draws the thumb with the sunken border around it, so the bar reads as part of the paper and not as a piece of the browser.

---

## Design decisions

These texts are **design decisions and not requirements**. The requirements of reqcoon are only in its
`.specify` folder, and they have priority.

### Focus and canvas

The Cockpit shall render neither a focus bar nor a graph footer, shall keep the reset of the focused selection reachable through `Esc` and through a click on the background of the canvas, shall keep the legend of the state glyphs — the `✦ AI-drafted` entry included — visible in the info dialog, and shall scroll the canvas with the mouse wheel like a document: the wheel shall move the camera, the drag shall pull it, and no control of the Cockpit shall change the size of the canvas.

### Info dialog

The Cockpit shall render an info button at the right of the Ink button in the top bar, and that button shall open a centred modal dialog that gives every section and important component of the Cockpit a name and a one-line explanation, together with the legend of the state glyphs; `Esc` and the scrim shall close the dialog, and the focus shall return to the button.

### Cards and kinds

The card of a node in the Cockpit shall carry no kind badge — the kind of the node shall be told by the style of the card itself, by the hue of its border and of its fill and by the stripe on its left edge — and the telemetry tag, the human seal and the two extension tags shall hang on the card as one cluster outside its box, in a size that reads at a glance and in one shape: the seal shall wear the shape of the marks of the family and keep its own colour and its own word; the structural chain and the two extension chains shall start and end on those tags, so that the cards are the leaves of the tree and the tags its branches.

### Selection and details

The Cockpit shall keep the selection of a thing apart from its inspection: a click on a card of the chain graph or on a row of the requirement tree shall select that thing alone, and the window of the thing shall open only from the details button that stands beside the card or the row.

### Projects drawer

The Cockpit shall select a project when the reader clicks its circle in the projects drawer, shall leave the view that the reader has chosen untouched — the graph stays the graph and the tree stays the tree — and shall open the window of a project only from the Details button of that drawer.

### No search field

The Cockpit shall offer no search field: its top bar shall carry no search input, and the Cockpit shall not filter its cards and its tree by the words of the reader.

### Scroll bars

The Cockpit shall draw its scroll bars in the colours of its own token table: the track of a scroll bar shall be the sunken surface of the Cockpit and its thumb the border of a control, so that no scroll bar shows the colours of the browser alone.

### Families of marks

The Cockpit shall tell its three families of marks apart by their glyphs: the states the agent derives shall keep their own glyphs, the human review shall have a glyph family of its own — a sheet that is checked, crossed or empty — and the presence of a thing on the disk shall have a third family of its own — a diamond that is solid where the thing lies and hollow where it does not — and no glyph of the Cockpit shall ever show an automated state in one place, a human decision in another or the presence of a thing in a third; the legend of the info dialog shall name the three families by what they are — the states of the agent, the decisions of the human and the presence on the disk.

### Marks of a card

The Cockpit shall dress the marks of a card in one shape: the telemetry, the human seal and the two extension chips shall share their measure, their font and their edge, while each keeps the character of its own origin — the marker of reqoncile a broad pill, the pen of rattorney a fine underline — and the details button of a card shall stand in the corner of the card as a small, quiet control.

### Sketches in the info dialog

The Cockpit shall show, in its info dialog, a mock sketch of every component the dialog names, and the name of the component shall stand within its own sketch; the dialog shall name no component without a sketch; the full-screen Graph canvas (`#graphViewport`) shall no longer be named in the dialog; the legend of the state glyphs shall stay in the dialog; and the dialog shall stay operable with the keyboard and readable by a screen reader.
