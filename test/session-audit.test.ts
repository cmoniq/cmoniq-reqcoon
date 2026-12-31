import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import vm from "node:vm"
import {
  buildSessionAuditRecord,
  evaluateSystem,
  evaluateWorkspace,
  expectedRecordId,
  loadSystemManifest,
  RECORDS_SCHEMA_VERSION,
  RecordsService,
  renderCockpitHtml,
  reqcoonCheckDrift,
  reqcoonListGaps,
  reqcoonProjectSummary,
  reqcoonShow,
  startRecordsHttpService,
  validateRecordsRecord,
  type RecordsAccess,
  type RecordsSystemVersionRecord,
  type SystemManifest,
} from "../src/index.js"
import { makeRecordsToken, recordsAccessRegistry } from "../src/records/access-config.js"
import { RecordsForbiddenError, RecordsNotFoundError } from "../src/records/errors.js"
import { offlineStore, queueRecord } from "../src/records/offline-cache.js"
import { syncRecordsService } from "../src/records/records-sync.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import { buildVersionView, renderVersionView } from "../src/records/version-view.js"
import { REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import {
  alignmentReviewRecord,
  auditReportFor,
  emptyRecords,
} from "./records-helper.js"
import { SAMPLE_ACCESS, sampleAccess, sampleSessionAudit } from "./records-samples.js"
import { writeConfig } from "./write-config.js"

/**
 * Tests for parallel interactive `session-audit` stand-in records (SRQ-REQ-095):
 * schema validation, role access & scoping, SQLite/HTTP/outbox persistence, Layer 2
 * stand-in evaluation, human-review staleness, Cockpit UI rendering, MCP bridge, and
 * version view.
 */

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
}

function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-session-audit-"))
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/core.ts"), "export const version = 1\nexport function run() { return version }\n")
  writeFileSync(join(dir, "test/core.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, "docs/guide.md"), "# Guide\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep alpha aligned\n")
  writeFileSync(join(dir, ".specify/use-cases/UC-ALP-001.md"), "# UC-ALP-001 — Run alpha\n**Required by:** PRQ-ALP-001\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/core.md"),
    [
      "| ID | Requirement | Verification | Serves | State |",
      "|---|---|---|---|---|",
      "| SRQ-ALP-001 | Alpha exports version and run. | Test — test/core.test.ts | UC-ALP-001 | verified |",
      "",
    ].join("\n"),
  )
  writeConfig(join(dir, "alignment.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", tracked_impl: ["src"] },
    links: [{ srq: "SRQ-ALP-001", impl: ["src/core.ts"], tests: ["test/core.test.ts"], docs: ["docs/guide.md"] }],
  })
  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")) }
}

function runClientFunctions(
  script: string,
  names: readonly string[],
): Record<string, (...args: never[]) => string> {
  const sources = names.map((name) => {
    const start = script.indexOf(`function ${name}(`)
    assert.ok(start >= 0, `client script must define ${name}`)
    const next = script.indexOf("\nfunction ", start + 1)
    return script.slice(start, next >= 0 ? next : script.length)
  })
  const context = vm.createContext({ esc: (value: unknown) => String(value ?? "") })
  const collected = names.map((name) => `"${name}": ${name}`).join(", ")
  return new vm.Script(`${sources.join("\n")}\n;({${collected}})`).runInContext(context) as Record<
    string,
    (...args: never[]) => string
  >
}

describe("session-audit record model, storage, and stand-in semantics (SRQ-REQ-095) (WF-REQ-07)", () => {
  it("validates structured session-audit records and refuses drifted records without differences", () => {
    const valid = sampleSessionAudit("aligned", { withRequirementReview: true })
    const checked = validateRecordsRecord(valid)
    assert.equal(checked.ok, true)

    const driftedNoDiff = { ...sampleSessionAudit("drifted"), differences: [] }
    delete (driftedNoDiff as { id?: string }).id
    const refused = validateRecordsRecord(driftedNoDiff)
    assert.equal(refused.ok, false)
    if (!refused.ok) {
      assert.ok(refused.issues.some((issue) => issue.field === "differences"))
    }

    const missingSystem = { ...valid, system: "" }
    delete (missingSystem as { id?: string }).id
    const refusedSystem = validateRecordsRecord(missingSystem)
    assert.equal(refusedSystem.ok, false)
  })

  it("persists session-audit records in SQLite, scopes reader reads by system, and syncs queued records", async () => {
    const dir = mkdtempSync(join(tmpdir(), "reqcoon-sa-store-"))
    const cacheRoot = mkdtempSync(join(tmpdir(), "reqcoon-sa-cache-"))
    const sqlite = new SqliteRecordsStore(join(dir, "records.db"))
    try {
      const service = new RecordsService({ store: sqlite })
      const mine = sampleSessionAudit("aligned")
      const otherBase = { ...mine, system: "other-project" }
      const other = { ...otherBase, id: expectedRecordId(otherBase) }

      const putMine = await service.putRecord(SAMPLE_ACCESS.agents, mine)
      assert.equal(putMine.outcome, "stored")
      const putDup = await service.putRecord(SAMPLE_ACCESS.cli, mine)
      assert.equal(putDup.outcome, "unchanged")
      await service.putRecord(SAMPLE_ACCESS.developer, other)

      // reqoncile cannot write session-audit; agents cannot write audit-report
      await assert.rejects(() => service.putRecord(SAMPLE_ACCESS.reqoncile, mine), RecordsForbiddenError)

      // Scoped reader only sees its allowlisted system's session-audits, even without systemVersionId
      const reader = sampleAccess("reader", ["reqcoon"])
      const list = await service.listRecords(reader, { kind: "session-audit", limit: 20 })
      assert.equal(list.records.length, 1)
      assert.equal(list.records[0]?.id, mine.id)
      await assert.rejects(() => service.getRecord(reader, other.id), RecordsNotFoundError)

      // Offline outbox replay over HTTP
      const devAccess: RecordsAccess = { clientId: "developer", token: makeRecordsToken() }
      const httpService = new RecordsService({ store: new MemoryRecordsStore() })
      const http = await startRecordsHttpService({
        service: httpService,
        accesses: recordsAccessRegistry([devAccess]),
      })
      try {
        const store = offlineStore({ workspaceRoot: dir, env: { [REQCOON_CACHE_DIR_ENV]: cacheRoot } })
        queueRecord(store, mine)
        const synced = await syncRecordsService({
          workspaceRoot: dir,
          store,
          endpoint: http.url,
          access: devAccess.token,
        })
        assert.equal(synced.written, 1)
        assert.equal(synced.parked, 0)
        const listed = await httpService.listRecords(devAccess, { kind: "session-audit" })
        assert.equal(listed.records.length, 1)
      } finally {
        await http.close()
      }
    } finally {
      sqlite.close()
      rmSync(dir, { recursive: true, force: true })
      rmSync(cacheRoot, { recursive: true, force: true })
    }
  })

  it("acts as a Layer 2 stand-in in evaluateSystem, Cockpit UI, staleness, and human-review invalidation", () => {
    const fx = setupFixture()
    try {
      const baseReport = evaluateSystem(fx.manifest, fx.dir)
      const alignedSession = buildSessionAuditRecord({
        system: baseReport,
        startNode: "SRQ-ALP-001",
        result: "aligned",
        confidence: 94,
        evidence: "Verified core.ts exports version and run and matches SRQ-ALP-001.",
        differences: [],
        requirementReview: {
          verdict: "sound",
          confidence: 91,
          evidence: "Wording is concise and testable.",
          findings: [],
        },
        auditor: "antigravity",
        auditedAt: "2026-12-27T18:00:00.000Z",
        model: "gemini-neon",
        sessionId: "sess-123",
        requestId: "req-456",
      })
      assert.equal(alignedSession.systemVersionId, undefined, "pre-land audit omits systemVersionId")

      const records = { ...emptyRecords(), sessionAudits: [alignedSession] }
      const evaluated = evaluateSystem(fx.manifest, fx.dir, undefined, records)
      const srq = evaluated.srqs[0]!
      assert.equal(srq.alignmentState, "aligned")
      assert.equal(srq.semanticAudit?.kind, "session-audit")
      assert.equal(srq.semanticAudit?.matchesCurrentHashes, true)
      assert.equal(srq.semanticAudit?.model, "gemini-neon")
      assert.equal(srq.semanticAudit?.sessionId, "sess-123")
      assert.equal(srq.requirementReview.agentic, "sound")
      assert.equal(srq.requirementReview.state, "sound")
      assert.equal(srq.alignmentReview.agentic, "aligned")
      assert.equal(srq.alignmentReview.human, "unreviewed")
      assert.equal(evaluated.reqoncile?.alignedCount, 1)
      assert.equal(evaluated.reqoncile?.lastAuditAt, "2026-12-27T18:00:00.000Z")

      // Cockpit renders the reused Semantic Audit card with session-audit provenance
      const wsReport = evaluateWorkspace(fx.dir, undefined, undefined, records)
      const html = renderCockpitHtml(wsReport)
      const script = html.slice(html.indexOf("<script>") + "<script>".length, html.indexOf("</script>"))
      assert.doesNotThrow(() => new vm.Script(script))
      const ui = runClientFunctions(script, ["renderReqoncilePanel", "renderReqoncileAuditCard"])
      const detail = ui.renderReqoncileAuditCard(wsReport.systems[0]!.srqs[0] as never, wsReport.systems[0] as never)
      assert.match(detail, /Semantic Audit \(session-audit\)/)
      assert.match(detail, /Layer 2 · Session stand-in/)
      assert.match(detail, /antigravity/)
      assert.match(detail, /gemini-neon/)
      assert.match(detail, /session sess-123/)

      // A newer reqoncile audit-report supersedes the older session-audit
      const newerReqoncile = auditReportFor(srq, {
        system: "alpha",
        result: "drifted",
        auditedAt: "2026-12-27T19:00:00.000Z",
        auditor: "reqoncile",
      })
      const withBoth = { ...records, auditReports: [newerReqoncile] }
      const superseded = evaluateSystem(fx.manifest, fx.dir, undefined, withBoth)
      assert.equal(superseded.srqs[0]!.alignmentState, "drifted")
      assert.equal(superseded.srqs[0]!.semanticAudit?.kind, "audit-report")

      // Editing implementation invalidates the session-audit stand-in and triggers human review staleness on drifted follow-up
      const humanReview = alignmentReviewRecord({
        system: "alpha",
        srq: "SRQ-ALP-001",
        status: "fulfilled",
        reviewedAt: "2026-12-27T17:00:00.000Z",
        srqHash: srq.srqHash,
        implHash: srq.implHash,
        testHash: srq.testHash,
        docHash: srq.docHash,
      })
      writeFileSync(join(fx.dir, "src/core.ts"), "export const version = 2\n")
      const afterEdit = evaluateSystem(fx.manifest, fx.dir, undefined, records)
      assert.equal(afterEdit.srqs[0]!.semanticAudit?.matchesCurrentHashes, false)
      assert.equal(afterEdit.srqs[0]!.alignmentState, "stale")

      const driftedFollowUp = buildSessionAuditRecord({
        system: afterEdit,
        startNode: "SRQ-ALP-001",
        result: "drifted",
        confidence: 90,
        evidence: "run() export was removed.",
        differences: [{ evidence: "Missing run() export in src/core.ts", nodes: ["SRQ-ALP-001", "src/core.ts"] }],
        auditor: "antigravity",
        auditedAt: "2026-12-27T20:00:00.000Z",
      })
      const afterDrift = evaluateSystem(fx.manifest, fx.dir, undefined, {
        ...emptyRecords(),
        alignmentReviews: [humanReview],
        sessionAudits: [driftedFollowUp],
      })
      assert.equal(afterDrift.srqs[0]!.alignmentState, "drifted")
      assert.equal(afterDrift.srqs[0]!.alignmentReview.stale, true)
      assert.ok(
        afterDrift.findings.some((f) => f.kind === "drifted" && f.message.includes("session-audit")),
      )
    } finally {
      rmSync(fx.dir, { recursive: true, force: true })
    }
  })

  it("stands in for reqoncile across the read-only MCP bridge and system-version view", () => {
    const fx = setupFixture()
    try {
      const baseReport = evaluateSystem(fx.manifest, fx.dir)
      const srq = baseReport.srqs[0]!
      const prq = baseReport.prqs[0]!
      const versionBase = {
        schemaVersion: RECORDS_SCHEMA_VERSION,
        kind: "system-version" as const,
        system: "alpha",
        commits: [{ repository: "the project", commit: "a".repeat(40) }],
        committedAt: "2026-12-27T17:00:00.000Z",
        snapshot: {
          nodes: [
            { id: "PRQ-ALP-001", kind: "prq", hash: prq.contentHash },
            {
              id: "SRQ-ALP-001",
              kind: "requirement",
              hash: srq.srqHash,
              text: srq.requirement,
              links: ["src/core.ts", "test/core.test.ts", "docs/guide.md"],
            },
            { id: "src/core.ts", kind: "implementation", hash: srq.impl[0]!.sha256! },
            { id: "test/core.test.ts", kind: "test", hash: srq.tests[0]!.sha256! },
            { id: "docs/guide.md", kind: "document", hash: srq.docs[0]!.sha256! },
          ],
        },
      }
      const version: RecordsSystemVersionRecord = { ...versionBase, id: expectedRecordId(versionBase) }

      const sessionAudit = buildSessionAuditRecord({
        system: baseReport,
        startNode: "SRQ-ALP-001",
        result: "aligned",
        confidence: 96,
        evidence: "Matches snapshot hashes.",
        differences: [],
        auditor: "antigravity",
        auditedAt: "2026-12-27T18:10:00.000Z",
        systemVersionId: version.id,
        records: { ...emptyRecords(), systemVersions: [version] },
      })
      const records = { ...emptyRecords(), systemVersions: [version], sessionAudits: [sessionAudit] }
      const bridgeOpts = { workspaceRoot: fx.dir, records, allowProjects: ["alpha"] }

      const summary = reqcoonProjectSummary(bridgeOpts, "alpha")
      assert.equal(summary.projects[0]?.aligned, 1)
      assert.equal(summary.projects[0]?.notAudited, 0)
      assert.equal(summary.projects[0]?.outdated, 0)

      const gaps = reqcoonListGaps(bridgeOpts, { project: "alpha", filter: "all" })
      assert.equal(gaps.totalGaps, 0)

      const drift = reqcoonCheckDrift(bridgeOpts, ["alpha"])
      assert.equal(drift.overallState, "aligned")

      const shown = reqcoonShow(bridgeOpts, { ids: ["SRQ-ALP-001"], project: "alpha" })
      assert.equal(shown.requirements[0]?.state, "aligned")
      assert.equal(shown.requirements[0]?.outdated, false)

      const view = buildVersionView({ systemVersion: version, records: [version, sessionAudit] })
      assert.equal(view.sessionAudits.length, 1)
      assert.ok(!view.missing.includes("no audit report for SRQ-ALP-001"))
      assert.match(renderVersionView(view), /session audits \(1\):/)
    } finally {
      rmSync(fx.dir, { recursive: true, force: true })
    }
  })

  it("never lets a newer session-audit mask a current automated audit-report on unchanged artefacts (SRQ-REQ-008, SRQ-REQ-095)", () => {
    const fx = setupFixture()
    try {
      const baseReport = evaluateSystem(fx.manifest, fx.dir)
      const srq = baseReport.srqs[0]!
      const prq = baseReport.prqs[0]!
      const versionBase = {
        schemaVersion: RECORDS_SCHEMA_VERSION,
        kind: "system-version" as const,
        system: "alpha",
        commits: [{ repository: "the project", commit: "b".repeat(40) }],
        committedAt: "2026-12-27T21:00:00.000Z",
        snapshot: {
          nodes: [
            { id: "PRQ-ALP-001", kind: "prq", hash: prq.contentHash },
            {
              id: "SRQ-ALP-001",
              kind: "requirement",
              hash: srq.srqHash,
              text: srq.requirement,
              links: ["src/core.ts", "test/core.test.ts", "docs/guide.md"],
            },
            { id: "src/core.ts", kind: "implementation", hash: srq.impl[0]!.sha256! },
            { id: "test/core.test.ts", kind: "test", hash: srq.tests[0]!.sha256! },
            { id: "docs/guide.md", kind: "document", hash: srq.docs[0]!.sha256! },
          ],
        },
      }
      const version: RecordsSystemVersionRecord = { ...versionBase, id: expectedRecordId(versionBase) }

      const currentDriftedAudit = auditReportFor(srq, {
        system: "alpha",
        result: "drifted",
        auditedAt: "2026-12-27T21:06:07.776Z",
        auditor: "reqoncile",
        evidence: "Automated reqoncile found a real gap.",
        systemVersionId: version.id,
      })
      const newerAlignedStandIn = buildSessionAuditRecord({
        system: baseReport,
        startNode: "SRQ-ALP-001",
        result: "aligned",
        confidence: 98,
        evidence: "Session stand-in recorded 47s later against identical hashes.",
        differences: [],
        auditor: "antigravity",
        auditedAt: "2026-12-27T21:06:54.775Z",
        systemVersionId: version.id,
        records: { ...emptyRecords(), systemVersions: [version] },
      })

      const maskedAttempt = {
        ...emptyRecords(),
        systemVersions: [version],
        auditReports: [currentDriftedAudit],
        sessionAudits: [newerAlignedStandIn],
      }

      // 1. reqcoon report / Cockpit keeps the current automated audit-report (drifted).
      const evaluated = evaluateSystem(fx.manifest, fx.dir, undefined, maskedAttempt)
      assert.equal(evaluated.srqs[0]?.alignmentState, "drifted")
      assert.equal(evaluated.srqs[0]?.semanticAudit?.kind, "audit-report")
      assert.equal(evaluated.srqs[0]?.semanticAudit?.verdict, "drifted")

      // 2. MCP bridge (show, check_drift, list_gaps, project_summary) also keeps the current audit-report.
      const bridgeOpts = { workspaceRoot: fx.dir, records: maskedAttempt, allowProjects: ["alpha"] }
      const shown = reqcoonShow(bridgeOpts, { ids: ["SRQ-ALP-001"], project: "alpha" })
      assert.equal(shown.requirements[0]?.state, "drifted")
      assert.equal(shown.requirements[0]?.outdated, false)
      assert.equal(reqcoonCheckDrift(bridgeOpts, ["alpha"]).overallState, "drifted")
      assert.equal(reqcoonListGaps(bridgeOpts, { project: "alpha", filter: "drifted" }).totalGaps, 1)
      assert.equal(reqcoonProjectSummary(bridgeOpts, "alpha").projects[0]?.drifted, 1)

      // 3. A newer current automated audit-report still supersedes the older automated audit-report.
      const newerAlignedAudit = auditReportFor(srq, {
        system: "alpha",
        result: "aligned",
        auditedAt: "2026-12-27T21:15:00.000Z",
        auditor: "reqoncile",
        evidence: "Fresh automated reqoncile confirmed aligned.",
        systemVersionId: version.id,
      })
      const withNewerAuto = { ...maskedAttempt, auditReports: [currentDriftedAudit, newerAlignedAudit] }
      assert.equal(evaluateSystem(fx.manifest, fx.dir, undefined, withNewerAuto).srqs[0]?.alignmentState, "aligned")
      assert.equal(evaluateSystem(fx.manifest, fx.dir, undefined, withNewerAuto).srqs[0]?.semanticAudit?.kind, "audit-report")
      assert.equal(
        reqcoonShow({ workspaceRoot: fx.dir, records: withNewerAuto, allowProjects: ["alpha"] }, { ids: ["SRQ-ALP-001"], project: "alpha" })
          .requirements[0]?.state,
        "aligned",
      )

      // 4. After an artefact changes (making the older automated audit-report outdated), a newer
      //    session-audit covering the new hashes legitimately takes over as Layer 2 stand-in.
      writeFileSync(join(fx.dir, "src/core.ts"), "export const version = 2\nexport function run() { return version }\n")
      const afterEditReport = evaluateSystem(fx.manifest, fx.dir)
      const editedSrq = afterEditReport.srqs[0]!
      const v2Base = {
        ...versionBase,
        commits: [{ repository: "the project", commit: "c".repeat(40) }],
        committedAt: "2026-12-27T21:20:00.000Z",
        snapshot: {
          nodes: [
            { id: "PRQ-ALP-001", kind: "prq", hash: afterEditReport.prqs[0]!.contentHash },
            {
              id: "SRQ-ALP-001",
              kind: "requirement",
              hash: editedSrq.srqHash,
              text: editedSrq.requirement,
              links: ["src/core.ts", "test/core.test.ts", "docs/guide.md"],
            },
            { id: "src/core.ts", kind: "implementation", hash: editedSrq.impl[0]!.sha256! },
            { id: "test/core.test.ts", kind: "test", hash: editedSrq.tests[0]!.sha256! },
            { id: "docs/guide.md", kind: "document", hash: editedSrq.docs[0]!.sha256! },
          ],
        },
      }
      const v2: RecordsSystemVersionRecord = { ...v2Base, id: expectedRecordId(v2Base) }
      const postEditStandIn = buildSessionAuditRecord({
        system: afterEditReport,
        startNode: "SRQ-ALP-001",
        result: "aligned",
        confidence: 95,
        evidence: "Verified edited core.ts aligns with SRQ-ALP-001.",
        differences: [],
        auditor: "antigravity",
        auditedAt: "2026-12-27T21:21:00.000Z",
        systemVersionId: v2.id,
        records: { ...emptyRecords(), systemVersions: [version, v2] },
      })
      const afterEditRecords = {
        ...emptyRecords(),
        systemVersions: [version, v2],
        auditReports: [currentDriftedAudit],
        sessionAudits: [postEditStandIn],
      }
      const afterEditEval = evaluateSystem(fx.manifest, fx.dir, undefined, afterEditRecords)
      assert.equal(afterEditEval.srqs[0]?.alignmentState, "aligned")
      assert.equal(afterEditEval.srqs[0]?.semanticAudit?.kind, "session-audit")
      assert.equal(afterEditEval.srqs[0]?.semanticAudit?.matchesCurrentHashes, true)

      const shownV2 = reqcoonShow(
        { workspaceRoot: fx.dir, records: afterEditRecords, allowProjects: ["alpha"] },
        { ids: ["SRQ-ALP-001"], project: "alpha" },
      )
      assert.equal(shownV2.requirements[0]?.state, "aligned")
      assert.equal(shownV2.requirements[0]?.outdated, false)
    } finally {
      rmSync(fx.dir, { recursive: true, force: true })
    }
  })

  it("refuses programmatic systemVersionId that is unknown, foreign, or mismatched against audited nodes (SRQ-REQ-095)", () => {
    const fx = setupFixture()
    try {
      const baseReport = evaluateSystem(fx.manifest, fx.dir)
      const srq = baseReport.srqs[0]!
      const prq = baseReport.prqs[0]!

      const foreignBase = {
        schemaVersion: RECORDS_SCHEMA_VERSION,
        kind: "system-version" as const,
        system: "beta",
        commits: [{ repository: "the project", commit: "d".repeat(40) }],
        committedAt: "2026-12-27T22:00:00.000Z",
        snapshot: {
          nodes: [
            { id: "PRQ-ALP-001", kind: "prq", hash: prq.contentHash },
            { id: "SRQ-ALP-001", kind: "requirement", hash: srq.srqHash },
            { id: "src/core.ts", kind: "implementation", hash: srq.impl[0]!.sha256! },
            { id: "test/core.test.ts", kind: "test", hash: srq.tests[0]!.sha256! },
            { id: "docs/guide.md", kind: "document", hash: srq.docs[0]!.sha256! },
          ],
        },
      }
      const foreignVersion: RecordsSystemVersionRecord = { ...foreignBase, id: expectedRecordId(foreignBase) }

      const mismatchedFileBase = {
        ...foreignBase,
        system: "alpha",
        commits: [{ repository: "the project", commit: "e".repeat(40) }],
        snapshot: {
          nodes: [
            { id: "PRQ-ALP-001", kind: "prq", hash: prq.contentHash },
            { id: "SRQ-ALP-001", kind: "requirement", hash: srq.srqHash },
            { id: "src/core.ts", kind: "implementation", hash: "0".repeat(16) },
            { id: "test/core.test.ts", kind: "test", hash: srq.tests[0]!.sha256! },
            { id: "docs/guide.md", kind: "document", hash: srq.docs[0]!.sha256! },
          ],
        },
      }
      const mismatchedFileVersion: RecordsSystemVersionRecord = {
        ...mismatchedFileBase,
        id: expectedRecordId(mismatchedFileBase),
      }

      const missingPrqBase = {
        ...foreignBase,
        system: "alpha",
        commits: [{ repository: "the project", commit: "f".repeat(40) }],
        snapshot: {
          nodes: [
            { id: "SRQ-ALP-001", kind: "requirement", hash: srq.srqHash },
            { id: "src/core.ts", kind: "implementation", hash: srq.impl[0]!.sha256! },
            { id: "test/core.test.ts", kind: "test", hash: srq.tests[0]!.sha256! },
            { id: "docs/guide.md", kind: "document", hash: srq.docs[0]!.sha256! },
          ],
        },
      }
      const missingPrqVersion: RecordsSystemVersionRecord = {
        ...missingPrqBase,
        id: expectedRecordId(missingPrqBase),
      }

      const records = {
        ...emptyRecords(),
        systemVersions: [foreignVersion, mismatchedFileVersion, missingPrqVersion],
      }

      // 1. Unknown systemVersionId (or missing records) is refused.
      assert.throws(
        () =>
          buildSessionAuditRecord({
            system: baseReport,
            startNode: "SRQ-ALP-001",
            result: "aligned",
            confidence: 95,
            evidence: "Checked.",
            differences: [],
            auditor: "antigravity",
            systemVersionId: "system-version:unknown",
            records,
          }),
        /systemVersionId.*not found/i,
      )

      // 2. Foreign project systemVersionId is refused.
      assert.throws(
        () =>
          buildSessionAuditRecord({
            system: baseReport,
            startNode: "SRQ-ALP-001",
            result: "aligned",
            confidence: 95,
            evidence: "Checked.",
            differences: [],
            auditor: "antigravity",
            systemVersionId: foreignVersion.id,
            records,
          }),
        /belongs to project "beta"/i,
      )

      // 3. Mismatched node hash in snapshot is refused.
      assert.throws(
        () =>
          buildSessionAuditRecord({
            system: baseReport,
            startNode: "SRQ-ALP-001",
            result: "aligned",
            confidence: 95,
            evidence: "Checked.",
            differences: [],
            auditor: "antigravity",
            systemVersionId: mismatchedFileVersion.id,
            records,
          }),
        /does not match/i,
      )

      // 4. Snapshot missing connected PRQ node is refused.
      assert.throws(
        () =>
          buildSessionAuditRecord({
            system: baseReport,
            startNode: "SRQ-ALP-001",
            result: "aligned",
            confidence: 95,
            evidence: "Checked.",
            differences: [],
            auditor: "antigravity",
            systemVersionId: missingPrqVersion.id,
            records,
          }),
        /does not match/i,
      )
    } finally {
      rmSync(fx.dir, { recursive: true, force: true })
    }
  })
})
