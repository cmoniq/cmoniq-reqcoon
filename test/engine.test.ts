import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import {
  discoverWorkspaceManifests,
  evaluateSystem,
  evaluateWorkspace,
  loadSystemManifest,
} from "../src/index.js"
import { auditReportFor, recordsWithAudits, recordsWithAlignmentReviews } from "./records-helper.js"

type DirectorySnapshotEntry =
  | { readonly kind: "dir"; readonly path: string }
  | { readonly kind: "file"; readonly path: string; readonly sha256: string; readonly content: Buffer }

function snapshotDirectoryTree(rootDir: string): readonly DirectorySnapshotEntry[] {
  const entries: DirectorySnapshotEntry[] = []
  const visit = (dir: string): void => {
    const children = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of children) {
      const fullPath = join(dir, entry.name)
      const relPath = relative(rootDir, fullPath)
      if (entry.isDirectory()) {
        entries.push({ kind: "dir", path: relPath })
        visit(fullPath)
      } else if (entry.isFile()) {
        const content = readFileSync(fullPath)
        const sha256 = createHash("sha256").update(content).digest("hex")
        entries.push({ kind: "file", path: relPath, sha256, content })
      } else {
        throw new Error(`Unexpected entry type in target repository snapshot: ${relPath}`)
      }
    }
  }
  visit(rootDir)
  return entries
}

/**
 * Proves TST-REQ-001, TST-REQ-003, TST-REQ-005, TST-REQ-007 — the system requirements whose proof this suite carries.
 */
function setupFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "align-test-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src/core.ts"), "export const x = 1\n")
  writeFileSync(join(dir, "src/orphan.ts"), "export const stray = 2\n")
  writeFileSync(join(dir, "test/core.test.ts"), "console.log('ok')\n")

  writeFileSync(
    join(dir, ".specify/intent.md"),
    `---\ndraft_state: accepted\n---\n# PRQ-FOO-001 — Keep Foo reliable\n`,
  )
  writeFileSync(
    join(dir, ".specify/epics/EPI-FOO-001.md"),
    `# EPI-FOO-001 — Core reliability\n**Purpose:** Core stays verified.\n**Required by:** [PRQ-FOO-001](../intent.md)\n`,
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-FOO-001.md"),
    `# UC-FOO-001 — Run core safely\n**Required by:** [PRQ-FOO-001](../intent.md)\n**Epic:** [EPI-FOO-001](../epics/EPI-FOO-001.md)\n**Realised by:** \`src/core.ts\`\n`,
  )
  writeFileSync(
    join(dir, ".specify/system-requirements/core.md"),
    `# System requirements\n\n| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-FOO-001 | Core exports x. | Test — test/core.test.ts | UC-FOO-001 | verified |\n| SRQ-FOO-002 | Future feature y. | Test — pending | UC-FOO-001 | open |\n`,
  )
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "foo",
      name: "Foo Service",
      prefix: "FOO",
      colour: "info",
      description: "Test system",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-FOO-001",
        impl: ["src/core.ts"],
        tests: ["test/core.test.ts"],
        docs: [".specify/system-requirements/core.md"]
      }
    ],
    dependencies: [
      {
        target: "bar",
        kind: "uses",
        srq: "SRQ-FOO-001",
        note: "Uses Bar"
      }
    ]
  })
  return dir
}

test("manifest + artefact parser + orphan detection + hash staleness + unaligned-change incident", () => {
  const dir = setupFixture()
  try {
    const manifest = loadSystemManifest(join(dir, "alignment.json"))
    const r1 = evaluateSystem(manifest)

    assert.equal(r1.prqs.length, 1)
    assert.equal(r1.prqs[0]!.epics.length, 1)
    assert.equal(r1.prqs[0]!.epics[0]!.ucs.length, 1)
    assert.equal(r1.srqs.length, 2)
    assert.equal(r1.srqs[0]!.alignmentState, "stale") // never attested yet
    assert.equal(r1.srqs[1]!.alignmentState, "unimplemented")
    assert.equal(r1.rollup.orphanImpl, 1) // src/orphan.ts unclaimed
    assert.equal(r1.reverseImpl.find((x) => x.path === "src/orphan.ts")?.orphan, true)

    // The human reviews the requirement -> the machine keeps its own state: the review is
    // the decision of the developer, never a verdict of the agent.
    const s1 = r1.srqs[0]!
    const reviews = recordsWithAlignmentReviews([
      {
        system: manifest.id,
        srq: s1.id,
        status: "fulfilled",
        reviewedAt: new Date().toISOString(),
        reviewer: "baseline",
        srqHash: s1.srqHash,
        implHash: s1.implHash,
        testHash: s1.testHash,
        docHash: s1.docHash,
      },
    ])
    const r2 = evaluateSystem(manifest, undefined, undefined, reviews)
    assert.equal(r2.srqs[0]!.alignmentState, "stale") // never audited
    assert.equal(r2.srqs[0]!.alignmentReview.human, "fulfilled")
    assert.equal(r2.srqs[0]!.unalignedChangeIncident, false)

    // The audit of the requirement settles it: the verdict of the machine.
    const audits = recordsWithAudits([auditReportFor(s1, { system: manifest.id })])
    const r3 = evaluateSystem(manifest, undefined, undefined, audits)
    assert.equal(r3.srqs[0]!.alignmentState, "aligned")
    assert.equal(r3.srqs[0]!.alignmentReview.human, "unreviewed")
    assert.equal(r3.srqs[0]!.unalignedChangeIncident, false)

    // Mutate IMPL without changing SRQ or DOC -> deterministically flips to stale + unaligned-change incident!
    writeFileSync(join(dir, "src/core.ts"), "export const x = 2 // changed without updating SRQ\n")
    const r4 = evaluateSystem(manifest, undefined, undefined, audits)
    assert.equal(r4.srqs[0]!.alignmentState, "stale")
    assert.equal(r4.srqs[0]!.unalignedChangeIncident, true)
    assert.equal(r4.findings.some((f) => f.kind === "unaligned-change" && f.nodeId === "SRQ-FOO-001"), true)

    // Workspace report surfaces cross-system edges cleanly
    const ws = evaluateWorkspace(dir)
    assert.equal(ws.systems.length, 1)
    assert.equal(ws.edges.length, 1)
    assert.equal(ws.edges[0]!.to, "bar")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("central .reqcoon/projects discovery + external mode skips orphan scan and keeps target repo clean", () => {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-central-"))
  try {
    mkdirSync(join(ws, ".reqcoon/projects"), { recursive: true })
    mkdirSync(join(ws, "ext-repo/src"), { recursive: true })
    mkdirSync(join(ws, "ext-slice/epics"), { recursive: true })
    mkdirSync(join(ws, "ext-slice/use-cases"), { recursive: true })
    mkdirSync(join(ws, "ext-slice/system-requirements"), { recursive: true })

    writeFileSync(join(ws, "ext-repo/src/touched.ts"), "export const ok = true\n")
    writeFileSync(join(ws, "ext-repo/src/unrelated-file.ts"), "export const other = 1\n")
    writeFileSync(join(ws, "ext-slice/intent.md"), "# PRQ-FOO-001 — External contribution slice\n")
    writeFileSync(join(ws, "ext-slice/epics/EPI-FOO-001.md"), "# EPI-FOO-001 — Slice epic\n**Required by:** PRQ-FOO-001\n")
    writeFileSync(join(ws, "ext-slice/use-cases/UC-FOO-001.md"), "# UC-FOO-001 — Slice UC\n**Required by:** PRQ-FOO-001\n**Epic:** EPI-FOO-001\n")
    writeFileSync(
      join(ws, "ext-slice/system-requirements/slice.md"),
      "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-EXT-001 | Touched module works. | Test | UC-FOO-001 | verified |\n",
    )

    const extRepoDir = join(ws, "ext-repo")
    const beforeSnapshot = snapshotDirectoryTree(extRepoDir)
    assert.deepEqual(
      beforeSnapshot.map((entry) => `${entry.kind}:${entry.path}`),
      ["dir:src", "file:src/touched.ts", "file:src/unrelated-file.ts"],
    )

    writeConfig(join(ws, ".reqcoon/projects/ext.json"), {
      system: {
        id: "ext",
        name: "ext",
        mode: "external",
        root: "../../ext-repo",
        tracked_impl: ["src"]
      },
      paths: {
        base: "../ext-slice"
      },
      links: [
        {
          srq: "SRQ-EXT-001",
          impl: ["src/touched.ts"]
        }
      ]
    })

    const discovered = discoverWorkspaceManifests(ws)
    assert.deepEqual(discovered, [join(ws, ".reqcoon/projects/ext.json")])

    const report = evaluateWorkspace(ws)
    assert.equal(report.systems.length, 1)
    const ext = report.systems[0]!
    assert.equal(ext.mode, "external")
    assert.equal(ext.rollup.orphanImpl, 0) // unrelated-file.ts is NOT flagged as orphan!

    const manifest = loadSystemManifest(ext.manifestPath)
    assert.ok(manifest.paths.reviews!.includes(".reqcoon"))
    assert.ok(!manifest.paths.reviews!.includes("ext-repo"))

    // SRQ-REQ-001: central registration and evaluation leave the target repository byte-for-byte unchanged.
    const afterSnapshot = snapshotDirectoryTree(extRepoDir)
    assert.deepEqual(afterSnapshot, beforeSnapshot)
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})
