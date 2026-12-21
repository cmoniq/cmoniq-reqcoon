import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { writeConfig } from "./write-config.js"

/**
 * The workspace the tests of the review use.
 *
 * It holds two requirements: one that is built (`SRQ-DEM-001`) and one whose file is
 * missing (`SRQ-DEM-002`) — the second one is what a fulfilment must never be granted to.
 */
export function makeReviewWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "align-review-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-DEM-001 — Demo\n")
  writeFileSync(join(dir, ".specify/epics/EPI-DEM-001.md"), "# EPI-DEM-001 — Demo Epic\n**Required by:** PRQ-DEM-001\n")
  writeFileSync(join(dir, ".specify/use-cases/UC-DEM-001.md"), "# UC-DEM-001 — Demo UC\n**Required by:** PRQ-DEM-001\n**Epic:** EPI-DEM-001\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-DEM-001 | Demo works. | Test | UC-DEM-001 | verified |\n" +
      "| SRQ-DEM-002 | Demo is broken. | Test | UC-DEM-001 | verified |\n",
  )
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      tracked_impl: ["src"],
    },
    links: [
      { srq: "SRQ-DEM-001", impl: ["src/a.ts"] },
      { srq: "SRQ-DEM-002", impl: ["src/missing.ts"] },
    ],
  })
  return dir
}
