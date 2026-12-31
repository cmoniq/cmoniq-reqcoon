import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { evaluateWorkspace } from "../src/core/report.js"
import { runCli } from "./cli-helpers.js"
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

test("TST-REQ-066: reports a registered project as missing when its root folder does not exist (WF-REQ-08)", () => {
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

test("TST-REQ-066: CLI report prints [missing] when a registered project root or requirements folder does not exist", async () => {
  const missingRootWorkspace = makeWorkspace({
    system: {
      id: "ghost",
      name: "ghost",
      prefix: "GHT",
      root: "../../does-not-exist",
    },
  })
  const missingRootResult = await runCli(["report", "--root", missingRootWorkspace])
  assert.equal(missingRootResult.code, 0, missingRootResult.stderr)
  assert.match(missingRootResult.stdout, /- ghost \(ghost\): \[missing\] project folder does not exist:/)
  assert.match(missingRootResult.stdout, /\[INCIDENT\] ghost: project folder does not exist:/)

  const missingRequirementsWorkspace = makeWorkspace({
    system: {
      id: "ghost",
      name: "ghost",
      prefix: "GHT",
      root: "../../empty-project",
    },
  })
  mkdirSync(join(missingRequirementsWorkspace, "empty-project"), { recursive: true })
  const missingRequirementsResult = await runCli(["report", "--root", missingRequirementsWorkspace])
  assert.equal(missingRequirementsResult.code, 0, missingRequirementsResult.stderr)
  assert.match(
    missingRequirementsResult.stdout,
    /- ghost \(ghost\): \[missing\] requirements folder does not exist under/,
  )
  assert.match(missingRequirementsResult.stdout, /\[INCIDENT\] ghost: requirements folder does not exist under/)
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

test("TST-REQ-100: the workflow check names a project without a folder as not checked and reports no finding for its workflow files", async () => {
  const root = makeWorkspace({
    system: { id: "ghost", name: "ghost", prefix: "GHT", root: "../../does-not-exist" },
    paths: { workflows: "WORKFLOWS.md" },
  })
  const result = await runCli(["workflows", "--check", "--root", root])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /\[ghost\] not checked: project folder does not exist/)
  assert.doesNotMatch(result.stdout, /Declared workflow file missing/)
})

test("TST-REQ-100: a workflow file that is missing in an existing project folder stays a finding", async () => {
  const root = makeWorkspace({
    system: { id: "ghost", name: "ghost", prefix: "GHT", root: "../../empty-project" },
    paths: { workflows: "WORKFLOWS.md" },
  })
  mkdirSync(join(root, "empty-project"), { recursive: true })
  const result = await runCli(["workflows", "--check", "--root", root])
  assert.equal(result.code, 1)
  assert.match(result.stdout, /Declared workflow file missing: WORKFLOWS.md/)
})
