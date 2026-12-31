import { strict as assert } from "node:assert"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { fileURLToPath } from "node:url"
import { parseLocalTermsRows } from "../src/core/ontology-terms.js"
import { evaluateWorkspace } from "../src/core/report.js"

const CLI = fileURLToPath(new URL("../src/cli.js", import.meta.url))

interface ProjectSpecFixture {
  readonly id: string
  readonly prefix: string
  readonly specMarkdown: string
}

function makeTermsWorkspace(
  t: TestContext,
  ontology: unknown | null,
  projects: readonly ProjectSpecFixture[],
): string {
  const root = mkdtempSync(join(tmpdir(), "ontology-terms-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const reqcoonDir = join(root, ".reqcoon")
  mkdirSync(join(reqcoonDir, "projects"), { recursive: true })
  if (ontology !== null) {
    writeFileSync(join(reqcoonDir, "ontology.json"), JSON.stringify(ontology))
  }
  for (const project of projects) {
    writeFileSync(
      join(reqcoonDir, "projects", `${project.id}.json`),
      JSON.stringify({
        system: { id: project.id, name: project.id, prefix: project.prefix, root: `../../${project.id}` },
        links: [],
      }),
    )
    const dir = join(root, project.id, ".specify/system-requirements")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${project.id}.md`), project.specMarkdown)
  }
  return root
}

const sampleOntology = {
  version: 1,
  concepts: [
    {
      id: "worktree",
      label: "worktree",
      scope: "workspace",
      aliases: ["session worktree"],
      definition: "An isolated git working tree bound to a session.",
      srqs: ["SRQ-A-001"],
    },
    {
      id: "room-plan",
      label: "room plan",
      scope: ["a"],
      aliases: ["batch room schedule"],
      definition: "Scheduled windows computed for a batch task.",
      srqs: ["SRQ-A-001"],
    },
  ],
  dependsOn: [],
}

test("SRQ-REQ-094 parseLocalTermsRows extracts cleaned terms and ignores headers, separators, and SRQ rows (WF-REQ-08)", () => {
  const md = [
    "# System requirements",
    "",
    "## Terms",
    "",
    "| Term | Meaning |",
    "|---|---|",
    "| **worktree** | An isolated git working tree bound to a session. |",
    "| `room plan` | Schedule with \\| escaped pipe. |",
    "| *local term* | Strictly local definition. |",
    "",
    "## System requirements",
    "| ID | Requirement | Verification | Serves | State |",
    "| SRQ-A-001 | Do work | Test | UC-A-001 | implemented |",
  ].join("\n")

  assert.deepEqual(parseLocalTermsRows(md), [
    { term: "worktree", meaning: "An isolated git working tree bound to a session." },
    { term: "room plan", meaning: "Schedule with | escaped pipe." },
    { term: "local term", meaning: "Strictly local definition." },
  ])
  assert.deepEqual(parseLocalTermsRows("# No terms here\n"), [])
})

test("SRQ-REQ-094 report emits report-only shadowed-ontology-term warnings with matching vs divergent wording and scope filtering", t => {
  const root = makeTermsWorkspace(t, sampleOntology, [
    {
      id: "a",
      prefix: "A",
      specMarkdown: [
        "# Spec A",
        "## Terms",
        "| Term | Meaning |",
        "|---|---|",
        "| **worktree** | An isolated git working tree bound to a session |",
        "| **Batch  Room  Schedule** | A conflicting local rewording of room plan. |",
        "| **local-only concept** | Defined strictly in project A. |",
        "## System requirements",
        "| ID | Requirement | Verification | Serves | State |",
        "| SRQ-A-001 | Do work | Test | UC-A-001 | implemented |",
      ].join("\n"),
    },
    {
      id: "b",
      prefix: "B",
      specMarkdown: [
        "# Spec B",
        "## Terms",
        "| Term | Meaning |",
        "|---|---|",
        "| **Session Worktree** | Divergent wording in project B. |",
        "| **room plan** | Out-of-scope for project B because room-plan is scoped only to a. |",
        "## System requirements",
        "| ID | Requirement | Verification | Serves | State |",
        "| SRQ-B-001 | Do other work | Test | UC-B-001 | implemented |",
      ].join("\n"),
    },
  ])

  const report = evaluateWorkspace(root)
  assert.equal(report.ontology.state, "valid")
  assert.equal(report.rollup.incidents, 0, "shadowed-ontology-term findings are report-only warnings")

  const sysA = report.systems.find(s => s.id === "a")!
  const hitsA = sysA.findings.filter(f => f.kind === "shadowed-ontology-term")
  assert.equal(hitsA.length, 2)
  assert.equal(hitsA[0]!.severity, "warning")
  assert.equal(hitsA[0]!.nodeId, "worktree")
  assert.equal(hitsA[0]!.path, ".specify/system-requirements/a.md")
  assert.match(hitsA[0]!.message, /worktree/)
  assert.match(hitsA[0]!.message, /matches/)

  assert.equal(hitsA[1]!.nodeId, "room-plan")
  assert.match(hitsA[1]!.message, /Batch  Room  Schedule/)
  assert.match(hitsA[1]!.message, /diverges/)

  const sysB = report.systems.find(s => s.id === "b")!
  const hitsB = sysB.findings.filter(f => f.kind === "shadowed-ontology-term")
  assert.equal(hitsB.length, 1, "out-of-scope project-scoped concept room-plan must not fire in project b")
  assert.equal(hitsB[0]!.nodeId, "worktree")
  assert.equal(hitsB[0]!.path, ".specify/system-requirements/b.md")
  assert.match(hitsB[0]!.message, /Session Worktree/)
  assert.match(hitsB[0]!.message, /diverges/)
})

test("SRQ-REQ-094 ontology --check refuses shadowed local Terms with exit 1 and passes with exit 0 when clean", t => {
  const root = makeTermsWorkspace(t, sampleOntology, [
    {
      id: "a",
      prefix: "A",
      specMarkdown: [
        "# Spec A",
        "## Terms",
        "| Term | Meaning |",
        "|---|---|",
        "| **worktree** | Local shadow in A. |",
        "## System requirements",
        "| ID | Requirement | Verification | Serves | State |",
        "| SRQ-A-001 | Do work | Test | UC-A-001 | implemented |",
      ].join("\n"),
    },
    {
      id: "b",
      prefix: "B",
      specMarkdown: [
        "# Spec B",
        "## Terms",
        "| Term | Meaning |",
        "|---|---|",
        "| **room plan** | Allowed in B because room-plan is scoped only to a. |",
        "| **session worktree** | Shadow via alias in B. |",
        "## System requirements",
        "| ID | Requirement | Verification | Serves | State |",
        "| SRQ-B-001 | Do other work | Test | UC-B-001 | implemented |",
      ].join("\n"),
    },
  ])

  const refused = spawnSync(process.execPath, [CLI, "ontology", "--check", "--root", root], { encoding: "utf8" })
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /a\/\.specify\/system-requirements\/a\.md/)
  assert.match(refused.stderr, /local term "worktree" shadows ontology concept "worktree"/)
  assert.match(refused.stderr, /b\/\.specify\/system-requirements\/b\.md/)
  assert.match(refused.stderr, /local term "session worktree" shadows ontology concept "worktree"/)
  assert.doesNotMatch(refused.stderr, /room-plan/)

  // Removing the two shadowed rows while keeping out-of-scope room plan and local terms passes cleanly.
  writeFileSync(
    join(root, "a/.specify/system-requirements/a.md"),
    [
      "# Spec A",
      "## Terms",
      "| Term | Meaning |",
      "|---|---|",
      "| **local-only term** | Belongs only to A. |",
      "## System requirements",
      "| ID | Requirement | Verification | Serves | State |",
      "| SRQ-A-001 | Do work | Test | UC-A-001 | implemented |",
    ].join("\n"),
  )
  writeFileSync(
    join(root, "b/.specify/system-requirements/b.md"),
    [
      "# Spec B",
      "## Terms",
      "| Term | Meaning |",
      "|---|---|",
      "| **room plan** | Allowed in B because room-plan is scoped only to a. |",
      "## System requirements",
      "| ID | Requirement | Verification | Serves | State |",
      "| SRQ-B-001 | Do other work | Test | UC-B-001 | implemented |",
    ].join("\n"),
  )

  const ok = spawnSync(process.execPath, [CLI, "ontology", "--check", "--root", root], { encoding: "utf8" })
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /Ontology OK/)
  const cleanReport = evaluateWorkspace(root)
  assert.equal(
    cleanReport.systems.flatMap(s => s.findings).filter(f => f.kind === "shadowed-ontology-term").length,
    0,
  )
})

test("SRQ-REQ-094 emits no shadowed-ontology-term finding when ontology is absent or invalid", t => {
  const spec = [
    "# Spec A",
    "## Terms",
    "| Term | Meaning |",
    "|---|---|",
    "| **worktree** | Local definition. |",
    "## System requirements",
    "| ID | Requirement | Verification | Serves | State |",
    "| SRQ-A-001 | Do work | Test | UC-A-001 | implemented |",
  ].join("\n")

  const absentRoot = makeTermsWorkspace(t, null, [{ id: "a", prefix: "A", specMarkdown: spec }])
  const absentReport = evaluateWorkspace(absentRoot)
  assert.equal(absentReport.ontology.state, "absent")
  assert.equal(
    absentReport.systems[0]!.findings.filter(f => f.kind === "shadowed-ontology-term").length,
    0,
  )

  const invalidRoot = makeTermsWorkspace(t, { version: 99 }, [{ id: "a", prefix: "A", specMarkdown: spec }])
  const invalidReport = evaluateWorkspace(invalidRoot)
  assert.equal(invalidReport.ontology.state, "invalid")
  assert.equal(
    invalidReport.systems[0]!.findings.filter(f => f.kind === "shadowed-ontology-term").length,
    0,
  )
})
