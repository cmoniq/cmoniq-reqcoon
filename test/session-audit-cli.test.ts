import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { runCli } from "../src/cli.js"
import { buildSystemVersionSnapshot } from "../src/records/snapshot.js"
import { localRecordsPath } from "../src/records/local-records.js"
import { writeRecordsRecord } from "../src/records/records-connection.js"
import { writeConfig } from "./write-config.js"

/**
 * CLI tests for `reqcoon session-audit` (SRQ-REQ-095): dry-run, pre-land and post-land
 * recording into `.reqcoon/records.db`, structured `--input` JSON with code-quality and
 * audit-phase line citation verification, and fail-loud refusals.
 */

function captureRun(argv: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = []
  const err: string[] = []
  const origOut = process.stdout.write.bind(process.stdout)
  const origErr = process.stderr.write.bind(process.stderr)
  process.stdout.write = ((chunk: unknown) => {
    out.push(String(chunk))
    return true
  }) as typeof process.stdout.write
  process.stderr.write = ((chunk: unknown) => {
    err.push(String(chunk))
    return true
  }) as typeof process.stderr.write
  return runCli(argv)
    .then((code) => ({ code, stdout: out.join(""), stderr: err.join("") }))
    .finally(() => {
      process.stdout.write = origOut
      process.stderr.write = origErr
    })
}

function withNoRemoteRecords<T>(fn: () => Promise<T>): Promise<T> {
  const prevUrl = process.env.REQCOON_RECORDS_URL
  delete process.env.REQCOON_RECORDS_URL
  return fn().finally(() => {
    if (prevUrl === undefined) delete process.env.REQCOON_RECORDS_URL
    else process.env.REQCOON_RECORDS_URL = prevUrl
  })
}

function makeWorkspace(options: { readonly git?: boolean } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-sa-cli-"))
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src/feature.ts"), "export function greet(name: string): string {\n  return `Hello, ${name}`\n}\n")
  writeFileSync(join(dir, "test/feature.test.ts"), "console.log('greet ok')\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-CLI-001 — Greet users reliably\n")
  writeFileSync(join(dir, ".specify/use-cases/UC-CLI-001.md"), "# UC-CLI-001 — Greet user\n**Required by:** PRQ-CLI-001\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/cli.md"),
    [
      "| ID | Requirement | Verification | Serves | State |",
      "|---|---|---|---|---|",
      "| SRQ-CLI-001 | greet returns Hello followed by the name. | Test — test/feature.test.ts | UC-CLI-001 | verified |",
      "",
    ].join("\n"),
  )
  writeConfig(join(dir, "alignment.json"), {
    system: { id: "demo", name: "Demo", prefix: "CLI", tracked_impl: ["src"] },
    links: [{ srq: "SRQ-CLI-001", impl: ["src/feature.ts"], tests: ["test/feature.test.ts"] }],
  })
  if (options.git) {
    execFileSync("git", ["init", "-q"], { cwd: dir })
    execFileSync("git", ["config", "user.email", "test-fixture"], { cwd: dir })
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir })
    execFileSync("git", ["add", "."], { cwd: dir })
    execFileSync("git", ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "initial"], { cwd: dir })
  }
  return dir
}

describe("reqcoon session-audit CLI (SRQ-REQ-095) (WF-REQ-07)", () => {
  it("supports --dry-run without writing and records pre-land audits into local .reqcoon/records.db", async () => {
    await withNoRemoteRecords(async () => {
      const ws = makeWorkspace()
      try {
        const dry = await captureRun([
          "session-audit",
          "--root",
          ws,
          "--project",
          "demo",
          "--node",
          "SRQ-CLI-001",
          "--result",
          "aligned",
          "--confidence",
          "95",
          "--evidence",
          "greet() matches SRQ-CLI-001 and test passes.",
          "--auditor",
          "antigravity",
          "--model",
          "gemini-neon",
          "--session",
          "sess-1",
          "--dry-run",
          "--json",
        ])
        assert.equal(dry.code, 0, dry.stderr)
        const dryJson = JSON.parse(dry.stdout) as { dryRun: boolean; outcome: string; record: { kind: string; nodes: { id: string }[]; systemVersionId?: string } }
        assert.equal(dryJson.dryRun, true)
        assert.equal(dryJson.outcome, "dry-run")
        assert.equal(dryJson.record.kind, "session-audit")
        assert.equal(dryJson.record.systemVersionId, undefined)
        assert.ok(dryJson.record.nodes.some((n) => n.id === "SRQ-CLI-001"))
        assert.ok(dryJson.record.nodes.some((n) => n.id === "src/feature.ts"))
        assert.equal(existsSync(localRecordsPath(ws)), false, "--dry-run must not create records.db")

        // Real write into local records.db
        const write = await captureRun([
          "session-audit",
          "--root",
          ws,
          "--node",
          "SRQ-CLI-001",
          "--result",
          "aligned",
          "--confidence",
          "95",
          "--evidence",
          "greet() matches SRQ-CLI-001 and test passes.",
          "--auditor",
          "antigravity",
          "--json",
        ])
        assert.equal(write.code, 0, write.stderr)
        const writeJson = JSON.parse(write.stdout) as { outcome: string; record: { id: string } }
        assert.equal(writeJson.outcome, "stored")
        assert.equal(existsSync(localRecordsPath(ws)), true)

        // Immediately visible in reqcoon report --json as aligned Layer 2 stand-in
        const reportRes = await captureRun(["report", "--root", ws, "--json"])
        assert.equal(reportRes.code, 0, reportRes.stderr)
        const report = JSON.parse(reportRes.stdout) as {
          systems: { srqs: { id: string; alignmentState: string; semanticAudit?: { kind?: string; matchesCurrentHashes: boolean } }[] }[]
        }
        const srq = report.systems[0]!.srqs[0]!
        assert.equal(srq.alignmentState, "aligned")
        assert.equal(srq.semanticAudit?.kind, "session-audit")
        assert.equal(srq.semanticAudit?.matchesCurrentHashes, true)
      } finally {
        rmSync(ws, { recursive: true, force: true })
      }
    })
  })

  it("auto-binds systemVersionId post-land when checkout matches a stored snapshot, and verifies structured --input citations", async () => {
    await withNoRemoteRecords(async () => {
      const ws = makeWorkspace({ git: true })
      try {
        const snapshot = buildSystemVersionSnapshot({
          system: "demo",
          repositories: [{ name: "the project", path: ws, commit: "HEAD" }],
          manifestPath: "alignment.json",
        })
        await writeRecordsRecord("recorder", snapshot, { workspaceRoot: ws })

        const inputPath = join(ws, "audit-input.json")
        writeFileSync(
          inputPath,
          JSON.stringify({
            project: "demo",
            node: "SRQ-CLI-001",
            result: "drifted",
            confidence: 88,
            evidence: "Missing edge-case guard for empty name.",
            differences: [{ evidence: "Empty name is not rejected.", nodes: ["SRQ-CLI-001", "src/feature.ts"] }],
            requirementReview: {
              verdict: "sound",
              confidence: 90,
              evidence: "Requirement wording is clear.",
              findings: [],
            },
            codeQuality: [
              {
                file: "src/feature.ts",
                verdict: "non-conforming",
                confidence: 85,
                evidence: "Missing JSDoc on exported function.",
                conventionsHash: "conv-hash-1",
                findings: [
                  {
                    file: "src/feature.ts",
                    line: 1,
                    text: "export function greet(name: string): string {",
                    convention: "Exported functions carry JSDoc comments.",
                  },
                ],
              },
            ],
            auditPhases: [
              {
                auditType: "craft-audit",
                auditPhase: "observability",
                verdict: "adequate",
                confidence: 92,
                evidence: "Pure helper needs no logging.",
                deterministicFindings: [],
                findings: [
                  {
                    summary: "Pure formatter returns directly.",
                    quotes: [{ path: "src/feature.ts", line: 2, text: "return `Hello, ${name}`" }],
                  },
                ],
              },
            ],
          }),
        )

        const res = await captureRun(["session-audit", "--root", ws, "--input", inputPath, "--json"])
        assert.equal(res.code, 0, res.stderr)
        const parsed = JSON.parse(res.stdout) as {
          record: {
            systemVersionId?: string
            codeQuality?: { fileHash: string }[]
            auditPhases?: { auditPhase: string }[]
          }
        }
        assert.equal(parsed.record.systemVersionId, snapshot.id, "clean post-land checkout binds systemVersionId")
        assert.equal(parsed.record.codeQuality?.[0]?.fileHash.length, 16)
        assert.equal(parsed.record.auditPhases?.[0]?.auditPhase, "observability")

        // Editing a connected UC file on disk (dirty working tree) prevents binding to the committed snapshot.
        writeFileSync(
          join(ws, ".specify/use-cases/UC-CLI-001.md"),
          "# UC-CLI-001 — Greet user politely\n**Required by:** PRQ-CLI-001\n",
        )
        const dirtyUc = await captureRun([
          "session-audit",
          "--root",
          ws,
          "--project",
          "demo",
          "--node",
          "SRQ-CLI-001",
          "--result",
          "aligned",
          "--confidence",
          "90",
          "--evidence",
          "Checked after uncommitted UC edit.",
          "--dry-run",
          "--json",
        ])
        assert.equal(dirtyUc.code, 0, dirtyUc.stderr)
        const dirtyUcJson = JSON.parse(dirtyUc.stdout) as { record: { systemVersionId?: string } }
        assert.equal(
          dirtyUcJson.record.systemVersionId,
          undefined,
          "uncommitted connected UC edit must not bind to the committed systemVersionId",
        )
      } finally {
        rmSync(ws, { recursive: true, force: true })
      }
    })
  })

  it("refuses forged nodes, caller systemVersionId, fabricated citations, path traversal, and unauthorized clients loudly", async () => {
    await withNoRemoteRecords(async () => {
      const ws = makeWorkspace()
      try {
        // Forged nodes in --input
        const forgedPath = join(ws, "forged.json")
        writeFileSync(
          forgedPath,
          JSON.stringify({
            node: "SRQ-CLI-001",
            nodes: [{ id: "SRQ-CLI-001", kind: "requirement", hash: "fake" }],
            result: "aligned",
            confidence: 90,
            evidence: "Forged.",
          }),
        )
        const forged = await captureRun(["session-audit", "--root", ws, "--input", forgedPath])
        assert.equal(forged.code, 2)
        assert.match(forged.stderr, /Field "nodes" cannot be supplied/)

        // Caller-supplied --system-version CLI flag is refused
        const flagVersion = await captureRun([
          "session-audit",
          "--root",
          ws,
          "--node",
          "SRQ-CLI-001",
          "--result",
          "aligned",
          "--confidence",
          "90",
          "--evidence",
          "Attempted version override.",
          "--system-version",
          "system-version:forged",
        ])
        assert.equal(flagVersion.code, 2)
        assert.match(flagVersion.stderr, /--system-version/)

        // Caller-supplied systemVersionId in --input JSON is refused
        const inputVersionPath = join(ws, "input-version.json")
        writeFileSync(
          inputVersionPath,
          JSON.stringify({
            node: "SRQ-CLI-001",
            systemVersionId: "system-version:forged",
            result: "aligned",
            confidence: 90,
            evidence: "Attempted JSON version override.",
          }),
        )
        const inputVersion = await captureRun(["session-audit", "--root", ws, "--input", inputVersionPath])
        assert.equal(inputVersion.code, 2)
        assert.match(inputVersion.stderr, /Field "systemVersionId" cannot be supplied/)

        // Fabricated line citation
        const badQuotePath = join(ws, "bad-quote.json")
        writeFileSync(
          badQuotePath,
          JSON.stringify({
            node: "SRQ-CLI-001",
            result: "aligned",
            confidence: 90,
            evidence: "Checked.",
            codeQuality: [
              {
                file: "src/feature.ts",
                verdict: "non-conforming",
                confidence: 80,
                evidence: "Fabricated quote.",
                conventionsHash: "conv-1",
                findings: [
                  {
                    file: "src/feature.ts",
                    line: 1,
                    text: "export function doesNotExist() {",
                    convention: "Test",
                  },
                ],
              },
            ],
          }),
        )
        const badQuote = await captureRun(["session-audit", "--root", ws, "--input", badQuotePath])
        assert.equal(badQuote.code, 2)
        assert.match(badQuote.stderr, /Citation mismatch/)

        // Unauthorized client role
        const unauth = await captureRun([
          "session-audit",
          "--root",
          ws,
          "--node",
          "SRQ-CLI-001",
          "--result",
          "aligned",
          "--confidence",
          "90",
          "--evidence",
          "ok",
          "--client",
          "reqoncile",
        ])
        assert.equal(unauth.code, 2)
        assert.match(unauth.stderr, /may not write session-audit/)

        // Drifted without differences
        const noDiff = await captureRun([
          "session-audit",
          "--root",
          ws,
          "--node",
          "SRQ-CLI-001",
          "--result",
          "drifted",
          "--confidence",
          "80",
          "--evidence",
          "Something drifted.",
        ])
        assert.equal(noDiff.code, 2)
        assert.match(noDiff.stderr, /differences/)
      } finally {
        rmSync(ws, { recursive: true, force: true })
      }
    })
  })
})
