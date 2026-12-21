/**
 * The proof that every part the info dialog names really exists.
 *
 * The dialog of the Cockpit names its parts and draws a mock of each of them. A mock
 * is a drawing: it says nothing about the page it mocks, so a part can be renamed or
 * removed while the gallery keeps its name and every other test stays green.
 *
 * This test closes that gap. It renders the Cockpit into a real DOM, runs the client
 * script that builds the page, opens the window of a requirement and then asks the DOM
 * whether every anchor of the gallery finds an element. A part that is renamed or that
 * disappears makes the suite red.
 * Proves TST-REQ-014, TST-REQ-015, TST-REQ-026 — the system requirements whose proof this suite carries.
 */
import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { click, renderCockpitInDom } from "./dom.js"
import { REQCOON_FLAVORS } from "../src/ui/info-gallery.js"
import { REQCOON_SECTION_ROOTS } from "../src/ui/info-gallery/types.js"
import { evaluateWorkspace, type RattorneyOngoing } from "../src/index.js"
import { auditReportFor, recordsWithAudits } from "./records-helper.js"

/** The requirement whose window carries the watermark, the explanation and the review buttons. */
const AI_DRAFTED_SRQ = "SRQ-DEM-001"

/**
 * A workspace in which every part the gallery names can appear.
 *
 * The gallery names the card, the marks that hang on it, the conduits that run beside
 * it, the window that opens above it and the projector that casts the rules of the
 * workspace on the projects. Each of those parts needs a fact of its own: a
 * requirement, an audit of `reqoncile`, a request of `rattorney`, the project handbook
 * of `rizzstructions` and a documentation address. The fixture carries all of them, so
 * that the check below asks the page and not the fixture.
 */
function makeGalleryWorkspace(): { dir: string; ongoing: RattorneyOngoing } {
  const dir = mkdtempSync(join(tmpdir(), "align-gallery-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "harness/skills/shared-skill"), { recursive: true })
  mkdirSync(join(dir, ".reqcoon"), { recursive: true })
  mkdirSync(join(dir, ".rattorney"), { recursive: true })
  mkdirSync(join(dir, ".reqoncile/audits"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-DEM-001 — Demo\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-DEM-001.md"),
    "# EPI-DEM-001 — Demo Epic\n**Required by:** PRQ-DEM-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-DEM-001.md"),
    "# UC-DEM-001 — Demo UC\n**Required by:** PRQ-DEM-001\n**Epic:** EPI-DEM-001\n",
  )
  // One requirement is drafted by an AI: its window carries the watermark, the
  // explanation of its state and the buttons that judge it.
  writeFileSync(
    join(dir, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      `| ${AI_DRAFTED_SRQ} | The demo is drafted by an AI. | Test — test/a.test.ts | UC-DEM-001 | ai-generated: drafted by the agent |\n` +
      "| SRQ-DEM-002 | The demo is built. | Test — test/a.test.ts | UC-DEM-001 | verified |\n",
  )
  // The manifest of the system: the documentation address gives the window its link.
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      docs_url: "http://127.0.0.1:4173/docs/demo",
      tracked_impl: ["src"],
    },
    links: [{ srq: AI_DRAFTED_SRQ, impl: ["src/a.ts"] }],
  })
  // The rules of the workspace: the projector has something to cast.
  writeFileSync(join(dir, "harness/skills/shared-skill/SKILL.md"), "# shared skill\n")
  writeFileSync(
    join(dir, "harness/targets.json"),
    JSON.stringify(
      {
        general: {
          description: "The rules of the workspace.",
          alwaysSkills: ["shared-skill"],
          reminders: [{ id: "precise", title: "PRECISE CHANGES", enabled: true }],
        },
        domains: {},
        targets: {},
      },
      null,
      2,
    ),
  )
  writeConfig(join(dir, ".reqcoon/workspace.json"), {
    rizzstructions: {
      targets_file: "harness/targets.json",
      ui_url: "http://127.0.0.1:4174",
    },
    rattorney: {
      ui_url: "http://127.0.0.1:4175",
    },
  })
  // The work in progress of `rattorney`: the pen runs beside the card of the requirement.
  // It comes from the service of `rattorney` — the test hands the report what the service
  // would have given it.
  const ongoing: RattorneyOngoing = {
    available: true,
    asOf: "2026-11-29T09:00:00.000Z",
    records: [
      {
        id: "msg-1",
        session: "ses_demo",
        branch: "session/demo",
        receivedAt: "2026-11-29T09:00:00.000Z",
        paths: ["src/a.ts"],
        requests: [
          {
            id: "req-1",
            title: "Show the ongoing work in the Cockpit",
            phase: "working",
            requirements: [
              {
                project: "demo",
                prqs: ["PRQ-DEM-001"],
                ucs: ["UC-DEM-001"],
                srqs: [AI_DRAFTED_SRQ],
              },
            ],
          },
        ],
      },
    ],
  }
  // The semantic audit of `reqoncile` comes from the service of the records now: the
  // fixture below puts it there, the marker washes the edge beside the card.
  return { dir, ongoing }
}

test("every part the info dialog names exists in the rendered Cockpit", () => {
  const { dir, ongoing } = makeGalleryWorkspace()
  try {
    // The audit of `reqoncile` is a record of the service: the Cockpit draws the
    // marker of it beside the card of the requirement.
    const report = evaluateWorkspace(dir, undefined, ongoing)
    const node = report.systems[0]!.srqs.find((s) => s.id === AI_DRAFTED_SRQ)!
    const records = recordsWithAudits([auditReportFor(node, { system: "demo" })])
    const window = renderCockpitInDom(dir, records, ongoing)
    const document = window.document

    // The window of the requirement is open: the parts of the window exist only
    // while a window is open.
    const details = document.querySelector(
      `#chainSvg .node-open[data-kind="SRQ"][data-id="${AI_DRAFTED_SRQ}"]`,
    )
    assert.ok(details, "the card of the requirement must carry its details button")
    click(window, details)

    const missing = REQCOON_FLAVORS.filter((sketch) => {
      try {
        return document.querySelectorAll(sketch.anchor).length === 0
      } catch {
        // A selector the DOM cannot read finds nothing.
        return true
      }
    })

    assert.deepEqual(
      missing.map((sketch) => `${sketch.name} (${sketch.anchor})`),
      [],
      "the info dialog names parts that the Cockpit does not have",
    )

    // Verify all 4 v1.4.0 Flavor Registry invariants:
    // (1) No dangling child IDs, (2) No cycles, (3) Parent specimen data-part parity,
    // (4) Every flavor's live DOM anchor exists (checked above).
    const byId = new Map(REQCOON_FLAVORS.map((f) => [f.id, f]))
    assert.equal(byId.size, REQCOON_FLAVORS.length, "flavor IDs must be unique")
    for (const flavor of REQCOON_FLAVORS) {
      const specimen = flavor.renderSpecimen()
      for (const childId of flavor.children ?? []) {
        assert.ok(byId.has(childId), `dangling child ID "${childId}" inside "${flavor.id}"`)
        assert.ok(
          specimen.includes(`data-part="${childId}"`),
          `parent "${flavor.id}" specimen must tag child "${childId}" with data-part`,
        )
      }
    }
    // Cycle detection across all section roots.
    const checkNoCycles = (id: string, stack: Set<string>) => {
      assert.ok(!stack.has(id), `cycle detected at flavor "${id}"`)
      stack.add(id)
      const node = byId.get(id)
      for (const cid of node?.children ?? []) checkNoCycles(cid, stack)
      stack.delete(id)
    }
    for (const rootId of Object.values(REQCOON_SECTION_ROOTS)) {
      assert.ok(byId.has(rootId), `section root "${rootId}" must exist in REQCOON_FLAVORS`)
      checkNoCycles(rootId, new Set())
    }

    // Verify all 3 conceptually distinct section triggers open with full breadcrumbs
    // starting with "Reqcoon / <Section>" and support in-place recursive drill-down.
    const titleEl = document.getElementById("infoDialogTitle")
    const backBtn = document.getElementById("infoBackBtn") as HTMLElement
    const bodyEl = document.getElementById("infoDialogBody")
    const layerEl = document.getElementById("infoLayer") as HTMLElement
    const closeBtn = document.getElementById("infoCloseBtn")
    assert.ok(titleEl && backBtn && bodyEl && layerEl && closeBtn, "info dialog controls must exist")

    const sectionTriggers: Array<[string, Element | null]> = [
      ["Main Canvas", document.getElementById("infoBtn")],
      ["Projects Drawer", document.getElementById("projectsInfoBtn")],
      ["Detail Window", document.querySelector(".float-win .float-win-info")],
    ]
    for (const [sectionName, trigger] of sectionTriggers) {
      assert.ok(trigger, `missing info trigger for ${sectionName}`)
      click(window, trigger)
      assert.equal(layerEl.hidden, false, `${sectionName} dialog must open`)
      assert.equal(
        (titleEl.textContent ?? "").replace(/\s+/g, " ").trim(),
        `Reqcoon/${sectionName}`,
        "breadcrumb header must start with Reqcoon / <Section>",
      )
      assert.equal(backBtn.hidden, true, "Back button must stay hidden at root depth")
      assert.ok(bodyEl.querySelector(".lc-info-split"), "must render 2-column anatomy split")
      click(window, closeBtn)
      assert.equal(layerEl.hidden, true, `${sectionName} dialog must close`)
    }

    // Verify multi-level in-place drill-down (Right card -> Left data-part -> breadcrumb jump).
    click(window, document.getElementById("infoBtn")!)
    const ticketBtn = bodyEl.querySelector('[data-drill-id="reqcoon.requirement-ticket"]')
    assert.ok(ticketBtn, "Main Canvas must list Requirement Ticket as a drill-down part")
    click(window, ticketBtn)
    assert.equal(backBtn.hidden, false, "Back button must appear after drilling in")
    assert.equal(
      (titleEl.textContent ?? "").replace(/\s+/g, " ").trim(),
      "Reqcoon/Main Canvas/Requirement Ticket",
    )
    const stubPart = bodyEl.querySelector('[data-part="reqcoon.inspection-stub"]')
    assert.ok(stubPart, "Requirement Ticket specimen must tag inspection stub with data-part")
    click(window, stubPart)
    assert.equal(
      (titleEl.textContent ?? "").replace(/\s+/g, " ").trim(),
      "Reqcoon/Main Canvas/Requirement Ticket/Perforated Inspection Stub",
    )
    const rootCrumb = titleEl.querySelector('[data-crumb-idx="0"]')
    assert.ok(rootCrumb, "ancestor breadcrumb must be clickable")
    click(window, rootCrumb)
    assert.equal(
      (titleEl.textContent ?? "").replace(/\s+/g, " ").trim(),
      "Reqcoon/Main Canvas",
    )
    assert.equal(backBtn.hidden, true, "Back button hides again at root depth")
    click(window, closeBtn)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
