# Reqcoon UI — Structural Design

## 1. Primary user jobs
- **Job 1 (primary):** Navigate a project's full requirement lineage (`VIS → PRQ → EPI → UC → SRQ → Code/Test/Doc`), spot stale, broken, drifted, or unreviewed requirements, and inspect or record human verdicts in a non-occluding floating window (`<= 2` interactions).
- **Job 2 (secondary):** Switch between registered workspace projects and toggle connected ecosystem extensions (`Rizzstructions`, `Reqflect`) cleanly via the top-edge `Projects` drawer.

## 2. Screen archetype
- **Archetype:** `A2 — Spatial Canvas + Floating Inspector` (`05_documentation/06_design/screen-archetypes.md`, `05_documentation/06_design/interaction-patterns.md`), `Operate` mode.
- **Why:** Reqcoon maps multi-tier requirement topologies where spatial hierarchy, calm anchor-pinned selection, and non-occluding detail windows outperform flat tables; it is also the originating live reference surface for the Ligne Claire component system.

## 3. Screen anatomy & primary flow
- **Top bar:** Left = `.lc-brand-switcher` wrapping the `Reqcoon` faceted brand lockup (`32×32` mark + custom wordmark; clickable live cockpits switcher with chevron/count and `Ctrl+K` when siblings are live; keeps the same tactile frame and `0` badge while disabled at `0` live siblings or in static snapshots). Right (max 3–4 controls) = connected extension capsule switches (`Rizzstructions On`, omitted when disconnected), `Sign in` / `Sign out` trigger (when developer login is enabled), shared `.lc-map-trigger` `Map` pop-up button (`#systemMapModal` / `#map`, omitted in static snapshots), canonical `.lc-theme-toggle` (Dark-first default with full Light parity), and section `i` info trigger (`lc-info-dialog`).
- **Primary canvas:** Viewport-filling `lc-drafting-grid` rendering tier columns (`VIS`, `PRQ`, `EPI`, `UC`, `SRQ`, `Code/Test/Doc`) of untruncated `lc-card-ticket` nodes connected by orthogonal lineage edges, canvas project lockup + collapsible `▸ Filters` bar, anchor-pinned selection with two-tier dimming (`0.62` / `0.24`), and docked bottom `lc-camera-hud` (breadcrumb + `← n/N →` stepper + `Next review / issue (N)` jumper + `Guided scroll`).
- **Detail / action surface:**
  - *Top-edge `Projects` drawer (`lc-drawer-shell.edge-top`):* Centered or cleanly inset inside the viewport at both `1280px` and `375px` (never shifted/clipped off the right edge), holding the project topology switcher, `Details`, `Re-scan`, `i`, and connected `lc-rules-bar`.
  - *Non-occluding `lc-floating-window` Detail Inspector:* Draggable inspection plate on desktop (docking as a bottom sheet below `640px`) for requirement prose, proposed changes, linked files/tests, and human verdict stamps.
  - *In-place drill-down `lc-info-dialog`:* Section-scoped (`Main Canvas`, `Projects Drawer`, `Detail Window`) live specimen glossary with two-way `data-part` hover-linking.
- **Primary flow (`<= 2` interactions):**
  - *Review next requirement:* Press `N` or click `Next review` in `lc-camera-hud` (1 action) → click `Details` on the focused ticket to inspect and stamp verdict (2nd action).
  - *Switch project:* Open `Projects` pull-tab (1 click) → click target project node (2nd click).
  - Full UI (`WF-REQ-01`..`WF-REQ-04`) and non-UI (`WF-REQ-05`..`WF-REQ-13`) step tables, recovery branches, and statecharts live in sibling [`WORKFLOWS.md`](./WORKFLOWS.md) (`05_documentation/06_design/user-workflows.md`).

## 4. Disclosure budget
- **Always visible (Tier 1):** Top bar (`<= 4` right controls), requirement tickets (`ID`, kind stripe, full untruncated prose, compact status/review stub, `Details`), orthogonal edges, `Projects` pull-tab, and bottom `lc-camera-hud`.
- **On-demand pane / drawer (Tier 2):** Top-edge `Projects` drawer (`lc-rules-bar` + project graph), collapsible `▸ Filters` bar (wrapping cleanly inside `1280px` without crowding tier headers), floating Detail Window, shared `System Map` panel (`#map`), and live `Cockpits` popover.
- **Folded in place (Tier 3):** Raw file paths, requirement text hashes, audit provenance, and diagnostic metadata folded inside Detail Window sections (`lc-disclosure`).
- **Modal only (Tier 4):** `Ctrl+K` cockpit quick-jump palette (`lc-dialog`), AJAX developer sign-in modal (`#authDialog`), and section-scoped `lc-info-dialog` (`i` guide, already wired). Never stack modals.

### Attention & moment budget (`attention-guidance.md`)
| Moment | Focal #1 (<0.5 s) | Linked Target #2 / Sightline | Quiet Options (Tier 2) | Suppressed Layer (Tier 3) |
|---|---|---|---|---|
| **1. Navigate / Triage** | Active requirement lineage on `lc-drafting-grid` (selected node + ancestors/descendants at full opacity, `Spec`/`Product` review pills, and `Next issue (N)` in `lc-camera-hud`) | `Details` trigger on the focused ticket, `▸ Filters` bar, or `Projects` pull-tab | Tier column toggles (`VIS`–`SRQ`), `Guided scroll`, `Ctrl+K` palette, `i` guide, connected extension switches | Dimmed siblings (`dim-near`) & unrelated branches (`dim-far`), raw paths & SHA-256 hashes |
| **2. Inspect / Judge** | Open `lc-floating-window` Detail Inspector (docked in `?embed=pane` / `< 760px`) showing untruncated prose, all six status dimensions, `Requirement review`, `Alignment review`, or `Proposal` diff | `Close` / `Esc` focus return, clickable `Workflows` / `Connected Files` / `Tasks in rattorney` / `Version Records` jumps, or `Sign in` dialog on `401` | Companion `Semantic Audit` / `WIP` / `Ontology & Contracts` cards inside the window | Folded `Technical IDs & SHA-256 fingerprints` (`lc-disclosure`), dimmed canvas behind window |
| **3. Explore System Map** | Mounted `@cmoniq/cmoniq-map` pop-up dialog (`#systemMapModal` / `#map`) showing `Requirements` counts per part immediately on open | Layer toggles (`Workflows`, `Health`, `Activity`), edge-lens focus, cross-cockpit links, and same-origin `#project=...&node=...` jump back to Topology | `Refresh`, `✕` close (`Escape` / scrim), map part side panel | Private overlay metadata (in-memory only, never logged), inactive optional layers until toggled on |
| **4. Stale / Conflict / Error** | Explicit `lc-explain-box` (`warn` / `bad`, `role="alert"`) or error `.lc-toast` naming stale proposal refusal, parked offline conflict, missing-reason refusal, auth failure (`401`), or unavailable map layer | Actionable recovery control (`Reject` with reason on stale proposal, `Sign in` dialog on `401`, `Retry` / `Refresh`, or `Clear filters`) | Outbox-queued confirmation note (`waits in the local outbox`) | Unrelated healthy requirements and folded technical digests |

## 5. Cardinality & edge states
- **Empty (`0` requirements / unlinked project / `0` filter matches):** Calm empty state identifying the empty/missing `.specify/` folder or offering one-click `Clear filters`, without throwing server errors.
- **Typical load:** 15–60 requirements across 4–6 tiers per project and 15–25 workspace projects in the `Projects` drawer.
- **Dense (`200+` requirements) / long text:** Clamped panning, `Ctrl + scroll` zoom, guided depth-step camera, two-tier dimming, and `Clear focus` keep large graphs navigable; tickets expand dynamically so core requirement prose is never truncated. At `375px`, top bar controls, `Projects` pull-tab and drawer, `▸ Filters`, `lc-camera-hud`, and mounted `reqflect` chips fit cleanly within `375px` with zero overlaps or right-edge clipping, floating windows dock as bottom sheets (`< 640px`), and touch targets meet `>= 44×44px`.
- **Offline / error / read-only:** Runs 100% offline with self-hosted `woff2` fonts (zero external Google Fonts CDN fetches); static snapshots replace `Re-scan` with `Static snapshot`; unauthenticated review writes refuse cleanly (`401`) without workspace-file fallback; browser exposes no server shutdown route.

## 6. Anti-goals & flavor overrides
- **Explicit anti-goals:**
  - Preserve Reqcoon's crafted Ligne Claire visual language (originating live reference for `lc-card-ticket`, `lc-camera-hud`, and `lc-info-dialog`) — do not flatten its signature cardstock tickets or calm spatial physics.
  - Never hijack or jump the camera on node selection, and never truncate core requirement prose.
  - Never expose browser-side server shutdown (`Close` button or `/api/shutdown` forbidden).
  - Never allow mounted extension overlays (`reqflect`, `rizzstructions`) to cover top-bar brand marks or primary controls, and never depend on external CDN fonts offline.
- **Flavor / visual overrides:** Canonical live Ligne Claire reference surface (`tokens.css`, `core.css`, `components.css`) + Project-specific UI (`projects/reqcoon.css` for `lc-camera-hud`, `lc-rules-bar`, `lc-domain-chip`, `lc-graph-*`, `lc-column-head`, `lc-direction-puck`, `lc-verdict-cell`, `lc-attention-mark`, derived from General UI primitives) + domain kind stripes (`VIS`, `PRQ`, `EPI`, `UC`, `SRQ`, `Code`, `Test`, `Doc`), custom `Reqcoon` eye-mask lockup, and `reqflect` host-mounted zones (`display: contents`).
