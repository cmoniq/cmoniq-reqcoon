import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildSystemVersionSnapshot, RecordsSnapshotError } from "../src/records/snapshot.js"
import { GitReadError, resolveCommitSha, resolveRepositoryRoot } from "../src/records/git.js"
import { sha256Text } from "../src/core/hash.js"
import { extractTermsSection } from "../src/core/srq-terms.js"

/**
 * The snapshot of a system version, made from a real repository.
 *
 * The repository is invented: a manifest, one requirement, one implementation and one
 * test. The test shows that the snapshot comes from the commit and not from the working
 * folder.
 * Proves TST-REQ-065 — the system requirements whose proof this suite carries.
 */

/** A repository with one requirement, one implementation and one test. */
function makeRepository(): { readonly path: string; readonly commit: string } {
  const path = mkdtempSync(join(tmpdir(), "reqcoon-records-snapshot-"))
  const git = (args: string[]): string =>
    execFileSync("git", ["-C", path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], {
      encoding: "utf8",
    })

  mkdirSync(join(path, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(path, "src"), { recursive: true })
  mkdirSync(join(path, "test"), { recursive: true })

  writeConfig(join(path, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-DEM-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"]
      }
    ]
  })
  writeFileSync(
    join(path, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | A test proves it. | UC-DEM-001 | verified |\n",
  )
  writeFileSync(join(path, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(path, "test/a.test.ts"), "import { a } from '../src/a.ts'\n")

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

/**
 * A repository whose manifest lies in a subdirectory.
 *
 * The workspace of Reqcoon keeps the manifests of the projects in one folder, and every
 * manifest names the root of its project relative to that folder. The snapshot reads the
 * repository, so it has to find the files of the project in the repository.
 */
function makeWorkspaceRepository(): { readonly path: string; readonly commit: string } {
  const path = mkdtempSync(join(tmpdir(), "reqcoon-records-workspace-"))
  const git = (args: string[]): string =>
    execFileSync("git", ["-C", path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], {
      encoding: "utf8",
    })

  mkdirSync(join(path, ".reqcoon/projects"), { recursive: true })
  mkdirSync(join(path, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(path, "src"), { recursive: true })
  mkdirSync(join(path, "test"), { recursive: true })

  writeConfig(join(path, ".reqcoon/projects/demo.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      root: "../..",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-DEM-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"]
      }
    ]
  })
  writeFileSync(
    join(path, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | A test proves it. | UC-DEM-001 | verified |\n",
  )
  writeFileSync(join(path, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(path, "test/a.test.ts"), "import { a } from '../src/a.ts'\n")

  git(["init", "-q"])
  mkdirSync(join(path, ".no-hooks"), { recursive: true })
  git(["config", "core.hooksPath", join(path, ".no-hooks")])
  git(["add", "-A"])
  git(["commit", "-q", "-m", "the first version"])
  const commit = git(["rev-parse", "HEAD"]).trim()
  return { path, commit }
}

test("the snapshot of a project whose manifest lies in a subdirectory holds the nodes of the project (WF-REQ-10)", () => {
  const repo = makeWorkspaceRepository()
  try {
    const record = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path }],
      manifestPath: ".reqcoon/projects/demo.json",
    })
    const ids = (record.snapshot?.nodes ?? []).map((node) => node.id)
    assert.ok(ids.includes("SRQ-DEM-001"), `the requirement is a node: ${JSON.stringify(ids)}`)
    assert.ok(ids.includes("src/a.ts"), `the implementation is a node: ${JSON.stringify(ids)}`)
    assert.ok(ids.includes("test/a.test.ts"), `the test is a node: ${JSON.stringify(ids)}`)
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("the same commits always give the same snapshot", () => {
  const repo = makeRepository()
  try {
    const options = {
      system: "demo",
      repositories: [{ name: "demo", path: repo.path }],
      manifestPath: "alignment.json",
    }
    const first = buildSystemVersionSnapshot(options)
    const second = buildSystemVersionSnapshot(options)
    assert.equal(first.id, second.id)
    assert.deepEqual(first.snapshot?.nodes, second.snapshot?.nodes)
    assert.equal(first.commits[0]?.commit, repo.commit)
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("uncommitted, untracked and ignored files never get in", () => {
  const repo = makeRepository()
  try {
    const options = {
      system: "demo",
      repositories: [{ name: "demo", path: repo.path }],
      manifestPath: "alignment.json",
    }
    const before = buildSystemVersionSnapshot(options)

    // An uncommitted change of a file that the snapshot holds.
    writeFileSync(join(repo.path, "src/a.ts"), "export const a = 2\n")
    // An untracked file.
    writeFileSync(join(repo.path, "src/untracked.ts"), "export const b = 3\n")
    // An ignored file.
    writeFileSync(join(repo.path, ".gitignore"), "src/ignored.ts\n")
    writeFileSync(join(repo.path, "src/ignored.ts"), "export const c = 4\n")

    const after = buildSystemVersionSnapshot(options)
    assert.deepEqual(after.snapshot?.nodes, before.snapshot?.nodes)
    const ids = (after.snapshot?.nodes ?? []).map((node) => node.id)
    assert.ok(!ids.includes("src/untracked.ts"))
    assert.ok(!ids.includes("src/ignored.ts"))
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("the snapshot holds the text of a requirement and never the content of a file", () => {
  const repo = makeRepository()
  try {
    const record = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path }],
      manifestPath: "alignment.json",
    })
    const nodes = record.snapshot?.nodes ?? []
    const requirement = nodes.find((node) => node.id === "SRQ-DEM-001")
    assert.ok(requirement)
    assert.equal(requirement.text, "Demo works.\nA test proves it.")
    const implementation = nodes.find((node) => node.id === "src/a.ts")
    assert.ok(implementation)
    assert.equal(implementation.text, undefined)
    assert.ok(!JSON.stringify(record).includes("export const a = 1"))
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a missing repository or commit is an error", () => {
  const repo = makeRepository()
  try {
    assert.throws(
      () =>
        buildSystemVersionSnapshot({
          system: "demo",
          repositories: [{ name: "demo", path: repo.path, commit: "0".repeat(40) }],
          manifestPath: "alignment.json",
        }),
      (error: unknown) => error instanceof GitReadError,
    )
    assert.throws(
      () =>
        buildSystemVersionSnapshot({
          system: "demo",
          repositories: [{ name: "demo", path: join(repo.path, "nowhere") }],
          manifestPath: "alignment.json",
        }),
      (error: unknown) => error instanceof GitReadError,
    )
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a missing git binary fails loudly instead of claiming the path is not a git repository", () => {
  const repo = makeRepository()
  const savedPath = process.env.PATH
  try {
    process.env.PATH = ""
    assert.throws(
      () => resolveRepositoryRoot(repo.path),
      (error: unknown) =>
        error instanceof GitReadError &&
        /git could not be executed/i.test(error.message) &&
        /ENOENT/i.test(error.message),
    )
    assert.throws(
      () => resolveCommitSha(repo.path, "HEAD"),
      (error: unknown) =>
        error instanceof GitReadError &&
        /git could not be executed/i.test(error.message) &&
        /ENOENT/i.test(error.message),
    )
  } finally {
    process.env.PATH = savedPath
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("the head of the branch is stored as the commit it points to", () => {
  const repo = makeRepository()
  try {
    const head = resolveCommitSha(repo.path, "HEAD")
    const record = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path, commit: "HEAD" }],
      manifestPath: "alignment.json",
    })
    assert.equal(record.commits[0]?.commit, head)
    assert.equal(record.commits[0]?.commit.length, 40)
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("a snapshot that carries a credential is not built", () => {
  const repo = makeRepository()
  // The literal of the secret is written in parts, so that this test file does not carry
  // the very secret that it looks for.
  const secret = "sk-" + "abcdefghijklmnopqrstuvwxyz012345"
  try {
    writeFileSync(
      join(repo.path, ".specify/system-requirements/demo.md"),
      `| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | The payload key is ${secret}. | A test proves it. | UC-DEM-001 | verified |\n`,
    )
    execFileSync("git", ["-C", repo.path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "add", "-A"])
    execFileSync("git", ["-C", repo.path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-q", "-m", "the secret"])
    assert.throws(
      () =>
        buildSystemVersionSnapshot({
          system: "demo",
          repositories: [{ name: "demo", path: repo.path }],
          manifestPath: "alignment.json",
        }),
      (error: unknown) => error instanceof RecordsSnapshotError,
    )
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})

test("requirement snapshot nodes carry termsHash and change when ## Terms changes", () => {
  const repo = makeRepository()
  try {
    const withoutTerms = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path }],
      manifestPath: "alignment.json",
    })
    const reqWithoutTerms = withoutTerms.snapshot?.nodes.find((n) => n.id === "SRQ-DEM-001")
    const implNode = withoutTerms.snapshot?.nodes.find((n) => n.id === "src/a.ts")
    assert.equal(reqWithoutTerms?.termsHash, sha256Text(""))
    assert.equal(implNode?.termsHash, undefined)

    const withTermsSpec = [
      "## Terms",
      "",
      "| Term | Meaning |",
      "|---|---|",
      "| **demo** | the sample project |",
      "",
      "| ID | Requirement | Verification | Serves | State |",
      "|---|---|---|---|---|",
      "| SRQ-DEM-001 | Demo works. | A test proves it. | UC-DEM-001 | verified |",
      "",
    ].join("\n")
    writeFileSync(join(repo.path, ".specify/system-requirements/demo.md"), withTermsSpec)
    execFileSync("git", ["-C", repo.path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "add", "-A"])
    execFileSync("git", ["-C", repo.path, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-q", "-m", "add terms"])

    const withTerms = buildSystemVersionSnapshot({
      system: "demo",
      repositories: [{ name: "demo", path: repo.path }],
      manifestPath: "alignment.json",
    })
    const reqWithTerms = withTerms.snapshot?.nodes.find((n) => n.id === "SRQ-DEM-001")
    assert.equal(reqWithTerms?.termsHash, sha256Text(extractTermsSection(withTermsSpec)))
    assert.notEqual(reqWithTerms?.termsHash, reqWithoutTerms?.termsHash)
  } finally {
    rmSync(repo.path, { recursive: true, force: true })
  }
})
