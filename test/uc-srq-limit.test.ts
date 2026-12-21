import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateSystem, loadSystemManifest } from "../src/index.js"
import { UC_MAX_SRQS } from "../src/core/findings.js"

const SRQ_HEADER = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"

function makeFixture(srqCount: number): { dir: string; manifestPath: string } {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-uc-limit-"))
  const base = join(dir, ".specify")
  mkdirSync(join(base, "intent"), { recursive: true })
  mkdirSync(join(base, "epics"), { recursive: true })
  mkdirSync(join(base, "use-cases"), { recursive: true })
  mkdirSync(join(base, "system-requirements"), { recursive: true })

  writeFileSync(join(base, "intent/PRQ-LIM-001.md"), "# PRQ-LIM-001 — Keep UCs focused\n")
  writeFileSync(
    join(base, "epics/EPI-LIM-001.md"),
    "# EPI-LIM-001 — UC sizing\n**Required by:** PRQ-LIM-001\n",
  )
  writeFileSync(
    join(base, "use-cases/UC-LIM-001.md"),
    "# UC-LIM-001 — Sized use case\n**Epic:** EPI-LIM-001\n**Required by:** PRQ-LIM-001\n",
  )

  const rows = Array.from({ length: srqCount }, (_, i) => {
    const n = String(i + 1).padStart(3, "0")
    return `| SRQ-LIM-${n} | System shall perform action ${n}. | Test — unit | UC-LIM-001 | implemented |`
  }).join("\n")

  writeFileSync(
    join(base, "system-requirements/limit.md"),
    `# System requirements\n\n${SRQ_HEADER}${rows}\n`,
  )

  const manifestPath = join(dir, "alignment.json")
  writeConfig(manifestPath, {
    system: {
      id: "limit-test",
      name: "limit-test",
      prefix: "LIM",
      mode: "internal"
    }
  })
  return { dir, manifestPath }
}

test("emits no oversized-uc warning at the boundary of 7 SRQs", () => {
  const fx = makeFixture(UC_MAX_SRQS)
  try {
    const report = evaluateSystem(loadSystemManifest(fx.manifestPath))
    const oversized = report.findings.filter((f) => f.kind === "oversized-uc")
    assert.equal(oversized.length, 0)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("emits an oversized-uc warning when a UC has more than 7 SRQs", () => {
  const fx = makeFixture(UC_MAX_SRQS + 1)
  try {
    const report = evaluateSystem(loadSystemManifest(fx.manifestPath))
    const finding = report.findings.find((f) => f.kind === "oversized-uc")
    assert.ok(finding, "a UC served by 8 SRQs must emit an oversized-uc warning")
    assert.equal(finding.severity, "warning")
    assert.equal(finding.nodeId, "UC-LIM-001")
    assert.match(finding.message, /8 SRQs/)
    assert.match(finding.message, /maximum of 7/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
