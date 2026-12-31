/**
 * The vision tier in the Cockpit: the vision statements above the product requirements.
 *
 * The Cockpit draws the chain of a project as a row of columns, and the vision statement
 * stands in the column before the product requirement that names it. These tests render
 * the Cockpit into a DOM, let its client script build the page and then ask the page:
 * is the card of the vision statement there, is the edge to the product requirement
 * there, does the selection light the chain, and does a project without a vision
 * statement render without an empty vision column.
 *
 * Proves SRQ-REQ-085 — the system requirement whose proof this suite carries.
 */
import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { writeConfig } from "./write-config.js"
import { click, renderCockpitInDom } from "./dom.js"

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

/**
 * A workspace whose project holds a vision tier — and one whose project holds none.
 *
 * The project carries two vision statements: one that a product requirement names and
 * one that no product requirement names. It carries two product requirements as well:
 * one that names a vision statement and one that names none. The page therefore has to
 * show a vision statement above a product requirement and a product requirement of its
 * own beside it.
 */
function writeWorkspace(options?: { visions?: boolean }): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-vision-cockpit-"))
  mkdirSync(join(dir, ".specify/intent"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/core.ts"), "export const x = 1\n")
  writeFileSync(
    join(dir, ".specify/intent/PRQ-ALP-001.md"),
    "# PRQ-ALP-001 — Keep the core reliable\n**Vision:** [VIS-ALP-001](../vision/VIS-ALP-001.md)\n",
  )
  writeFileSync(join(dir, ".specify/intent/PRQ-ALP-002.md"), "# PRQ-ALP-002 — Serve the team well\n")
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-002.md"),
    "# UC-ALP-002 — Run the team flow\n**Required by:** PRQ-ALP-002\n",
  )
  writeFileSync(
    join(dir, ".specify/system-requirements/core.md"),
    `${SRQ_HEADER}| SRQ-ALP-001 | Core exports x. | Test — test/core.test.ts | UC-ALP-001 | verified |\n` +
      `| SRQ-ALP-002 | The team flow works. | Test — test/core.test.ts | UC-ALP-002 | verified |\n`,
  )
  if (options?.visions !== false) {
    mkdirSync(join(dir, ".specify/vision"), { recursive: true })
    writeFileSync(
      join(dir, ".specify/vision/VIS-ALP-001.md"),
      "---\ndraft_state: accepted\nverified: 2026-12-01\n---\n# VIS-ALP-001 — Keep the core trustworthy\n",
    )
    writeFileSync(join(dir, ".specify/vision/VIS-ALP-002.md"), "# VIS-ALP-002 — Grow the team\n")
  }
  writeConfig(join(dir, "alignment.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", tracked_impl: ["src"] },
    links: [
      { srq: "SRQ-ALP-001", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
      { srq: "SRQ-ALP-002", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] },
    ],
  })
  return dir
}

/** The card of a node of the graph. */
function cardOf(window: Window & typeof globalThis, kind: string, id: string): Element | null {
  return window.document.querySelector(`.node-card[data-kind="${kind}"][data-id="${id}"]`)
}

/** The left edge of the column a card stands in. */
function columnXOf(window: Window & typeof globalThis, key: string): number {
  const holder = window.document.querySelector(`[data-node-key="${key}"]`)
  assert.ok(holder, `the card ${key} must be on the canvas`)
  return Number(holder.getAttribute("x"))
}

test("draws the card of a vision statement above the product requirement it serves (WF-REQ-01)", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const vision = cardOf(window, "VIS", "VIS-ALP-001")
    assert.ok(vision, "the vision statement must have a card of its own")
    assert.match(vision.textContent || "", /Keep the core trustworthy/)
    assert.ok(cardOf(window, "PRQ", "PRQ-ALP-001"), "the product requirement keeps its card")

    // The vision tier stands before the product intent tier: the vision statement is
    // the column on the left of the product requirement that names it.
    assert.ok(
      columnXOf(window, "VIS:VIS-ALP-001") < columnXOf(window, "PRQ:PRQ-ALP-001"),
      "the vision statement must stand before the product requirement",
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("draws the chain edge from the vision statement to the product requirement", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const edge = window.document.querySelector(
      'path[data-edge-from="VIS:VIS-ALP-001"][data-edge-to="PRQ:PRQ-ALP-001"]',
    )
    assert.ok(edge, "the chain edge from the vision statement to the product requirement must be drawn")
    assert.ok(edge.getAttribute("d"), "the edge must carry a path")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("lights the chain of the selected vision statement", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const vision = cardOf(window, "VIS", "VIS-ALP-001")
    assert.ok(vision, "the vision statement must have a card of its own")
    click(window, vision)

    const selected = cardOf(window, "VIS", "VIS-ALP-001")
    assert.ok(selected?.classList.contains("selected"), "the selected card must say so")
    // The product requirement below the vision statement belongs to the chain of the
    // selection: it stays in the light.
    const served = cardOf(window, "PRQ", "PRQ-ALP-001")
    assert.ok(served, "the product requirement must keep its card")
    assert.equal(
      served.classList.contains("dim-near") || served.classList.contains("dim-far"),
      false,
      "the product requirement of the chain must not be dimmed",
    )
    // A product requirement that no vision statement names is not part of that chain.
    const other = cardOf(window, "PRQ", "PRQ-ALP-002")
    assert.ok(other, "the product requirement without a vision statement must keep its card")
    assert.equal(
      other.classList.contains("dim-near") || other.classList.contains("dim-far"),
      true,
      "the product requirement outside the chain must be dimmed",
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("opens the window of a vision statement with the product requirements below it", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const details = window.document.querySelector(
      '.node-card[data-kind="VIS"][data-id="VIS-ALP-001"] .node-open',
    )
    assert.ok(details, "the card of the vision statement must carry the button of its window")
    click(window, details)

    const body = window.document.body.textContent || ""
    assert.match(body, /Keep the core trustworthy/)
    assert.match(body, /PRQ-ALP-001/)
    assert.match(body, /VIS-ALP-001\.md/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("draws a vision statement that no product requirement names", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const lonely = cardOf(window, "VIS", "VIS-ALP-002")
    assert.ok(lonely, "a vision statement without a product requirement is still a vision statement")
    assert.match(lonely.textContent || "", /Grow the team/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("keeps a product requirement without a vision statement visible beside the linked one", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const linked = cardOf(window, "PRQ", "PRQ-ALP-001")
    const unlinked = cardOf(window, "PRQ", "PRQ-ALP-002")
    assert.ok(linked, "the product requirement that names a vision statement must be visible")
    assert.ok(unlinked, "the product requirement that names no vision statement must be visible too")
    assert.equal(
      window.document.querySelector('path[data-edge-to="PRQ:PRQ-ALP-002"]'),
      null,
      "a product requirement without a vision statement hangs on no vision statement",
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("renders a project without a vision statement without an empty vision tier", () => {
  const dir = writeWorkspace({ visions: false })
  try {
    const window = renderCockpitInDom(dir)
    assert.equal(cardOf(window, "VIS", "VIS-ALP-001"), null)
    assert.equal(window.document.querySelector(".node-card[data-kind=\"VIS\"]"), null)
    assert.equal(
      window.document.querySelector('button.tier-col-head[data-tier-flt="VIS"]'),
      null,
      "a project without a vision statement has no vision column",
    )
    // The rest of the chain stays where it was.
    assert.ok(cardOf(window, "PRQ", "PRQ-ALP-001"), "the product requirement must keep its card")
    assert.ok(cardOf(window, "SRQ", "SRQ-ALP-001"), "the requirement must keep its card")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("names the vision tier above the other tiers of the column heads", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const heads = Array.from(window.document.querySelectorAll("button.tier-col-head")).map(
      (head) => head.getAttribute("data-tier-flt"),
    )
    assert.ok(heads.includes("VIS"), "the vision tier must have a column head")
    assert.equal(heads[0], "VIS", "the vision tier must be the first column of the chain")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("places use cases and requirements under vision-linked product intents in their canonical columns", () => {
  const dir = writeWorkspace()
  try {
    const window = renderCockpitInDom(dir)
    const visX = columnXOf(window, "VIS:VIS-ALP-001")
    const prqLinkedX = columnXOf(window, "PRQ:PRQ-ALP-001")
    const prqUnlinkedX = columnXOf(window, "PRQ:PRQ-ALP-002")
    const ucLinkedX = columnXOf(window, "UC:UC-ALP-001")
    const ucUnlinkedX = columnXOf(window, "UC:UC-ALP-002")
    const srqLinkedX = columnXOf(window, "SRQ:SRQ-ALP-001")
    const srqUnlinkedX = columnXOf(window, "SRQ:SRQ-ALP-002")

    assert.equal(prqLinkedX, prqUnlinkedX, "linked and unlinked PRQs must share the PRQ column")
    assert.equal(ucLinkedX, ucUnlinkedX, "use cases under vision-linked PRQs must sit in the UC column")
    assert.equal(srqLinkedX, srqUnlinkedX, "requirements under vision-linked PRQs must sit in the SRQ column")
    assert.ok(visX < prqLinkedX && prqLinkedX < ucLinkedX && ucLinkedX < srqLinkedX, "tiers must flow left to right: VIS < PRQ < UC < SRQ")
    assert.equal(
      window.document.querySelector('[data-group-key="__orphans__"]'),
      null,
      "vision-linked use cases and requirements must not fall into the unattached column",
    )

    // The UC column header sits centered directly above the UC card (foreignObject x = card.x - NODE_PAD_X).
    const ucHead = window.document.querySelector('button.tier-col-head[data-tier-flt="UC"]') as HTMLElement | null
    assert.ok(ucHead, "the UC column head must be rendered")
    const ucHeadLeft = parseInt(ucHead.style.left, 10)
    const ucCardHolder = window.document.querySelector('[data-node-key="UC:UC-ALP-001"]')
    const ucHolderWidth = Number(ucCardHolder?.getAttribute("width"))
    assert.equal(ucHeadLeft, Math.round(ucLinkedX + ucHolderWidth / 2), "the UC column head must center over the UC card")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("places epics, use cases, and requirements in order across a full five-tier vision chain", () => {
  const dir = writeWorkspace()
  try {
    mkdirSync(join(dir, ".specify/epics"), { recursive: true })
    writeFileSync(
      join(dir, ".specify/epics/EPI-ALP-001.md"),
      "# EPI-ALP-001 — Core runtime\n**Required by:** PRQ-ALP-001\n",
    )
    writeFileSync(
      join(dir, ".specify/use-cases/UC-ALP-001.md"),
      "# UC-ALP-001 — Run the core safely\n**Required by:** EPI-ALP-001\n",
    )

    const window = renderCockpitInDom(dir)
    const visX = columnXOf(window, "VIS:VIS-ALP-001")
    const prqX = columnXOf(window, "PRQ:PRQ-ALP-001")
    const epiX = columnXOf(window, "EPI:EPI-ALP-001")
    const ucX = columnXOf(window, "UC:UC-ALP-001")
    const srqX = columnXOf(window, "SRQ:SRQ-ALP-001")

    assert.ok(
      visX < prqX && prqX < epiX && epiX < ucX && ucX < srqX,
      "all five tiers must flow strictly left to right: VIS < PRQ < EPI < UC < SRQ",
    )
    assert.equal(
      window.document.querySelector('[data-group-key="__orphans__"]'),
      null,
      "no node in a five-tier vision chain may fall into the unattached column",
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("restores tier column headers when switching from an empty project back to a populated project", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-tier-reset-"))
  try {
    mkdirSync(join(dir, ".reqcoon/projects"), { recursive: true })
    mkdirSync(join(dir, "alpha/.specify/vision"), { recursive: true })
    mkdirSync(join(dir, "alpha/.specify/intent"), { recursive: true })
    mkdirSync(join(dir, "alpha/.specify/use-cases"), { recursive: true })
    mkdirSync(join(dir, "alpha/.specify/system-requirements"), { recursive: true })
    mkdirSync(join(dir, "alpha/src"), { recursive: true })
    mkdirSync(join(dir, "empty"), { recursive: true })

    writeFileSync(join(dir, "alpha/src/core.ts"), "export const x = 1\n")
    writeFileSync(join(dir, "alpha/.specify/vision/VIS-ALP-001.md"), "# VIS-ALP-001 — Keep core sound\n")
    writeFileSync(
      join(dir, "alpha/.specify/intent/PRQ-ALP-001.md"),
      "# PRQ-ALP-001 — Keep the core reliable\n**Vision:** [VIS-ALP-001](../vision/VIS-ALP-001.md)\n",
    )
    writeFileSync(
      join(dir, "alpha/.specify/use-cases/UC-ALP-001.md"),
      "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n",
    )
    writeFileSync(
      join(dir, "alpha/.specify/system-requirements/core.md"),
      `${SRQ_HEADER}| SRQ-ALP-001 | Core exports x. | Test — test/core.test.ts | UC-ALP-001 | verified |\n`,
    )
    writeConfig(join(dir, ".reqcoon/projects/alpha.json"), {
      system: { id: "alpha", name: "Alpha", prefix: "ALP", mode: "internal", root: "../../alpha" },
      coverage: { tracked_impl: ["src"] },
      links: [{ srq: "SRQ-ALP-001", impl: ["src/core.ts"], unit_tests: ["test/core.test.ts"] }],
    })
    writeConfig(join(dir, ".reqcoon/projects/empty.json"), {
      system: { id: "empty", name: "Empty", prefix: "EMP", mode: "internal", root: "../../empty" },
      links: [],
    })
    writeConfig(join(dir, ".reqcoon/workspace.json"), { workspace: { projects: ["alpha", "empty"] } })

    const window = renderCockpitInDom(dir)
    const tierTiers = () =>
      Array.from(window.document.querySelectorAll("button.tier-col-head")).map((el) =>
        el.getAttribute("data-tier-flt"),
      )

    assert.deepEqual(tierTiers(), ["VIS", "PRQ", "UC", "SRQ"])

    const loadEmpty = window.document.querySelector('[data-load-sys="empty"]')
    assert.ok(loadEmpty, "empty project must have a load control in the projects graph")
    click(window, loadEmpty)
    assert.deepEqual(tierTiers(), [], "empty project must hide all tier column headers")

    const loadAlpha = window.document.querySelector('[data-load-sys="alpha"]')
    assert.ok(loadAlpha, "alpha project must have a load control after switching away")
    click(window, loadAlpha)
    assert.deepEqual(
      tierTiers(),
      ["VIS", "PRQ", "UC", "SRQ"],
      "switching back from an empty project must rebuild all tier column headers",
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
