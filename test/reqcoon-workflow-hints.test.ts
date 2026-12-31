import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  MAX_DETAILED_WORKFLOWS,
  buildChainPropagationInstruction,
  buildWorkflowEdgeIndex,
  findWorkflowsForConnections,
  formatWorkflowHintLines,
  type ChainReport,
  type ChainWorkflowRef,
} from "../src/index.js"

/**
 * Reqcoon-owned WF-* workflow hint indexing, worktree resolution, compact anti-noise bounds,
 * and zero-workflow silence tests (`SRQ-RIZ-009`, `SRQ-REQ-097`).
 */

function createTempGitRepoWithWorktree(): {
  readonly baseDir: string
  readonly primaryDir: string
  readonly worktreeDir: string
  readonly cleanup: () => void
} {
  const baseDir = mkdtempSync(join(tmpdir(), "reqcoon-wf-wt-"))
  const primaryDir = join(baseDir, "primary")
  const worktreeDir = join(baseDir, "linked-wt")
  mkdirSync(join(primaryDir, "pkg", "src"), { recursive: true })
  mkdirSync(join(primaryDir, "pkg", "test"), { recursive: true })
  writeFileSync(join(primaryDir, "pkg", "src", "bridge.ts"), "export const bridge = true\n")
  writeFileSync(join(primaryDir, "pkg", "test", "wf-proof.test.ts"), "// WF-WOT-01\n")
  writeFileSync(join(primaryDir, "pkg", "WORKFLOWS.md"), "# Workflows\n")

  const git = (cwd: string, args: readonly string[]): void => {
    execFileSync("git", ["-C", cwd, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", ...args], {
      stdio: "ignore",
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test",
      },
    })
  }
  git(primaryDir, ["init", "-q"])
  git(primaryDir, ["add", "."])
  git(primaryDir, ["commit", "-q", "-m", "init"])
  git(primaryDir, ["worktree", "add", "-q", "-b", "wt-branch", worktreeDir])
  return {
    baseDir,
    primaryDir,
    worktreeDir,
    cleanup: () => rmSync(baseDir, { recursive: true, force: true }),
  }
}

function buildWorkflowReport(workspaceRoot = "/workspace/repo"): ChainReport {
  return {
    workspaceRoot,
    systems: [
      {
        id: "wotter",
        name: "wotter",
        mode: "internal",
        rootDir: `${workspaceRoot}/pkg`,
        manifestPath: `${workspaceRoot}/.reqcoon/projects/wotter.json`,
        prqs: [
          {
            id: "PRQ-WOT-001",
            title: "Keep workstation healthy",
            directUcs: [
              { id: "UC-WOT-001", title: "Triage", file: ".specify/use-cases/UC-WOT-001.md", prqs: ["PRQ-WOT-001"] },
              { id: "UC-WOT-002", title: "Inspect", file: ".specify/use-cases/UC-WOT-002.md", prqs: ["PRQ-WOT-001"] },
            ],
          },
        ],
        srqs: [
          {
            id: "SRQ-WOT-001",
            requirement: "Create a rattorney task from triage.",
            alignmentState: "aligned",
            serves: ["UC-WOT-001"],
            impl: [{ path: "src/bridge.ts", exists: true }],
          },
        ],
        workflows: [
          {
            id: "WF-WOT-01",
            title: "Triage and create task",
            kind: "ui",
            file: "WORKFLOWS.md",
            tracesTo: ["UC-WOT-001", "SRQ-WOT-001"],
            proofs: [{ path: "test/wf-proof.test.ts", exists: true, tagged: true }],
            connections: [
              { from: "user", to: "wotter", type: "http" },
              { from: "wotter", to: "rattorney", type: "cli" },
            ],
          },
          {
            id: "WF-WOT-02",
            title: "Check status from CLI",
            kind: "cli",
            file: "WORKFLOWS.md",
            tracesTo: ["SRQ-WOT-001"],
            proofs: [{ path: "test/cli-proof.test.ts", exists: true, tagged: true }],
            connections: [],
          },
          {
            id: "WF-WOT-03",
            kind: "release-ops",
            file: "WORKFLOWS.md",
            tracesTo: ["UC-WOT-002"],
          },
        ],
      },
    ],
  }
}

test("reqcoon workflow hints index SRQ/UC/proof files, resolve linked worktrees, and match map edges (WF-REQ-06)", () => {
  const fixture = createTempGitRepoWithWorktree()
  try {
    const report = buildWorkflowReport(fixture.primaryDir)
    const wtBridge = join(fixture.worktreeDir, "pkg", "src", "bridge.ts")
    const inst = buildChainPropagationInstruction(wtBridge, report, { mode: "read" })
    assert.ok(inst)
    assert.deepEqual(inst.workflows.map((w) => w.id), ["WF-WOT-01", "WF-WOT-02"])
    assert.match(inst.text, /WF-WOT-01 \[ui\]/)
    assert.match(inst.text, /test\/wf-proof\.test\.ts/)
    assert.match(inst.text, /wotter -> rattorney \(cli\)/)

    // Proof test file surfaces the workflow it proves.
    const proofHit = buildChainPropagationInstruction(join(fixture.worktreeDir, "pkg", "test", "wf-proof.test.ts"), report, { mode: "read" })
    assert.ok(proofHit)
    assert.deepEqual(proofHit.workflows.map((w) => w.id), ["WF-WOT-01"])

    // Direct UC document touch resolves workflows tracing that UC.
    const ucHit = buildChainPropagationInstruction(".specify/use-cases/UC-WOT-002.md", report, { mode: "read" })
    assert.ok(ucHit)
    assert.deepEqual(ucHit.workflows.map((w) => w.id), ["WF-WOT-03"])

    // Map edge index matches normalized connections.
    const edgeIndex = buildWorkflowEdgeIndex(report)
    const matches = findWorkflowsForConnections(edgeIndex, [{ from: "wotter-pro", to: "rattorney", type: "cli" }])
    assert.deepEqual(matches.map((w) => w.id), ["WF-WOT-01"])
  } finally {
    fixture.cleanup()
  }
})

test("reqcoon workflow hints summarize > 10 workflows compactly and stay silent on zero-workflow projects", () => {
  const many: ChainWorkflowRef[] = Array.from({ length: MAX_DETAILED_WORKFLOWS + 3 }, (_, i) => ({
    systemId: "demo",
    system: "demo",
    id: `WF-DEM-${String(i + 1).padStart(2, "0")}`,
    kind: "cli",
    tracesTo: [],
    proofs: [],
    connections: [],
  }))
  const formatted = formatWorkflowHintLines(many)
  assert.equal(formatted.summarized, true)
  assert.equal(formatted.lines.length, 1)
  assert.match(formatted.lines[0]!, /\+3 more/)

  const zeroReport: ChainReport = {
    workspaceRoot: "/repo",
    systems: [
      {
        id: "demo",
        name: "demo",
        mode: "internal",
        rootDir: "/repo",
        srqs: [{ id: "SRQ-DEM-001", impl: [{ path: "src/api.ts", exists: true }] }],
        workflows: [],
      },
    ],
  }
  const inst = buildChainPropagationInstruction("src/api.ts", zeroReport, { mode: "read" })
  assert.ok(inst)
  assert.doesNotMatch(inst.text, /workflow/i)
})

test("reqcoon workflow hints surface cross-project workflows from declared dependencies with owner identity", () => {
  const report: ChainReport = {
    workspaceRoot: "/workspace/repo",
    systems: [
      {
        id: "hub",
        name: "hub",
        mode: "internal",
        rootDir: "/workspace/repo/projects/hub",
        dependencies: [{ target: "target" }],
        workflows: [
          {
            id: "WF-HUB-01",
            title: "Orchestrate target",
            kind: "agent",
            file: "WORKFLOWS.md",
            tracesTo: ["SRQ-TRG-001"],
            proofs: [{ path: "test/hub.test.ts", exists: true, tagged: true }],
            connections: [],
          },
        ],
      },
      {
        id: "rogue",
        name: "rogue",
        mode: "internal",
        rootDir: "/workspace/repo/projects/rogue",
        dependencies: [],
        workflows: [
          {
            id: "WF-ROG-01",
            title: "Undeclared cross trace",
            kind: "agent",
            file: "WORKFLOWS.md",
            tracesTo: ["SRQ-TRG-001"],
            proofs: [{ path: "test/rogue.test.ts", exists: true, tagged: true }],
            connections: [],
          },
        ],
      },
      {
        id: "target",
        name: "target",
        mode: "internal",
        rootDir: "/workspace/repo/projects/target",
        prqs: [
          {
            id: "PRQ-TRG-001",
            title: "Target",
            directUcs: [
              { id: "UC-TRG-001", title: "Handle request", file: ".specify/use-cases/UC-TRG-001.md", prqs: ["PRQ-TRG-001"] },
            ],
          },
        ],
        srqs: [
          {
            id: "SRQ-TRG-001",
            requirement: "Target handles orchestrated requests.",
            alignmentState: "aligned",
            serves: ["UC-TRG-001"],
            impl: [{ path: "src/target.ts", exists: true }],
          },
        ],
        workflows: [],
      },
    ],
  }

  const inst = buildChainPropagationInstruction("projects/target/src/target.ts", report, { mode: "edit" })
  assert.ok(inst)
  assert.deepEqual(inst.workflows.map((w) => w.id), ["WF-HUB-01"])
  assert.equal(inst.workflows[0]!.systemId, "hub")
  assert.match(inst.text, /WF-HUB-01 \[agent\] \(hub\)/)
  assert.match(inst.text, /proof test\(s\) \(hub\): test\/hub\.test\.ts/)
  assert.doesNotMatch(inst.text, /WF-ROG-01/)
})
