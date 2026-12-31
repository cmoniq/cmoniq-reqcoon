import test from "node:test"
import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import vm from "node:vm"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { click, renderCockpitInDom } from "./dom.js"
import { reviewsOf } from "./review-kinds-fixture.js"
import { makeReviewWorkspace } from "./review-workspace.js"

/**
 * The panel, the filters and the marks of the Cockpit, as the reader sees them.
 *
 * The detail window shows the two kinds of review in two sections of their own, each of
 * them with the verdict of the human beside the verdict of the agent. The filters get a
 * group for each kind: a chip of the requirement review never filters by the alignment
 * review, and the other way round. The marks keep their families: the agent and the
 * human never wear the same glyph.
 */

/** The ids of the requirement cards the canvas shows. */
function srqIdsIn(window: Window & typeof globalThis): string[] {
  return Array.from(window.document.querySelectorAll('#chainSvg .node-card[data-kind="SRQ"]')).map(
    (card) => card.getAttribute("data-id") ?? "",
  )
}

/** The chip of a filter group, found by the value it filters by. */
function chipOf(bar: Element, value: string): Element {
  const chip = bar.querySelector(`[data-rflt="${value}"]`)
  assert.ok(chip, `the group of the filters must carry the chip ${value}`)
  return chip
}

test("the detail window shows the verdict of the human beside the verdict of the agent (WF-REQ-02)", () => {
  const dir = makeReviewWorkspace()
  try {
    const records = reviewsOf(dir, {
      requirement: { srq: "SRQ-DEM-001", status: "accepted" },
      alignment: { srq: "SRQ-DEM-001", status: "fulfilled" },
      agentic: { srq: "SRQ-DEM-001", verdict: "sound" },
    })
    const window = renderCockpitInDom(dir, records)
    const document = window.document
    const details = document.querySelector('#chainSvg .node-open[data-kind="SRQ"][data-id="SRQ-DEM-001"]')
    assert.ok(details, "the card of the requirement must carry its details button")
    click(window, details)

    // The two kinds of review stand in two sections of their own.
    const sections = Array.from(document.querySelectorAll(".review-section"))
    assert.equal(sections.length, 2)
    const requirement = document.querySelector('.review-section[data-review-kind="requirement"]')
    const alignment = document.querySelector('.review-section[data-review-kind="alignment"]')
    assert.ok(requirement, "the window must carry a requirement review")
    assert.ok(alignment, "the window must carry an alignment review")

    // The verdict of the human stands beside the verdict of the agent.
    assert.match(requirement.textContent ?? "", /Accepted/)
    assert.match(requirement.textContent ?? "", /Sound/)
    assert.match(alignment.textContent ?? "", /Fulfilled/)
    assert.match(alignment.textContent ?? "", /Aligned/)

    // Each section records its own review: one never records the other.
    assert.ok(requirement.querySelector('[data-requirement-review-action="accepted"]'))
    assert.equal(requirement.querySelector('[data-review-action="fulfilled"]'), null)
    assert.ok(alignment.querySelector('[data-review-action="fulfilled"]'))
    assert.equal(alignment.querySelector('[data-requirement-review-action="accepted"]'), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the filters name the kinds of review separately", () => {
  const dir = makeReviewWorkspace()
  try {
    const records = reviewsOf(dir, {
      requirement: { srq: "SRQ-DEM-001", status: "accepted" },
      alignment: { srq: "SRQ-DEM-002", status: "fulfilled" },
    })
    const window = renderCockpitInDom(dir, records)
    const document = window.document

    // Two groups of chips: the chips of the requirement review name the verdicts of
    // the requirement review, the chips of the alignment review name its own.
    const requirementBar = document.querySelector("#requirementReviewFilterBar")
    const alignmentBar = document.querySelector("#alignmentReviewFilterBar")
    assert.ok(requirementBar, "the filters must have a group for the requirement review")
    assert.ok(alignmentBar, "the filters must have a group for the alignment review")
    const requirementChips = Array.from(requirementBar.querySelectorAll("[data-rflt]")).map((chip) =>
      chip.getAttribute("data-rflt"),
    )
    const alignmentChips = Array.from(alignmentBar.querySelectorAll("[data-rflt]")).map((chip) =>
      chip.getAttribute("data-rflt"),
    )
    assert.ok(requirementChips.includes("accepted"))
    assert.ok(!requirementChips.includes("fulfilled"))
    assert.ok(alignmentChips.includes("fulfilled"))
    assert.ok(!alignmentChips.includes("accepted"))

    // The filter of the requirement review keeps the requirement the human accepted.
    click(window, chipOf(requirementBar, "accepted"))
    assert.deepEqual(srqIdsIn(window), ["SRQ-DEM-001"])

    // The filter of the alignment review keeps the other one: the two kinds of review
    // never stand in for each other.
    click(window, chipOf(requirementBar, "all"))
    click(window, chipOf(alignmentBar, "fulfilled"))
    assert.deepEqual(srqIdsIn(window), ["SRQ-DEM-002"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the three families of marks never share a glyph", () => {
  const dir = makeReviewWorkspace()
  try {
    const html = renderCockpitHtml(evaluateWorkspace(dir))
    const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))

    // The maps of the script: the states the agent derives, the verdicts of the
    // agent, the decisions a human takes, the presence of a thing on the disk.
    const machine = script.match(/const ALIGNMENT_GLYPH = \{([\s\S]*?)\};/)?.[1] ?? ""
    const agent = script.match(/const AGENT_GLYPH = \{([\s\S]*?)\};/)?.[1] ?? ""
    const human = script.match(/const HUMAN_GLYPH = \{([\s\S]*?)\};/)?.[1] ?? ""
    const disk = script.match(/const PRESENCE_GLYPH = \{([\s\S]*?)\};/)?.[1] ?? ""
    const glyphsOf = (block: string) => [...block.matchAll(/:\s*"([^"]+)"/g)].map(m => m[1])

    // The states of the gates and the verdicts of the audit are the hand of the
    // agent: they share one family.
    const machineGlyphs = [...new Set([...glyphsOf(machine), ...glyphsOf(agent)])]
    const humanGlyphs = [...new Set(glyphsOf(human))]
    const diskGlyphs = glyphsOf(disk)
    assert.ok(machineGlyphs.length >= 6, "the automated family must have a glyph for every state")
    assert.deepEqual(humanGlyphs, ["☑", "☒", "☐", "◫"], "the human family must be a sheet that is checked, crossed, empty or unreadable")
    assert.deepEqual(diskGlyphs, ["◆", "◇"], "the family of the disk must be a diamond, solid where the thing lies and hollow where it does not")

    // No glyph may mean two things: the three families stand apart.
    const families = { "the agent": machineGlyphs, "the human": humanGlyphs, "the disk": diskGlyphs }
    for (const [name, glyphs] of Object.entries(families)) {
      for (const glyph of glyphs) {
        for (const [otherName, otherGlyphs] of Object.entries(families)) {
          if (otherName === name) continue
          assert.ok(!otherGlyphs.includes(glyph), `the glyph ${glyph} must belong to one family only`)
        }
      }
    }

    // The marks stay distinct everywhere they are rendered: on the card and in the detail window
    // (using separate Ligne Claire SVG icon families: ico-hr-* human seals, ico-st-* agent circles, ico-disk-* diamonds).
    assert.match(script, /reviewPill\("Req", "requirement"/)
    assert.match(script, /reviewPill\("Align", "alignment"/)
    assert.match(script, /humanIconId\(requirement\.human\)/)
    assert.match(script, /humanIconId\(alignment\.human\)/)
    assert.match(script, /agentIconId\(requirement\.agentic\)/)
    assert.match(script, /agentIconId\(alignment\.agentic\)/)

    // The presence of a thing on the disk wears the diamond: the skill pills,
    // the scope stats, the file list of the window and the rules of a scope.
    assert.match(script, /presenceGlyph\(s\.exists\)/)
    assert.match(script, /presenceGlyph\(generalSkill\.exists\)/)
    assert.match(script, /presenceGlyph\(skill\.exists\)/)
    assert.match(script, /f\.exists \? "ico-disk-present" : "ico-disk-missing"/)
    assert.match(script, /presenceGlyph\(scope\.rulesExists\)/)
    assert.match(script, /presence-tag/)
    // The old marks are gone: the tick of the agent told no presence.
    assert.ok(!script.includes('${s.exists ? "✓" : "✗"}'), "the skill pills must not borrow the glyph of the agent")
    assert.ok(!script.includes('${scope.rulesExists ? "✓ present" : "✗ missing"}'), "the rules of a scope must not borrow the glyph of the agent")

    // The revised project overview ledger still keeps the two review kinds and
    // human vs agent glyph families strictly separated.
    assert.match(script, /Requirement Review/)
    assert.match(script, /Alignment Review/)
    assert.match(script, /<span class="[^"]*\bpl-who\b">Human<\/span>/)
    assert.match(script, /<span class="[^"]*\bpl-who\b">Agent<\/span>/)
    assert.match(script, /☑ \$\{r\.humanRequirementAccepted/)
    assert.match(script, /☒ \$\{r\.humanRequirementDisputed/)
    assert.match(script, /☑ \$\{r\.humanAlignmentFulfilled/)
    assert.match(script, /☒ \$\{r\.humanAlignmentViolated/)
    assert.match(script, /☐ \$\{r\.humanAlignmentUnreviewed/)
    assert.match(script, /✓ \$\{r\.agenticRequirementSound/)
    assert.match(script, /✕ \$\{r\.agenticRequirementFlawed/)

    // Verdict buttons are high-contrast filled AAA actions with clean text labels
    // (zero glued inline icons per v1.3.0 guidelines).
    assert.match(script, />Mark Fulfilled<\/button>/)
    assert.match(script, />Mark Violated<\/button>/)
    assert.match(script, />Accept<\/button>/)
    assert.match(script, />Dispute<\/button>/)

    // The legend names the three families by what they are and shows the 12
    // separated Ligne Claire 16x16 SVG provenance icons.
    const legend = html.slice(html.indexOf('class="info-legend-block"'), html.indexOf('id="toast"'))
    assert.match(legend, /The marks of the Cockpit/)
    assert.match(legend, /legend-family">The states of the agent</)
    assert.match(legend, /legend-family">The decisions of the human</)
    assert.match(legend, /legend-family">The presence on the disk</)
    for (const symId of [
      "ico-st-aligned", "ico-st-stale", "ico-st-drifted", "ico-st-planned", "ico-st-unlinked", "ico-ai-drafted",
      "ico-hr-fulfilled", "ico-hr-violated", "ico-hr-unreviewed", "ico-hr-unavailable",
      "ico-disk-present", "ico-disk-missing",
    ]) {
      assert.ok(legend.includes(`#${symId}`), `the legend must reference SVG mark #${symId}`)
    }

    // The client script still compiles: a stray backtick would kill the page.
    assert.doesNotThrow(() => new vm.Script(script))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
