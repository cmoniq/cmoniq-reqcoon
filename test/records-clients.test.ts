import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { evaluateSystem, loadSystemManifest, type SystemManifest, type WorkspaceAlignmentReport } from "../src/index.js"
import { RecordsClient } from "../src/records/client.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../src/records/model.js"
import { alignmentReviewRecord } from "./records-helper.js"
import { startCockpitWithRecords, type CockpitWithRecords } from "./records-service-fixture.js"

/**
 * The clients of the service of the records, side by side.
 *
 * The Cockpit, the command line and the agents read the records from the same service and
 * must show the same facts. Without the service they still read the requirements and the
 * links from the checkout, and they say that the records are unavailable — never that
 * nobody reviewed anything.
 *
 * The users of Reqcoon are part of the test: the plugin of the harness, the conditional instruction of the
 * instruction injection and the search of the attorney name the commands they need, and
 * the test runs the commands the real code names.
 */

const SRQ_ROWS = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |
`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
}

/** A workspace with one system and one requirement. */
function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-clients-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, "docs/req.md"), "# The core\n")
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
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"],
        docs: ["docs/req.md"]
      }
    ]
  })

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")) }
}

/** The command line of this package — the one the users run. */
const CLI_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js")

const execFileAsync = promisify(execFile)

/**
 * Run the command line and return what it printed.
 *
 * The command line runs asynchronously on purpose: the service of the records lives in
 * this very process, and a synchronous child process would block the event loop that
 * has to answer the requests of the child — the child would wait for a service that
 * cannot answer while it waits.
 */
async function runCli(args: readonly string[], env: NodeJS.ProcessEnv = {}): Promise<string> {
  const { stdout } = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  })
  return stdout
}

/** The environment of a client that talks to the service of the fixture. */
function serviceEnv(cockpit: CockpitWithRecords): NodeJS.ProcessEnv {
  return {
    REQCOON_RECORDS_URL: cockpit.recordsUrl,
    REQCOON_RECORDS_ACCESS_DIR: cockpit.accessDirectory,
  }
}

/** The review and the version of the system, as the service holds them. */
async function fillService(fx: Fixture, cockpit: CockpitWithRecords): Promise<string> {
  const node = evaluateSystem(fx.manifest, fx.dir).srqs.find((s) => s.id === "SRQ-ALP-001")
  assert.ok(node, "the requirement must be part of the report")

  const developer = new RecordsClient({
    endpoint: cockpit.recordsUrl,
    access: cockpit.accessToken,
  })
  await developer.putRecord(
    alignmentReviewRecord({
      system: fx.manifest.id,
      srq: node.id,
      status: "fulfilled",
      reviewedAt: "2026-11-27T10:00:00.000Z",
      reviewer: "simon",
      srqHash: node.srqHash,
      implHash: node.implHash,
      testHash: node.testHash,
      docHash: node.docHash,
    }),
  )

  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "system-version" as const,
    system: fx.manifest.id,
    name: "alpha-1",
    commits: [{ repository: "alpha", commit: "0123456789abcdef0123456789abcdef01234567" }],
  }
  const version = { id: expectedRecordId(content), ...content }
  const recorder = new RecordsClient({
    endpoint: cockpit.recordsUrl,
    access: cockpit.recorderToken,
  })
  const stored = await recorder.putRecord(version)
  assert.equal(stored.outcome, "stored", "the version must be stored in the service")
  return version.id
}

test("the Cockpit, the command line and an agent show the same records and the same version", async () => {
  const fx = setupFixture()
  const cockpit = await startCockpitWithRecords(fx.dir)
  try {
    const versionId = await fillService(fx, cockpit)

    // The Cockpit: the records are only for the developer that is logged in.
    const cookie = await cockpit.login()
    const answer = await fetch(`${cockpit.url}/api/report`, { headers: { Cookie: cookie } })
    assert.equal(answer.status, 200)
    const cockpitReport = (await answer.json()) as WorkspaceAlignmentReport
    const cockpitSystem = cockpitReport.systems[0]
    assert.ok(cockpitSystem)
    assert.equal(cockpitSystem.srqs[0]?.alignmentReview.human, "fulfilled")
    assert.equal(cockpitSystem.systemVersion?.id, versionId)

    // The command line reads the same service and shows the same facts.
    const cliReport = JSON.parse(
      await runCli(["report", "--root", fx.dir, "--json"], serviceEnv(cockpit)),
    ) as WorkspaceAlignmentReport
    const cliSystem = cliReport.systems[0]
    assert.ok(cliSystem)
    assert.equal(cliSystem.srqs[0]?.alignmentReview.human, "fulfilled")
    assert.equal(cliSystem.systemVersion?.id, versionId)

    // An agent reads the same service and shows the same facts. The bridge serves the
    // allowlisted projects only, so the fixture asks for its own project.
    const drift = JSON.parse(
      await runCli(["bridge", "drift", "--root", fx.dir, "--allow", "alpha"], serviceEnv(cockpit)),
    ) as {
      projects: readonly {
        id: string
        state: {
          available: boolean
          systemVersion?: { id: string; name?: string }
          versionUnknown: boolean
          missing: readonly string[]
        }
      }[]
    }
    const project = drift.projects.find((p) => p.id === "alpha")
    assert.ok(project, "the agent must see the system")
    assert.equal(project.state.available, true)
    assert.equal(project.state.versionUnknown, false)
    assert.equal(project.state.systemVersion?.id, versionId)
    assert.equal(project.state.systemVersion?.name, "alpha-1")
  } finally {
    await cockpit.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("without the service and without a cache the requirements and the links work and the records are unavailable", async () => {
  const fx = setupFixture()
  // The cache of the local machine may hold the records of another run: this run wants
  // to see what a client sees when there is neither a service nor a cache.
  const cacheDir = mkdtempSync(join(tmpdir(), "reqcoon-cache-empty-"))
  try {
    const report = JSON.parse(
      await runCli(["report", "--root", fx.dir, "--json"], { REQCOON_CACHE_DIR: cacheDir }),
    ) as WorkspaceAlignmentReport
    const system = report.systems[0]
    assert.ok(system)

    // The requirements and the links come from the checkout: they are there without the
    // service.
    assert.equal(system.srqs.length, 1)
    assert.equal(system.srqs[0]?.id, "SRQ-ALP-001")
    assert.equal(system.srqs[0]?.impl[0]?.path, "src/a.ts")
    assert.equal(system.srqs[0]?.tests[0]?.path, "test/a.test.ts")
    assert.equal(system.srqs[0]?.docs[0]?.path, "docs/req.md")
    assert.equal(system.prqs.length, 1)

    // The records are unavailable: nobody could read the answers.
    assert.equal(system.srqs[0]?.alignmentReview.human, "unavailable")
    assert.equal(system.rollup.humanAlignmentUnavailable, 1)
    assert.equal(system.rollup.humanAlignmentUnreviewed, 0)
    assert.equal(system.systemVersion, undefined)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
    rmSync(cacheDir, { recursive: true, force: true })
  }
})

test("the users of Reqcoon keep working without a connection", async () => {
  const fx = setupFixture()
  try {
    // The plugin of the harness runs the report and needs a JSON object.
    const out = await runCli(["report", "--root", fx.dir, "--json"])
    assert.ok(out.trim().startsWith("{"), "the report of the plugin must be a JSON object")
    const report = JSON.parse(out) as WorkspaceAlignmentReport

    // The conditional instruction of the instruction injection reads these fields of the report:
    // its index of the report, built in chain-index.ts, is where every one of them is read.
    // Skip sibling source checks when running inside a standalone checkout without sibling repos.
    const instruction = readSibling("rizzstructions", "src/conditional-instructions/chain-index.ts")
    if (instruction !== "") {
      for (const field of ["prqs", "unattachedUcs", "srqs", "reverseImpl"]) {
        assert.match(instruction, new RegExp(`\\.${field}\\b`), `the conditional instruction must read the field "${field}"`)
      }
    }
    const system = report.systems[0]
    assert.ok(system)
    assert.ok(Array.isArray(system.prqs))
    assert.ok(Array.isArray(system.unattachedUcs))
    assert.ok(Array.isArray(system.srqs))
    assert.ok(Array.isArray(system.reverseImpl))

    // The attorney and the conditional instruction tell their agents to run these two commands.
    const attorney = readSibling("rattorney", "src/core/requirement-search.ts")
    const instructionOfTheSearch = readSibling(
      "rizzstructions",
      "src/conditional-instructions/requirement-identification.ts",
    )
    for (const source of [attorney, instructionOfTheSearch].filter((text) => text !== "")) {
      assert.match(source, /reqcoon\s+search\b/, "the source must name the search of Reqcoon")
      assert.match(source, /reqcoon\s+show\b/, "the source must name the show of Reqcoon")
    }

    const search = await runCli(["search", "--root", fx.dir, "--project", "alpha", "core", "exports"])
    assert.match(search, /SRQ-ALP-001/, "the search must find the requirement")

    const shown = await runCli(["show", "--root", fx.dir, "SRQ-ALP-001", "--chain", "--tests"])
    assert.match(shown, /SRQ-ALP-001/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("no code reads or writes the old files any more, except the import that reads the reviews", async () => {
  const fx = setupFixture()
  const cockpit = await startCockpitWithRecords(fx.dir)
  try {
    // The old files are on disk: the import may read the reviews, nothing else may.
    const oldReviews = join(fx.dir, ".alignment/reviews/alpha.json")
    mkdirSync(join(fx.dir, ".alignment/reviews"), { recursive: true })
    writeFileSync(
      oldReviews,
      JSON.stringify({
        schemaVersion: 1,
        system: "alpha",
        reviews: {
          "SRQ-ALP-001": {
            status: "fulfilled",
            reviewedAt: "2026-11-20T10:00:00.000Z",
            reviewer: "simon",
            srqHash: "a",
            implHash: "b",
            testHash: "c",
            docHash: "d",
          },
        },
      }),
    )
    const oldAttestations = join(fx.dir, ".alignment/attestations.json")
    writeFileSync(oldAttestations, JSON.stringify({ schemaVersion: 1, system: "alpha", attestations: {} }))
    mkdirSync(join(fx.dir, ".reqoncile/audits"), { recursive: true })
    writeFileSync(join(fx.dir, ".reqoncile/audits/alpha.json"), JSON.stringify({ audits: [] }))
    const reviewsBefore = readFileSync(oldReviews, "utf8")

    // The report reads neither the old reviews nor the old attestations nor the old audits.
    const report = JSON.parse(
      await runCli(["report", "--root", fx.dir, "--json"], serviceEnv(cockpit)),
    ) as WorkspaceAlignmentReport
    const system = report.systems[0]
    assert.ok(system)
    assert.equal(system.srqs[0]?.alignmentReview.human, "unreviewed", "the old review file is not a review")
    assert.equal(system.reqoncile?.auditedCount, 0, "the old audit file is not an audit")

    // The Cockpit writes its review into the service and into no file.
    const cookie = await cockpit.login()
    const answer = await fetch(`${cockpit.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": cockpit.csrfToken, Cookie: cookie },
      body: JSON.stringify({ systemId: "alpha", srqIds: ["SRQ-ALP-001"], status: "fulfilled" }),
    })
    assert.equal(answer.status, 200)
    assert.equal(readFileSync(oldReviews, "utf8"), reviewsBefore, "the old review file is never rewritten")
    assert.equal(existsSync(join(fx.dir, ".reqcoon/reviews/alpha.json")), false)

    // The writers of the old files are gone: no source may bring them back.
    const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
    for (const file of sourceFiles(join(packageRoot, "src"))) {
      const text = readFileSync(file, "utf8")
      for (const helper of [
        "upsertHumanReviews",
        "writeHumanReviewFile",
        "upsertAttestations",
        "writeAttestationFile",
        "readAttestationFile",
      ]) {
        assert.doesNotMatch(text, new RegExp(`\\b${helper}\\b`), `${file} must not write the old files`)
      }
      // The attestations are gone with the switch: only the import may name them, and it
      // names them to say that it does not import them.
      if (file !== join(packageRoot, "src", "records", "review-import.ts")) {
        assert.doesNotMatch(text, /attestation/i, `${file} must not speak of the old attestations`)
      }
    }
  } finally {
    await cockpit.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

/** The source of a sibling package, when it is there. */
function readSibling(packageName: string, relative: string): string {
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "..",
    packageName,
    relative,
  )
  if (!existsSync(path)) return ""
  return readFileSync(path, "utf8")
}

/** Every source file of a directory. */
function sourceFiles(directory: string): readonly string[] {
  const files: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...sourceFiles(path))
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) files.push(path)
  }
  return files
}
