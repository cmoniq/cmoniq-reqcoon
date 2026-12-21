import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { evaluateWorkspace } from "../src/core/report.js"
import { writeConfig } from "./write-config.js"

const tempDirs: string[] = []

after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

function makeWorkspace(manifest: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-missing-"))
  tempDirs.push(root)
  mkdirSync(join(root, ".reqcoon", "projects"), { recursive: true })
  writeConfig(join(root, ".reqcoon", "workspace.json"), { workspace: { projects: ["ghost"] } })
  writeConfig(join(root, ".reqcoon", "projects", "ghost.json"), manifest)
  return root
}

test("TST-REQ-066: reports a registered project as missing when its root folder does not exist", () => {
  const root = makeWorkspace({
    system: {
      id: "ghost",
      name: "ghost",
      prefix: "GHT",
      root: "../../does-not-exist",
    },
  })
  const report = evaluateWorkspace(root)
  const sys = report.systems[0]
  assert.ok(sys)
  assert.equal(sys.missing, true)
  assert.ok(sys.findings.some((f) => f.kind === "missing-project" && f.severity === "incident"))
})

test("TST-REQ-066: reports a registered project as missing when its requirements folder does not exist", () => {
  const root = makeWorkspace({
    system: {
      id: "ghost",
      name: "ghost",
      prefix: "GHT",
      root: "../../empty-project",
    },
  })
  mkdirSync(join(root, "empty-project"), { recursive: true })
  const report = evaluateWorkspace(root)
  const sys = report.systems[0]
  assert.ok(sys)
  assert.equal(sys.missing, true)
  assert.ok(sys.findings.some((f) => f.kind === "missing-project" && f.severity === "incident"))
})

test("TST-REQ-071: shows a requirement with neither human nor agentic requirement review as unreviewed", () => {
  const root = makeWorkspace({
    system: {
      id: "ghost",
      name: "ghost",
      prefix: "GHT",
      root: "../../present-project",
    },
  })
  const proj = join(root, "present-project")
  mkdirSync(join(proj, ".specify", "system-requirements"), { recursive: true })
  writeFileSync(
    join(proj, ".specify", "system-requirements", "ghost.md"),
    `---
title: "Ghost SRQs"
---
| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-GHT-001 | ghost shall answer health checks. | Test — unit | UC-GHT-001 | open |
`,
    "utf8",
  )
  const report = evaluateWorkspace(root, undefined, undefined, {
    available: true,
    systemVersions: [],
    alignmentReviews: [],
    requirementReviews: [],
    auditReports: [],
    testReports: [],
    releaseNotes: [],
    proposals: [],
    proposalDecisions: [],
  })
  const sys = report.systems[0]
  assert.ok(sys)
  assert.equal(sys.missing, undefined)
  assert.equal(sys.srqs[0]?.requirementReview.state, "unreviewed")
})
