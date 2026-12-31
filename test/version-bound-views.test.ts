import test, { beforeEach } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  buildSystemVersionSnapshot,
  buildTestReport,
  buildVersionView,
  evaluateWorkspace,
  expectedRecordId,
  listAllRecordsForVersion,
  openLocalRecords,
  RECORDS_SCHEMA_VERSION,
  RecordsClient,
  RecordsService,
  renderVersionView,
  startRecordsHttpService,
  type RecordsAuditReportRecord,
  type RecordsReleaseNotesRecord,
  type RecordsSystemVersionRecord,
  type RecordsTestReportRecord,
  type WorkspaceRecords,
} from "../src/index.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { useTestCache } from "./cache-env.js"
import { runCli } from "./cli-helpers.js"
import { click, renderCockpitInDom } from "./dom.js"
import { startCockpitWithRecords } from "./records-service-fixture.js"
import { SAMPLE_ACCESS } from "./records-samples.js"
import { writeConfig } from "./write-config.js"

/**
 * Proves TST-REQ-038, TST-REQ-057, TST-REQ-065:
 * - Active system version and version configuration name in CLI plain-text, CLI JSON, and Web UI.
 * - Choosing a specific system version shows both its latest unit and latest deployment test results.
 * - Audit reports, test reports, and release notes are stored and retrieved bound to their system version.
 */

const RECORDS_CLI = new URL("../src/records/records-cli.js", import.meta.url).pathname

beforeEach(() => {
  useTestCache()
})

function gitIn(cwd: string, args: string[]): string {
  return execFileSync("git", ["-c", "core.hooksPath=", ...args], {
    cwd,
    encoding: "utf8",
  }).trim()
}

interface VersionedWorkspace {
  readonly ws: string
  readonly v1: RecordsSystemVersionRecord
  readonly v2: RecordsSystemVersionRecord
  readonly commit1: string
  readonly commit2: string
}

function makeVersionedWorkspace(): VersionedWorkspace {
  const ws = mkdtempSync(join(tmpdir(), "reqcoon-version-views-"))
  mkdirSync(join(ws, ".reqcoon", "projects"), { recursive: true })
  mkdirSync(join(ws, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(ws, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(ws, "src"), { recursive: true })
  mkdirSync(join(ws, "test"), { recursive: true })

  writeFileSync(join(ws, ".specify", "intent.md"), "# PRQ-ALP-001 — Keep versions traceable\n")
  writeFileSync(
    join(ws, ".specify", "use-cases", "UC-ALP-001.md"),
    "# UC-ALP-001 — Monitor versioned releases\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(ws, ".specify", "system-requirements", "alpha.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-ALP-001 | Alpha exports v. | Test — test/unit.test.ts | UC-ALP-001 | verified |\n",
  )
  writeFileSync(join(ws, "src", "a.ts"), "export const v = 1\n")
  writeFileSync(join(ws, "test", "unit.test.ts"), "console.log('unit')\n")
  writeFileSync(join(ws, "test", "deploy.test.ts"), "console.log('deploy')\n")

  writeConfig(join(ws, ".reqcoon", "projects", "alpha.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", mode: "internal", root: "../.." },
    coverage: { tracked_impl: ["src"] },
    tests: { command: "node -e \"process.exit(0)\"" },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        unit_tests: ["test/unit.test.ts"],
        deployment_tests: ["test/deploy.test.ts"],
      },
    ],
  })
  writeConfig(join(ws, ".reqcoon", "workspace.json"), { workspace: { projects: ["alpha"] } })

  gitIn(ws, ["init", "-q", "-b", "main"])
  gitIn(ws, ["config", "user.name", "Test Author"])
  gitIn(ws, ["config", "user.email", "test-author"])
  gitIn(ws, ["add", "-A"])
  gitIn(ws, ["commit", "-q", "-m", "v1"])
  const commit1 = gitIn(ws, ["rev-parse", "HEAD"])
  const rawV1 = buildSystemVersionSnapshot({
    system: "alpha",
    repositories: [{ name: "the project", path: ws, commit: commit1 }],
    manifestPath: ".reqcoon/projects/alpha.json",
  })
  const v1: RecordsSystemVersionRecord = {
    ...rawV1,
    name: "1.0.0",
    releaseTag: "release/alpha-v1.0.0",
    committedAt: "2026-12-20T10:00:00.000Z",
  }

  writeFileSync(join(ws, "src", "a.ts"), "export const v = 2\n")
  gitIn(ws, ["add", "-A"])
  gitIn(ws, ["commit", "-q", "-m", "v2"])
  const commit2 = gitIn(ws, ["rev-parse", "HEAD"])
  const rawV2 = buildSystemVersionSnapshot({
    system: "alpha",
    repositories: [{ name: "the project", path: ws, commit: commit2 }],
    manifestPath: ".reqcoon/projects/alpha.json",
  })
  const v2: RecordsSystemVersionRecord = {
    ...rawV2,
    name: "2.0.0",
    releaseTag: "release/alpha-v2.0.0",
    committedAt: "2026-12-25T10:00:00.000Z",
  }

  return { ws, v1, v2, commit1, commit2 }
}

function makeAudit(versionId: string, auditedAt: string, result: "aligned" | "drifted" = "aligned"): RecordsAuditReportRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "audit-report" as const,
    systemVersionId: versionId,
    startNode: "SRQ-ALP-001",
    nodes: [{ id: "SRQ-ALP-001", kind: "requirement", hash: "h-1" }],
    result,
    confidence: 92,
    evidence: result === "aligned" ? "Aligned." : "Drifted.",
    differences: result === "drifted" ? [{ evidence: "Mismatch", nodes: ["SRQ-ALP-001"] }] : [],
    auditor: "reqoncile-test",
    auditedAt,
  }
  return { ...base, id: expectedRecordId(base) }
}

function makeReleaseNote(
  versionId: string,
  text: string,
  writtenAt: string,
  supersedes?: string,
): RecordsReleaseNotesRecord {
  const base = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "release-notes" as const,
    systemVersionId: versionId,
    text,
    author: "operator",
    writtenAt,
    ...(supersedes ? { supersedes } : {}),
  }
  return { ...base, id: expectedRecordId(base) }
}

function seedVersionRecords(v1: RecordsSystemVersionRecord, v2: RecordsSystemVersionRecord): {
  readonly auditV1: RecordsAuditReportRecord
  readonly auditV2: RecordsAuditReportRecord
  readonly unitV1Old: RecordsTestReportRecord
  readonly unitV1New: RecordsTestReportRecord
  readonly deployV1: RecordsTestReportRecord
  readonly unitV2: RecordsTestReportRecord
  readonly deployV2Old: RecordsTestReportRecord
  readonly deployV2New: RecordsTestReportRecord
  readonly notesV1: RecordsReleaseNotesRecord
  readonly notesV1Fix: RecordsReleaseNotesRecord
  readonly notesV2: RecordsReleaseNotesRecord
  readonly records: WorkspaceRecords
} {
  const auditV1 = makeAudit(v1.id, "2026-12-20T11:00:00.000Z", "aligned")
  const auditV2 = makeAudit(v2.id, "2026-12-25T11:00:00.000Z", "drifted")

  // v1: older unit failed, newer unit PASSED; latest deployment FAILED
  const unitV1Old = buildTestReport({
    systemVersionId: v1.id,
    kindOfTest: "unit",
    results: [{ name: "SRQ-ALP-001", status: "failed" }],
    ranAt: "2026-12-20T11:05:00.000Z",
    command: "npm test",
  })
  const unitV1New = buildTestReport({
    systemVersionId: v1.id,
    kindOfTest: "unit",
    results: [{ name: "SRQ-ALP-001", status: "passed" }],
    ranAt: "2026-12-20T12:00:00.000Z",
    command: "npm test",
  })
  const deployV1 = buildTestReport({
    systemVersionId: v1.id,
    kindOfTest: "deployment",
    results: [{ name: "SRQ-ALP-001", status: "failed", detail: "board probe red" }],
    ranAt: "2026-12-20T12:15:00.000Z",
    command: "npm run test:deploy",
  })

  // v2: latest unit FAILED; older deployment failed, newer deployment PASSED
  const unitV2 = buildTestReport({
    systemVersionId: v2.id,
    kindOfTest: "unit",
    results: [{ name: "SRQ-ALP-001", status: "failed", detail: "unit regression" }],
    ranAt: "2026-12-25T11:30:00.000Z",
    command: "npm test",
  })
  const deployV2Old = buildTestReport({
    systemVersionId: v2.id,
    kindOfTest: "deployment",
    results: [{ name: "SRQ-ALP-001", status: "failed" }],
    ranAt: "2026-12-25T11:45:00.000Z",
    command: "npm run test:deploy",
  })
  const deployV2New = buildTestReport({
    systemVersionId: v2.id,
    kindOfTest: "deployment",
    results: [{ name: "SRQ-ALP-001", status: "passed" }],
    ranAt: "2026-12-25T12:30:00.000Z",
    command: "npm run test:deploy",
  })

  const notesV1 = makeReleaseNote(v1.id, "Initial 1.0.0 release.", "2026-12-20T13:00:00.000Z")
  const notesV1Fix = makeReleaseNote(v1.id, "Clarified 1.0.0 migration step.", "2026-12-20T14:00:00.000Z", notesV1.id)
  const notesV2 = makeReleaseNote(v2.id, "Alpha 2.0.0 release notes.", "2026-12-25T13:00:00.000Z")

  const records: WorkspaceRecords = {
    available: true,
    systemVersions: [v1, v2],
    auditReports: [auditV1, auditV2],
    testReports: [unitV1Old, unitV1New, deployV1, unitV2, deployV2Old, deployV2New],
    releaseNotes: [notesV1, notesV1Fix, notesV2],
    alignmentReviews: [],
    requirementReviews: [],
    proposals: [],
    proposalDecisions: [],
  }

  return {
    auditV1,
    auditV2,
    unitV1Old,
    unitV1New,
    deployV1,
    unitV2,
    deployV2Old,
    deployV2New,
    notesV1,
    notesV1Fix,
    notesV2,
    records,
  }
}

test("SRQ-REQ-038 & SRQ-REQ-057: choosing a system version shows its configuration name and both latest unit and deployment test results in CLI text, JSON, and Web UI (WF-REQ-01)", async () => {
  const { ws, v1, v2, commit1, commit2 } = makeVersionedWorkspace()
  try {
    const seeded = seedVersionRecords(v1, v2)

    // Store everything in local .reqcoon/records.db so CLI commands read it without a network service.
    const local = await openLocalRecords({ workspaceRoot: ws, clientId: "recorder" })
    try {
      await local.service.putRecord(local.access, v1)
      await local.service.putRecord(local.access, v2)
      await local.service.putRecord(local.access, seeded.unitV1Old)
      await local.service.putRecord(local.access, seeded.unitV1New)
      await local.service.putRecord(local.access, seeded.deployV1)
      await local.service.putRecord(local.access, seeded.unitV2)
      await local.service.putRecord(local.access, seeded.deployV2Old)
      await local.service.putRecord(local.access, seeded.deployV2New)
      await local.service.putRecord(SAMPLE_ACCESS.reqoncile, seeded.auditV1)
      await local.service.putRecord(SAMPLE_ACCESS.reqoncile, seeded.auditV2)
      await local.service.putRecord(SAMPLE_ACCESS.developer, seeded.notesV1)
      await local.service.putRecord(SAMPLE_ACCESS.developer, seeded.notesV1Fix)
      await local.service.putRecord(SAMPLE_ACCESS.developer, seeded.notesV2)
    } finally {
      local.close()
    }

    const env = { ...process.env }
    delete env.REQCOON_RECORDS_URL

    // 1. CLI plain-text output for chosen version 1.0.0 (unit=passed, deployment=failed).
    const cliV1Text = await runCli(["report", "--root", ws, "--system-version", "1.0.0"], { env })
    assert.equal(cliV1Text.code, 0, cliV1Text.stderr)
    assert.match(cliV1Text.stdout, new RegExp(`System version configuration: alpha@1\\.0\\.0 \\(the project@${commit1.slice(0, 7)}\\)`))
    assert.match(cliV1Text.stdout, new RegExp(`version: alpha@1\\.0\\.0 \\(the project@${commit1.slice(0, 7)}\\) \\(${v1.id}\\)`))
    assert.match(cliV1Text.stdout, /tests: unit=passed \(1\/1\) @ 2026-12-20T12:00:00\.000Z, deployment=failed \(0\/1\) @ 2026-12-20T12:15:00\.000Z/)
    assert.match(cliV1Text.stdout, /version records: 1 audit report\(s\), 3 test report\(s\), 2 release note\(s\)/)

    // 2. CLI JSON output for chosen version 2.0.0 (unit=failed, deployment=passed).
    const cliV2Json = await runCli(["report", "--root", ws, "--system-version", "2.0.0", "--json"], { env })
    assert.equal(cliV2Json.code, 0, cliV2Json.stderr)
    const parsedV2 = JSON.parse(cliV2Json.stdout) as ReturnType<typeof evaluateWorkspace>
    assert.equal(parsedV2.versionConfigurationName, `alpha@2.0.0 (the project@${commit2.slice(0, 7)})`)
    const sysV2 = parsedV2.systems[0]!
    assert.equal(sysV2.systemVersion?.id, v2.id)
    assert.equal(sysV2.systemVersion?.configurationName, `alpha@2.0.0 (the project@${commit2.slice(0, 7)})`)
    assert.equal(sysV2.testResultsByKind.unit.status, "failed")
    assert.equal(sysV2.testResultsByKind.unit.ranAt, "2026-12-25T11:30:00.000Z")
    assert.equal(sysV2.testResultsByKind.deployment.status, "passed")
    assert.equal(sysV2.testResultsByKind.deployment.ranAt, "2026-12-25T12:30:00.000Z")
    assert.equal(sysV2.srqs[0]?.unitTestStatus, "failed")
    assert.equal(sysV2.srqs[0]?.deploymentTestStatus, "passed")
    assert.equal(sysV2.versionBindings?.auditReports.length, 1)
    assert.equal(sysV2.versionBindings?.auditReports[0]?.id, seeded.auditV2.id)
    assert.equal(sysV2.versionBindings?.releaseNotes.length, 1)
    assert.equal(sysV2.versionBindings?.releaseNotes[0]?.text, "Alpha 2.0.0 release notes.")

    // 3. Unknown --system-version fails loudly with exit code 2.
    const unknownVer = await runCli(["report", "--root", ws, "--system-version", "9.9.9"], { env })
    assert.equal(unknownVer.code, 2)
    assert.match(unknownVer.stderr, /no stored system version matching "9\.9\.9"/)

    // 4. reqcoon show text output also names the active system version.
    const showText = await runCli(["show", "SRQ-ALP-001", "--root", ws], { env })
    assert.equal(showText.code, 0, showText.stderr)
    assert.match(showText.stdout, new RegExp(`Version: alpha@2\\.0\\.0 \\(the project@${commit2.slice(0, 7)}\\)`))

    // 5. Web UI (DOM + live Cockpit server) shows active version, configuration name, both test kinds, and version records.
    const reportV1 = evaluateWorkspace(ws, undefined, undefined, seeded.records, { selectedVersion: "1.0.0" })
    const win = renderCockpitInDom(ws, seeded.records)
    const doc = win.document
    const canvasBadge = doc.querySelector("[data-active-version]")
    assert.ok(canvasBadge, "main canvas header must display active version badge")
    assert.match(canvasBadge.textContent ?? "", /alpha@2\.0\.0/)

    // Open Project Overview window to verify version chip, unit + deployment chips, version switcher, and bound records.
    const detailsBtn = doc.getElementById("projectDetailsBtn")
    assert.ok(detailsBtn)
    click(win, detailsBtn)
    const verChip = doc.querySelector("[data-system-version]")
    const unitChip = doc.querySelector('[data-test-kind="unit"]')
    const deployChip = doc.querySelector('[data-test-kind="deployment"]')
    const picker = doc.querySelector("[data-version-select]") as HTMLSelectElement | null
    const recordsCard = doc.querySelector("[data-version-records]")
    assert.ok(verChip && unitChip && deployChip && picker && recordsCard)
    assert.match(verChip.textContent ?? "", /alpha@2\.0\.0/)
    assert.doesNotMatch(verChip.textContent ?? "", /system-v\b/)
    assert.match(unitChip.textContent ?? "", /Tests fail/)
    assert.match(deployChip.textContent ?? "", /Tests pass/)
    assert.equal(picker.querySelectorAll("option").length, 2)
    assert.match(recordsCard.textContent ?? "", /Alpha 2\.0\.0 release notes\./)

    // Verify evaluated v1 report also keeps its distinct unit=passed, deployment=failed split.
    assert.equal(reportV1.systems[0]?.testResultsByKind.unit.status, "passed")
    assert.equal(reportV1.systems[0]?.testResultsByKind.deployment.status, "failed")

    // Live Cockpit HTTP endpoint supports ?project=alpha&systemVersion=1.0.0 switching.
    const server = await startCockpitWithRecords(ws)
    try {
      await server.service.putRecord(SAMPLE_ACCESS.recorder, v1)
      await server.service.putRecord(SAMPLE_ACCESS.recorder, v2)
      await server.service.putRecord(SAMPLE_ACCESS.recorder, seeded.unitV1New)
      await server.service.putRecord(SAMPLE_ACCESS.recorder, seeded.deployV1)
      await server.service.putRecord(SAMPLE_ACCESS.recorder, seeded.unitV2)
      await server.service.putRecord(SAMPLE_ACCESS.recorder, seeded.deployV2New)
      await server.service.putRecord(SAMPLE_ACCESS.reqoncile, seeded.auditV1)
      await server.service.putRecord(SAMPLE_ACCESS.developer, seeded.notesV1)

      const cookie = await server.login()
      const resV1 = await fetch(`${server.url}/api/report?project=alpha&systemVersion=1.0.0`, {
        headers: { Cookie: cookie },
      })
      assert.equal(resV1.status, 200)
      const bodyV1 = (await resV1.json()) as ReturnType<typeof evaluateWorkspace>
      assert.equal(bodyV1.systems[0]?.systemVersion?.name, "1.0.0")
      assert.equal(bodyV1.systems[0]?.testResultsByKind.unit.status, "passed")
      assert.equal(bodyV1.systems[0]?.testResultsByKind.deployment.status, "failed")
      assert.equal(bodyV1.systems[0]?.versionBindings?.releaseNotes[0]?.text, "Initial 1.0.0 release.")

      const resV2 = await fetch(`${server.url}/api/report?project=alpha&systemVersion=${encodeURIComponent(v2.id)}`, {
        headers: { Cookie: cookie },
      })
      assert.equal(resV2.status, 200)
      const bodyV2 = (await resV2.json()) as ReturnType<typeof evaluateWorkspace>
      assert.equal(bodyV2.systems[0]?.systemVersion?.name, "2.0.0")
      assert.equal(bodyV2.systems[0]?.testResultsByKind.unit.status, "failed")
      assert.equal(bodyV2.systems[0]?.testResultsByKind.deployment.status, "passed")
      assert.equal(bodyV2.systems[0]?.versionBindings?.releaseNotes.length, 0)
    } finally {
      await server.close()
    }
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("SRQ-REQ-038: CLI plain-text report names release tag, commit, and release configuration name even without records service", async () => {
  const { ws, commit1 } = makeVersionedWorkspace()
  try {
    mkdirSync(join(ws, ".reqcoon"), { recursive: true })
    writeFileSync(
      join(ws, ".reqcoon", "release.json"),
      JSON.stringify({
        name: "board-2026-12-27",
        tag: "release/alpha-2026-12-27",
        revision: commit1,
      }),
    )
    const env = { ...process.env }
    delete env.REQCOON_RECORDS_URL
    const res = await runCli(["report", "--root", ws], { env })
    assert.equal(res.code, 0, res.stderr)
    assert.match(res.stdout, /System version configuration: alpha@board-2026-12-27 \(release\/alpha-2026-12-27@/)
    assert.match(res.stdout, new RegExp(`version: board-2026-12-27 · release/alpha-2026-12-27 \\(${commit1.slice(0, 7)}\\)`))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test("SRQ-REQ-065: audit reports, test reports, and release notes are stored and retrieved strictly bound to their system version over HTTP and CLI", async () => {
  const { ws, v1, v2 } = makeVersionedWorkspace()
  const store = new SqliteRecordsStore(":memory:")
  const service = new RecordsService({ store })
  const accesses = recordsAccessRegistry([
    SAMPLE_ACCESS.recorder,
    SAMPLE_ACCESS.reqoncile,
    SAMPLE_ACCESS.developer,
    SAMPLE_ACCESS.cli,
  ])
  const http = await startRecordsHttpService({ service, accesses })
  try {
    const seeded = seedVersionRecords(v1, v2)
    const recorder = new RecordsClient({ endpoint: http.url, access: SAMPLE_ACCESS.recorder.token })
    const reqoncile = new RecordsClient({ endpoint: http.url, access: SAMPLE_ACCESS.reqoncile.token })
    const developer = new RecordsClient({ endpoint: http.url, access: SAMPLE_ACCESS.developer.token })
    const cliClient = new RecordsClient({ endpoint: http.url, access: SAMPLE_ACCESS.cli.token })

    await recorder.putRecord(v1)
    await recorder.putRecord(v2)
    await reqoncile.putRecord(seeded.auditV1)
    await reqoncile.putRecord(seeded.auditV2)
    await recorder.putRecord(seeded.unitV1New)
    await recorder.putRecord(seeded.deployV1)
    await recorder.putRecord(seeded.unitV2)
    await developer.putRecord(seeded.notesV1)
    await developer.putRecord(seeded.notesV1Fix)
    await developer.putRecord(seeded.notesV2)

    // Retrieve all records bound strictly to v1 via HTTP listRecords({ systemVersionId }).
    const v1Bound = await listAllRecordsForVersion((req) => cliClient.listRecords(req), v1.id)
    const v1View = buildVersionView({ systemVersion: v1, records: v1Bound })
    assert.equal(v1View.auditReports.length, 1)
    assert.equal(v1View.auditReports[0]?.id, seeded.auditV1.id)
    assert.equal(v1View.testReports.length, 2)
    assert.equal(v1View.latestTests.unit?.id, seeded.unitV1New.id)
    assert.equal(v1View.latestTests.deployment?.id, seeded.deployV1.id)
    assert.equal(v1View.releaseNotes.length, 2)
    assert.equal(v1View.releaseNotes[1]?.supersedes, seeded.notesV1.id)
    assert.deepEqual(v1View.missing, [])

    const rendered = renderVersionView(v1View)
    assert.match(rendered, /configuration: alpha@1\.0\.0/)
    assert.match(rendered, /latest unit test: passed/)
    assert.match(rendered, /latest deployment test: failed/)
    assert.match(rendered, /Initial 1\.0\.0 release\./)

    // Also prove local CLI `reqcoon-records release-notes` + `reqcoon-records show --system alpha --name 1.0.0`.
    const env = { ...process.env }
    delete env.REQCOON_RECORDS_URL
    const notesFile = join(ws, "notes.md")
    writeFileSync(notesFile, "Released 1.0.0 via local CLI.\n")

    const local = await openLocalRecords({ workspaceRoot: ws, clientId: "recorder" })
    try {
      await local.service.putRecord(local.access, v1)
      await local.service.putRecord(local.access, seeded.unitV1New)
      await local.service.putRecord(local.access, seeded.deployV1)
      await local.service.putRecord(SAMPLE_ACCESS.reqoncile, seeded.auditV1)
    } finally {
      local.close()
    }

    const rnOut = execFileSync(
      process.execPath,
      [
        RECORDS_CLI,
        "release-notes",
        "--system-version",
        v1.id,
        "--file",
        notesFile,
        "--author",
        "operator",
        "--workspace",
        ws,
      ],
      { cwd: ws, env, encoding: "utf8" },
    )
    assert.match(rnOut, /the release notes are stored/)

    const showOut = execFileSync(
      process.execPath,
      [RECORDS_CLI, "show", "--system", "alpha", "--name", "1.0.0", "--workspace", ws],
      { cwd: ws, env, encoding: "utf8" },
    )
    assert.match(showOut, /configuration: alpha@1\.0\.0/)
    assert.match(showOut, /audit reports \(1\):/)
    assert.match(showOut, /latest unit test: passed/)
    assert.match(showOut, /latest deployment test: failed/)
    assert.match(showOut, /Released 1\.0\.0 via local CLI\./)
  } finally {
    await http.close()
    store.close()
    rmSync(ws, { recursive: true, force: true })
  }
})
