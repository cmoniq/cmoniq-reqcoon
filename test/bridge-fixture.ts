import { spawn } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  expectedRecordId,
  type RecordsAuditReportRecord,
  type RecordsRecord,
  type RecordsSystemVersionRecord,
} from "../src/records/model.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"

/**
 * The read-only bridge of Marvin — the tests of the answers from the records.
 *
 * The bridge calculates nothing of its own any more: it answers from the records of the
 * service of reqcoon. The tests are hermetic — invented records, no service, no network
 * and no checkout: a workspace that holds nothing at all is enough, because the bridge
 * never reads it.
 */

export const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "cli.js")

export interface CliResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

import { REQCOON_CACHE_DIR_ENV } from "../src/store/index.js"
import { useTestCache } from "./cache-env.js"

/** Run the command line over a real pipe — without a service of the records. */
export function runCli(args: string[], stdinText?: string): Promise<CliResult> {
  const cacheDir = process.env[REQCOON_CACHE_DIR_ENV]?.trim() || useTestCache()
  return new Promise<CliResult>((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, REQCOON_RECORDS_URL: "", [REQCOON_CACHE_DIR_ENV]: cacheDir },
    })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (c: Buffer) => {
      stdout += c.toString("utf8")
    })
    child.stderr.on("data", (c: Buffer) => {
      stderr += c.toString("utf8")
    })
    child.on("error", reject)
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }))
    if (stdinText !== undefined) {
      child.stdin.write(stdinText)
    }
    child.stdin.end()
  })
}

/** A workspace that holds nothing — the bridge does not read it. */
export function emptyWorkspace(): string {
  return mkdtempSync(join(tmpdir(), "reqcoon-bridge-"))
}

/** The commit of a project — the exact state that a version describes. */
export const MARVIN_COMMIT = { repository: "marvin", commit: "1111111111111111111111111111111111111111" }

/** The version of Marvin with its snapshot — five requirements in five states. */
export function marvinVersion(): RecordsSystemVersionRecord {
  const content = {
    schemaVersion: 1,
    kind: "system-version" as const,
    id: "",
    system: "marvin",
    commits: [MARVIN_COMMIT],
  }
  return {
    ...content,
    id: expectedRecordId(content),
    name: "Marvin 1",
    snapshot: {
      nodes: [
        {
          id: "SRQ-PA-001",
          kind: "requirement",
          hash: "hash-001",
          text: "The bridge reads the records of the service.",
          links: ["src/bridge.ts"],
        },
        {
          id: "SRQ-PA-002",
          kind: "requirement",
          hash: "hash-002",
          text: "The bridge refuses every other project.",
          links: [],
        },
        {
          id: "SRQ-PA-003",
          kind: "requirement",
          hash: "hash-003",
          text: "The bridge names every difference with its evidence.",
          links: ["src/bridge.ts"],
        },
        {
          id: "SRQ-PA-004",
          kind: "requirement",
          hash: "hash-004",
          text: "The bridge names what is outdated.",
          links: ["src/bridge.ts"],
        },
        {
          id: "SRQ-PA-005",
          kind: "requirement",
          hash: "hash-005",
          text: "The bridge names what a human decided.",
          links: [],
        },
        { id: "src/bridge.ts", kind: "implementation", hash: "hash-file" },
      ],
    },
  }
}

/** The version of Hermes — one requirement, aligned. */
export function hermesVersion(): RecordsSystemVersionRecord {
  const content = {
    schemaVersion: 1,
    kind: "system-version" as const,
    id: "",
    system: "hermes",
    commits: [{ repository: "hermes", commit: "2222222222222222222222222222222222222222" }],
  }
  return {
    ...content,
    id: expectedRecordId(content),
    name: "Hermes 1",
    snapshot: {
      nodes: [
        {
          id: "SRQ-HRM-001",
          kind: "requirement",
          hash: "hash-hrm",
          text: "The stack knows reqcoon.",
          links: [],
        },
      ],
    },
  }
}

/** The version of a project that is not a personal project — the bridge must never serve it. */
export function foreignVersion(): RecordsSystemVersionRecord {
  const content = {
    schemaVersion: 1,
    kind: "system-version" as const,
    id: "",
    system: "external-prim",
    commits: [{ repository: "another project", commit: "3333333333333333333333333333333333333333" }],
  }
  return {
    ...content,
    id: expectedRecordId(content),
    name: "External Prim",
    snapshot: {
      nodes: [
        {
          id: "SRQ-EXT-001",
          kind: "requirement",
          hash: "hash-ext",
          text: "The requirement of external-prim.",
          links: [],
        },
      ],
    },
  }
}

/** One audit report of the version of Marvin. */
export function auditOf(
  version: RecordsSystemVersionRecord,
  startNode: string,
  hash: string,
  result: "aligned" | "drifted",
  auditedAt: string,
  differences: readonly { evidence: string; nodes: string[] }[] = [],
): RecordsAuditReportRecord {
  const content = {
    schemaVersion: 1,
    kind: "audit-report" as const,
    id: "",
    systemVersionId: version.id,
    startNode,
    nodes: [{ id: startNode, kind: "requirement", hash }],
    result,
    confidence: result === "aligned" ? 90 : 80,
    evidence: result === "aligned" ? "The requirement holds." : "The requirement does not hold.",
    differences,
    auditor: "reqoncile-gateway",
    auditedAt,
  }
  return { ...content, id: expectedRecordId(content) }
}

/** The records of the service — the world of the tests. */
export function recordsOf(): WorkspaceRecords {
  const marvin = marvinVersion()
  const hermes = hermesVersion()
  const foreign = foreignVersion()
  const audit = (
    startNode: string,
    hash: string,
    result: "aligned" | "drifted",
    auditedAt: string,
    differences: readonly { evidence: string; nodes: string[] }[] = [],
  ): RecordsAuditReportRecord => auditOf(marvin, startNode, hash, result, auditedAt, differences)

  const records: readonly RecordsRecord[] = [
    marvin,
    hermes,
    foreign,
    audit("SRQ-PA-001", "hash-001", "aligned", "2026-11-30T10:00:00.000Z"),
    audit("SRQ-PA-003", "hash-003", "drifted", "2026-11-30T11:00:00.000Z", [
      { evidence: "The bridge names no evidence.", nodes: ["SRQ-PA-003"] },
    ]),
    // The linked implementation file changed since the audit: the audit is about an older state.
    {
      ...audit("SRQ-PA-004", "hash-older", "aligned", "2026-11-30T12:00:00.000Z"),
      nodes: [
        { id: "SRQ-PA-004", kind: "requirement", hash: "hash-older" },
        { id: "src/bridge.ts", kind: "implementation", hash: "hash-file-older" },
      ],
    },
    audit("SRQ-PA-005", "hash-005", "aligned", "2026-11-30T13:00:00.000Z"),
    {
      schemaVersion: 1,
      kind: "test-report",
      id: "test-report-1",
      systemVersionId: marvin.id,
      kindOfTest: "unit",
      results: [
        { name: "SRQ-PA-001", status: "passed" },
        { name: "SRQ-PA-002", status: "passed" },
        { name: "SRQ-PA-003", status: "failed" },
        { name: "SRQ-PA-004", status: "passed" },
        { name: "SRQ-PA-005", status: "passed" },
      ],
      ranAt: "2026-11-30T14:00:00.000Z",
    },
    {
      schemaVersion: 1,
      kind: "release-notes",
      id: "release-notes-1",
      systemVersionId: marvin.id,
      text: "The first version of the records.",
      author: "simon",
      writtenAt: "2026-11-30T15:00:00.000Z",
    },
    {
      schemaVersion: 1,
      kind: "human-alignment-review",
      id: "review-1",
      system: "marvin",
      srq: "SRQ-PA-005",
      status: "fulfilled",
      reviewedAt: "2026-11-30T16:00:00.000Z",
      reviewer: "simon",
      // The hash of the review is not the hash of the snapshot: the review is stale.
      srqHash: "hash-older",
      implHash: "hash-file",
      testHash: "hash-test",
      docHash: "hash-doc",
    },
  ]

  return {
    available: true,
    systemVersions: records.filter(
      (record): record is RecordsSystemVersionRecord => record.kind === "system-version",
    ),
    auditReports: records.filter(
      (record): record is RecordsAuditReportRecord => record.kind === "audit-report",
    ),
    testReports: records.filter((record) => record.kind === "test-report") as WorkspaceRecords["testReports"],
    releaseNotes: records.filter(
      (record) => record.kind === "release-notes",
    ) as WorkspaceRecords["releaseNotes"],
    alignmentReviews: records.filter(
      (record) => record.kind === "human-alignment-review",
    ) as WorkspaceRecords["alignmentReviews"],
    requirementReviews: [],
    proposals: [],
    proposalDecisions: [],
  }
}
