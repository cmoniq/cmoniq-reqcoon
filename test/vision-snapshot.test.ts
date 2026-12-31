import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import { hashNodeContent } from "../src/core/hash.js"
import type { RecordsSystemVersionRecord } from "../src/records/model.js"

/**
 * The vision statements and the product requirements in a snapshot of a system version.
 *
 * The repository is invented: a manifest, one requirement, one vision statement and two
 * product requirements — one that names the vision, one that names none. The test shows
 * that the intent of the project is a node of the snapshot, and that a changed intent
 * gives a new hash while the earlier snapshot keeps the hash it had.
 * Proves SRQ-REQ-086 — the system requirement whose proof this suite carries.
 */

/** The page of the vision statement of the demo. */
const VISION_PAGE = [
  "---",
  "draft_state: verified",
  "---",
  "",
  "# VIS-DEM-001 — The vision of the demo",
  "",
  "The demo serves the people who ask it a question.",
  "",
].join("\n")

/** The page of the product requirement that names the vision statement. */
const PRQ_PAGE = [
  "# PRQ-DEM-001 — The first product requirement",
  "",
  "**Vision:** VIS-DEM-001",
  "",
  "The people who ask the demo a question get an answer they can use.",
  "",
].join("\n")

/** The page of the product requirement that names no vision statement. */
const PRQ_WITHOUT_VISION_PAGE = [
  "# PRQ-DEM-002 — The second product requirement",
  "",
  "The people who ask the demo a question get a report they can read.",
  "",
].join("\n")

/** A repository with one requirement, one vision statement and two product requirements. */
function makeRepository(): { readonly path: string; readonly commit: string } {
  const path = mkdtempSync(join(tmpdir(), "reqcoon-vision-snapshot-"))
  const git = (args: string[]): string =>
    execFileSync("git", ["-C", path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], {
      encoding: "utf8",
    })

  mkdirSync(join(path, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(path, ".specify/vision"), { recursive: true })
  mkdirSync(join(path, ".specify/intent"), { recursive: true })

  writeConfig(join(path, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      tracked_impl: ["src"],
    },
    links: [
      {
        srq: "SRQ-DEM-001",
        impl: [],
        tests: [],
      }
    ],
  })
  writeFileSync(
    join(path, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | A test proves it. | UC-DEM-001 | verified |\n",
  )
  writeFileSync(join(path, ".specify/vision/VIS-DEM-001.md"), VISION_PAGE)
  writeFileSync(join(path, ".specify/intent/PRQ-DEM-001.md"), PRQ_PAGE)
  writeFileSync(join(path, ".specify/intent/PRQ-DEM-002.md"), PRQ_WITHOUT_VISION_PAGE)

  git(["init", "-q"])
  // The hooks of the machine are global, and they guard the real repository. The invented
  // repository of the test has nothing to guard, so it gets a path without hooks.
  mkdirSync(join(path, ".no-hooks"), { recursive: true })
  git(["config", "core.hooksPath", join(path, ".no-hooks")])
  git(["add", "-A"])
  git(["commit", "-q", "-m", "the first version"])
  const commit = git(["rev-parse", "HEAD"]).trim()
  return { path, commit }
}

/** Commit a change of the repository of the test. */
function commit(repoPath: string, message: string): void {
  const git = (args: string[]): void => {
    execFileSync("git", ["-C", repoPath, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], {
      encoding: "utf8",
    })
  }
  git(["add", "-A"])
  git(["commit", "-q", "-m", message])
}

/** The node of an id, or a failure that names the ids the snapshot holds. */
function nodeOf(record: RecordsSystemVersionRecord, id: string) {
  const node = (record.snapshot?.nodes ?? []).find((candidate) => candidate.id === id)
  assert.ok(node, `the snapshot holds ${id}: ${JSON.stringify((record.snapshot?.nodes ?? []).map((n) => n.id))}`)
  return node
}

/** The snapshot of the repository of the test, at its head. */
function snapshotOf(path: string): RecordsSystemVersionRecord {
  return buildSystemVersionSnapshot({
    system: "demo",
    repositories: [{ name: "demo", path }],
    manifestPath: "alignment.json",
  })
}

test("the snapshot holds the vision statements and the product requirements of the project (WF-REQ-10)", () => {
  const repo = makeRepository()
  try {
    const record = snapshotOf(repo.path)

    const vision = nodeOf(record, "VIS-DEM-001")
    assert.equal(vision.kind, "vision")
    assert.ok(vision.text?.includes("The demo serves the people who ask it a question."))
    assert.equal(vision.hash, hashNodeContent(vision.text ?? ""))

    const prq = nodeOf(record, "PRQ-DEM-001")
    assert.equal(prq.kind, "prq")
    assert.ok(prq.text?.includes("get an answer they can use"))
    assert.equal(prq.hash, hashNodeContent(prq.text ?? ""))

    // The requirement rows are still nodes of the snapshot.
    assert.equal(nodeOf(record, "SRQ-DEM-001").kind, "requirement")
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a product requirement is linked upward to the vision statement it names", () => {
  const repo = makeRepository()
  try {
    const record = snapshotOf(repo.path)

    assert.deepEqual(nodeOf(record, "PRQ-DEM-001").links, ["VIS-DEM-001"])
    assert.deepEqual(nodeOf(record, "VIS-DEM-001").links, ["PRQ-DEM-001"])
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a product requirement without a vision statement is a node of the snapshot", () => {
  const repo = makeRepository()
  try {
    const record = snapshotOf(repo.path)

    const prq = nodeOf(record, "PRQ-DEM-002")
    assert.equal(prq.kind, "prq")
    assert.deepEqual(prq.links ?? [], [])
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("the manifest may name the folders of the vision statements and of the product requirements", () => {
  const repo = makeRepository()
  try {
    mkdirSync(join(repo.path, "docs/vision"), { recursive: true })
    mkdirSync(join(repo.path, "docs/intent"), { recursive: true })
    writeFileSync(join(repo.path, "docs/vision/VIS-DEM-001.md"), VISION_PAGE)
    writeFileSync(join(repo.path, "docs/intent/PRQ-DEM-001.md"), PRQ_PAGE)
    writeConfig(join(repo.path, "alignment.json"), {
      system: {
        id: "demo",
        name: "Demo",
        prefix: "DEM",
        tracked_impl: ["src"],
      },
      paths: {
        vision: "docs/vision",
        intent: "docs/intent",
      },
      links: [
        {
          srq: "SRQ-DEM-001",
          impl: [],
          tests: [],
        }
      ],
    })
    commit(repo.path, "the folders of the intent")

    const record = snapshotOf(repo.path)

    assert.equal(nodeOf(record, "VIS-DEM-001").kind, "vision")
    assert.equal(nodeOf(record, "PRQ-DEM-001").kind, "prq")
    assert.deepEqual(nodeOf(record, "PRQ-DEM-001").links, ["VIS-DEM-001"])
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a changed vision statement gives a new hash while the earlier snapshot keeps its own", () => {
  const repo = makeRepository()
  try {
    const before = snapshotOf(repo.path)
    const hashBefore = nodeOf(before, "VIS-DEM-001").hash

    writeFileSync(
      join(repo.path, ".specify/vision/VIS-DEM-001.md"),
      VISION_PAGE.replace("The demo serves the people who ask it a question.", "The demo serves the people who ask it a question, and it tells them why."),
    )
    commit(repo.path, "a changed vision statement")

    const after = snapshotOf(repo.path)
    assert.notEqual(nodeOf(after, "VIS-DEM-001").hash, hashBefore)
    // The snapshot of the earlier commit keeps the hash it had: the assessment that was
    // bound to it stays bound to the intent that was judged.
    const earlier = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path, commit: repo.commit }],
      manifestPath: "alignment.json",
    })
    assert.equal(nodeOf(earlier, "VIS-DEM-001").hash, hashBefore)
    // A changed intent is a new baseline: the version of the system is another one.
    assert.notEqual(after.id, before.id)
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a changed product requirement gives a new hash while the earlier snapshot keeps its own", () => {
  const repo = makeRepository()
  try {
    const before = snapshotOf(repo.path)
    const hashBefore = nodeOf(before, "PRQ-DEM-001").hash

    writeFileSync(
      join(repo.path, ".specify/intent/PRQ-DEM-001.md"),
      PRQ_PAGE.replace("get an answer they can use", "get an answer they can use at once"),
    )
    commit(repo.path, "a changed product requirement")

    const after = snapshotOf(repo.path)
    assert.notEqual(nodeOf(after, "PRQ-DEM-001").hash, hashBefore)
    const earlier = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path, commit: repo.commit }],
      manifestPath: "alignment.json",
    })
    assert.equal(nodeOf(earlier, "PRQ-DEM-001").hash, hashBefore)
    assert.notEqual(after.id, before.id)
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})
