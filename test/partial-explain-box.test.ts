/**
 * The explain box of a partly built requirement.
 *
 * The state `partial` says: required, and only partly built. The box of a requirement
 * tells the reader what its state means - so the box of a partly built requirement
 * names what is built and what is missing, instead of saying that the requirement is
 * waiting to be implemented.
 *
 * The box is drawn by the client script, so the check renders the Cockpit into a DOM
 * and opens the window of the requirement.
 * Proves TST-REQ-010, TST-REQ-026, TST-REQ-034 — the system requirements whose proof this suite carries.
 */
import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { click, renderCockpitInDom } from "./dom.js"

/** The requirement that is only partly built, and what its verification says. */
const PARTIAL_SRQ = "SRQ-ALP-003"
const WHAT_IS_BUILT = "the parser is there"
const WHAT_IS_MISSING = "the report and the audit"

/** The requirement that is not built at all. */
const OPEN_SRQ = "SRQ-ALP-004"

/** The partly built requirement whose verification does not name the two halves. */
const SILENT_PARTIAL_SRQ = "SRQ-ALP-005"

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"
const SRQ_ROWS =
  `${SRQ_HEADER}` +
  `| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |\n` +
  `| ${PARTIAL_SRQ} | The feature grows. | Test — Partly built: ${WHAT_IS_BUILT}. Missing: ${WHAT_IS_MISSING}. | UC-ALP-001 | partial |\n` +
  `| ${OPEN_SRQ} | The feature is planned. | Test — test/a.test.ts | UC-ALP-001 | open |\n` +
  `| ${SILENT_PARTIAL_SRQ} | The feature grows quietly. | Test — test/a.test.ts | UC-ALP-001 | partial |\n`

/**
 * A workspace with a partly built requirement and one that is not built at all.
 *
 * The rows carry the state in their last column and the two halves in their
 * verification - that is where the box reads them from.
 */
function makeWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-explain-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep the core reliable\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Purpose:** The core stays verified.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )
  writeFileSync(join(dir, ".specify/system-requirements/core.md"), SRQ_ROWS)

  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      mode: "internal",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"]
      }
    ]
  })

  return dir
}

/**
 * The text of the explain box of a requirement.
 *
 * The window of the requirement opens above the page; the box sits in it. The Cockpit
 * is rendered anew for every requirement, so the box found is the one of that
 * requirement.
 */
function explainBoxOf(workspaceRoot: string, srqId: string): string {
  const window = renderCockpitInDom(workspaceRoot)
  const document = window.document
  const details = document.querySelector(`#chainSvg .node-open[data-kind="SRQ"][data-id="${srqId}"]`)
  assert.ok(details, `the card of ${srqId} must carry its details button`)
  click(window, details)
  const box = document.querySelector(".explain-box")
  assert.ok(box, `the window of ${srqId} must carry its explain box`)
  return box.textContent ?? ""
}

test("the box of a partly built requirement names what is built and what is missing", () => {
  const dir = makeWorkspace()
  try {
    const text = explainBoxOf(dir, PARTIAL_SRQ)

    assert.match(text, /Partly built/, "the box says that the requirement is partly built")
    assert.match(text, /What is built:/, "the box names what is built")
    assert.match(text, new RegExp(WHAT_IS_BUILT), "the box names what is built")
    assert.match(text, /What is missing:/, "the box names what is missing")
    assert.match(text, new RegExp(WHAT_IS_MISSING), "the box names what is missing")
    assert.doesNotMatch(
      text,
      /not built yet/,
      "a partly built requirement is not waiting to be built",
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the box of a partly built requirement without the halves points at the verification", () => {
  const dir = makeWorkspace()
  try {
    const text = explainBoxOf(dir, SILENT_PARTIAL_SRQ)

    assert.match(text, /Partly built/, "the box says that the requirement is partly built")
    assert.match(
      text,
      /written in the verification above/,
      "the box points at the verification that holds the halves",
    )
    assert.doesNotMatch(text, /not built yet/, "a partly built requirement is not waiting to be built")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("the box of a requirement that is not built keeps its old wording", () => {
  const dir = makeWorkspace()
  try {
    const text = explainBoxOf(dir, OPEN_SRQ)

    assert.match(text, /Planned \(not built yet\)/, "a requirement that is not built is planned")
    assert.doesNotMatch(text, /Partly built/, "it is not partly built")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
