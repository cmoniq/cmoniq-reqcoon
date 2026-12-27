import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { expectedRecordId, type RecordsAuditReportRecord } from "../src/records/model.js"
import { RecordsService } from "../src/records/service.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import { validateRecordsRecord } from "../src/records/validation.js"
import {
  SAMPLE_ACCESS,
  SAMPLE_SYSTEM_VERSION_ID,
  sampleSystemVersion,
} from "./records-samples.js"

/**
 * Proves that `reqcoon-records` validates and persists optional `codeQuality` (SRQ-RCL-027)
 * and `auditPhases` (SRQ-RCL-042) arrays on `audit-report` records while keeping legacy
 * reports without those fields 100% content-ID compatible.
 */

function baseAuditInput(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    kind: "audit-report",
    systemVersionId: SAMPLE_SYSTEM_VERSION_ID,
    startNode: "SRQ-ALP-001",
    nodes: [
      { id: "SRQ-ALP-001", kind: "requirement", hash: "req-hash-1" },
      { id: "src/core.ts", kind: "implementation", hash: "impl-hash-1" },
    ],
    result: "aligned",
    confidence: 92,
    evidence: "Implementation matches requirement.",
    differences: [],
    requirementReview: {
      verdict: "sound",
      findings: [],
      confidence: 95,
      evidence: "Requirement wording is clear and testable.",
    },
    auditor: "reqoncile-quotapus",
    auditedAt: "2026-12-26T17:00:00.000Z",
    reqoncileVersion: "0.2.0",
    promptHash: "prompt-hash-abc",
    model: "MiniMax-M3.1-Flash",
  }
}

describe("audit-report codeQuality and auditPhases persistence", () => {
  it("preserves identical content ID for legacy audit reports without codeQuality or auditPhases", () => {
    const validated = validateRecordsRecord(baseAuditInput())
    assert.equal(validated.ok, true)
    if (!validated.ok) return
    assert.equal(validated.record.kind, "audit-report")
    const stored = validated.record as RecordsAuditReportRecord
    assert.equal(stored.codeQuality, undefined)
    assert.equal(stored.auditPhases, undefined)
    assert.equal(stored.id, expectedRecordId(stored))
  })

  it("validates, stores, and round-trips codeQuality and auditPhases through SqliteRecordsStore and RecordsService", async () => {
    const store = new SqliteRecordsStore(":memory:")
    const service = new RecordsService({ store })
    try {
      await service.putRecord(SAMPLE_ACCESS.recorder, sampleSystemVersion())

      const withSubReviews = {
        ...baseAuditInput(),
        codeQuality: [
          {
            file: "src/core.ts",
            verdict: "non-conforming",
            confidence: 88,
            evidence: "Missing function comment on exported helper.",
            findings: [
              {
                file: "src/core.ts",
                line: 12,
                text: "export function parse(raw: string) {",
                convention: "write-good-comments",
              },
            ],
            fileHash: "file-hash-1",
            conventionsHash: "conv-hash-1",
          },
        ],
        auditPhases: [
          {
            node: "SRQ-ALP-001",
            auditType: "full-audit",
            auditPhase: "config-hygiene",
            verdict: "adequate",
            confidence: 100,
            evidence: "the deterministic check of the phase found nothing",
            deterministicFindings: [],
            findings: [],
          },
          {
            auditType: "full-audit",
            auditPhase: "docs-alignment",
            verdict: "gaps-found",
            confidence: 91,
            evidence: "README names a removed flag.",
            deterministicFindings: ["README.md references unknown flag --legacy"],
            findings: [
              {
                summary: "README documents removed --legacy flag",
                quotes: [{ path: "README.md", line: 42, text: "Run with --legacy to keep old output." }],
              },
            ],
            model: "MiniMax-M3.1-Flash",
            promptHash: "phase-prompt-hash-1",
          },
        ],
      }

      const legacyValidated = validateRecordsRecord(baseAuditInput())
      assert.equal(legacyValidated.ok, true)
      const putResult = await service.putRecord(SAMPLE_ACCESS.reqoncile, withSubReviews)
      assert.equal(putResult.outcome, "stored")
      if (legacyValidated.ok) {
        assert.notEqual(
          putResult.record.id,
          legacyValidated.record.id,
          "adding codeQuality/auditPhases produces a distinct content-addressed record ID",
        )
      }

      const fetched = await service.getRecord(SAMPLE_ACCESS.developer, putResult.record.id)
      assert.equal(fetched.kind, "audit-report")
      if (fetched.kind !== "audit-report") return
      assert.equal(fetched.codeQuality?.length, 1)
      assert.equal(fetched.codeQuality?.[0]?.file, "src/core.ts")
      assert.equal(fetched.codeQuality?.[0]?.verdict, "non-conforming")
      assert.equal(fetched.codeQuality?.[0]?.findings[0]?.line, 12)
      assert.equal(fetched.auditPhases?.length, 2)
      assert.equal(fetched.auditPhases?.[0]?.auditPhase, "config-hygiene")
      assert.equal(fetched.auditPhases?.[0]?.verdict, "adequate")
      assert.equal(fetched.auditPhases?.[1]?.auditPhase, "docs-alignment")
      assert.equal(fetched.auditPhases?.[1]?.findings[0]?.quotes?.[0]?.line, 42)
      assert.equal(fetched.auditPhases?.[1]?.model, "MiniMax-M3.1-Flash")

      // Idempotent redelivery stays unchanged
      const again = await service.putRecord(SAMPLE_ACCESS.reqoncile, withSubReviews)
      assert.equal(again.outcome, "unchanged")
    } finally {
      store.close()
    }
  })

  it("refuses malformed codeQuality and auditPhases with specific field issues", () => {
    const bad = {
      ...baseAuditInput(),
      codeQuality: [
        {
          file: "src/core.ts",
          verdict: "maybe",
          confidence: 120,
          evidence: "bad",
          findings: [{ file: "src/core.ts", line: 0, text: "x", convention: "" }],
          fileHash: "",
          conventionsHash: "conv-1",
        },
      ],
      auditPhases: [
        {
          auditType: "",
          auditPhase: "docs-alignment",
          verdict: "broken",
          confidence: -5,
          evidence: "bad",
          deterministicFindings: [123],
          findings: [{ summary: "", quotes: [{ path: "", line: 0, text: "q" }] }],
          model: "",
        },
      ],
    }
    const res = validateRecordsRecord(bad)
    assert.equal(res.ok, false)
    if (res.ok) return
    const fields = new Set(res.issues.map((i) => i.field))
    assert.ok(fields.has("codeQuality[].verdict"))
    assert.ok(fields.has("codeQuality[].confidence"))
    assert.ok(fields.has("codeQuality[].findings[].line"))
    assert.ok(fields.has("codeQuality[].findings[].convention"))
    assert.ok(fields.has("codeQuality[].fileHash"))
    assert.ok(fields.has("auditPhases[].auditType"))
    assert.ok(fields.has("auditPhases[].verdict"))
    assert.ok(fields.has("auditPhases[].confidence"))
    assert.ok(fields.has("auditPhases[].deterministicFindings"))
    assert.ok(fields.has("auditPhases[].findings[].summary"))
    assert.ok(fields.has("auditPhases[].findings[].quotes[].path"))
    assert.ok(fields.has("auditPhases[].findings[].quotes[].line"))
    assert.ok(fields.has("auditPhases[].model"))

    const legacyVerdict = validateRecordsRecord({
      ...baseAuditInput(),
      auditPhases: [
        {
          auditType: "full-audit",
          auditPhase: "docs-alignment",
          verdict: "fail",
          confidence: 90,
          evidence: "legacy verdict",
          deterministicFindings: ["broken link"],
          findings: [],
        },
      ],
    })
    assert.equal(legacyVerdict.ok, false, "legacy 'fail' verdict must be rejected by records shape validator")
    if (!legacyVerdict.ok) {
      assert.ok(legacyVerdict.issues.some((i) => i.field === "auditPhases[].verdict"))
    }
  })
})
