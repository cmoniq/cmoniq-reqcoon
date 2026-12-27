import { existsSync, readFileSync, statSync } from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"
import { sha256Content } from "../core/hash.js"
import type { SystemAlignmentReport } from "../core/types.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "./model.js"
import type { RecordsAuditDifference, RecordsSessionAuditRecord } from "./model.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsAuditPhaseReview,
  RecordsCodeQualityReview,
} from "./review-model.js"
import {
  collectAuditChainNodes,
  resolveAuditStartNode,
  resolveMatchingSystemVersionId,
} from "./session-audit-nodes.js"
import { validateRecordsRecord } from "./validation.js"
import type { WorkspaceRecords } from "./workspace-records.js"

export {
  collectAuditChainNodes,
  resolveAuditStartNode,
  resolveMatchingSystemVersionId,
  type AuditStartNodeKind,
  type ResolvedAuditStartNode,
} from "./session-audit-nodes.js"

/**
 * Citation verification and record assembly for interactive `session-audit` records (SRQ-REQ-095).
 */

const MIN_CITATION_SUBSTRING_LENGTH = 16

/** Input accepted when building a `session-audit` record (hashes are computed internally). */
export interface SessionAuditBuildInput {
  readonly system: SystemAlignmentReport
  readonly startNode: string
  readonly result: "aligned" | "drifted"
  readonly confidence: number
  readonly evidence: string
  readonly differences: readonly RecordsAuditDifference[]
  readonly requirementReview?: RecordsAgenticRequirementReview
  readonly codeQuality?: readonly (Omit<RecordsCodeQualityReview, "fileHash"> & {
    readonly fileHash?: string
  })[]
  readonly auditPhases?: readonly RecordsAuditPhaseReview[]
  readonly auditor: string
  readonly auditedAt?: string
  readonly model?: string
  readonly sessionId?: string
  readonly requestId?: string
  readonly systemVersionId?: string
  readonly records?: WorkspaceRecords
}

/** Raised when a session audit fails node resolution, citation verification, or schema validation. */
export class SessionAuditError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SessionAuditError"
  }
}

function readContainedFile(rootDir: string, relPath: string): { readonly abs: string; readonly bytes: Buffer } {
  if (isAbsolute(relPath)) {
    throw new SessionAuditError(`Cited file "${relPath}" must be relative to the project root.`)
  }
  const resolvedRoot = resolve(rootDir)
  const abs = resolve(resolvedRoot, relPath)
  const rel = relative(resolvedRoot, abs)
  if (rel === "" || rel === ".." || rel.startsWith("../") || rel.startsWith("..\\") || isAbsolute(rel)) {
    throw new SessionAuditError(`Cited file "${relPath}" escapes the project root "${resolvedRoot}".`)
  }
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    throw new SessionAuditError(`Cited file "${relPath}" does not exist on disk in "${resolvedRoot}".`)
  }
  return { abs, bytes: readFileSync(abs) }
}

function verifyQuotedLine(rootDir: string, relPath: string, lineNumber: number, quotedText: string): void {
  const { bytes } = readContainedFile(rootDir, relPath)
  const lines = bytes.toString("utf8").replace(/\r\n/g, "\n").split("\n")
  if (!Number.isInteger(lineNumber) || lineNumber < 1 || lineNumber > lines.length) {
    throw new SessionAuditError(
      `Citation line ${lineNumber} in "${relPath}" is out of range (file has ${lines.length} lines).`,
    )
  }
  const actual = lines[lineNumber - 1]!.trim()
  const quoted = quotedText.trim()
  if (quoted === "") {
    throw new SessionAuditError(`Citation text for "${relPath}:${lineNumber}" must not be empty.`)
  }
  const exact = actual === quoted
  const validSubstring = quoted.length >= MIN_CITATION_SUBSTRING_LENGTH && actual.includes(quoted)
  if (!exact && !validSubstring) {
    throw new SessionAuditError(
      `Citation mismatch at "${relPath}:${lineNumber}": quoted text does not match the line on disk.`,
    )
  }
}

function verifyCodeQualityReviews(
  rootDir: string,
  reviews: readonly (Omit<RecordsCodeQualityReview, "fileHash"> & { readonly fileHash?: string })[],
): readonly RecordsCodeQualityReview[] {
  return reviews.map((review) => {
    const { bytes } = readContainedFile(rootDir, review.file)
    const diskHash = sha256Content(bytes)
    if (review.fileHash !== undefined && review.fileHash !== diskHash) {
      throw new SessionAuditError(
        `codeQuality fileHash mismatch for "${review.file}": expected disk hash ${diskHash}, got ${review.fileHash}.`,
      )
    }
    for (const finding of review.findings) {
      verifyQuotedLine(rootDir, finding.file, finding.line, finding.text)
    }
    return { ...review, fileHash: diskHash }
  })
}

function verifyAuditPhaseReviews(
  rootDir: string,
  reviews: readonly RecordsAuditPhaseReview[],
): readonly RecordsAuditPhaseReview[] {
  for (const review of reviews) {
    for (const finding of review.findings) {
      for (const quote of finding.quotes ?? []) {
        verifyQuotedLine(rootDir, quote.path, quote.line, quote.text)
      }
    }
  }
  return reviews
}

/** Build and validate a deterministic, content-addressed `session-audit` record. */
export function buildSessionAuditRecord(input: SessionAuditBuildInput): RecordsSessionAuditRecord {
  const start = resolveAuditStartNode(input.system, input.startNode)
  if (!start) {
    throw new SessionAuditError(
      `Unknown audit node "${input.startNode}" in project "${input.system.id}".`,
    )
  }
  const nodes = collectAuditChainNodes(input.system, start)
  const codeQuality = input.codeQuality
    ? verifyCodeQualityReviews(input.system.rootDir, input.codeQuality)
    : undefined
  const auditPhases = input.auditPhases
    ? verifyAuditPhaseReviews(input.system.rootDir, input.auditPhases)
    : undefined
  const systemVersionId =
    input.systemVersionId ?? resolveMatchingSystemVersionId(input.records, input.system, nodes)

  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "session-audit" as const,
    system: input.system.id,
    ...(systemVersionId ? { systemVersionId } : {}),
    startNode: start.id,
    nodes,
    result: input.result,
    confidence: input.confidence,
    evidence: input.evidence,
    differences: input.differences,
    ...(input.requirementReview ? { requirementReview: input.requirementReview } : {}),
    ...(codeQuality && codeQuality.length > 0 ? { codeQuality } : {}),
    ...(auditPhases && auditPhases.length > 0 ? { auditPhases } : {}),
    auditor: input.auditor,
    auditedAt: input.auditedAt ?? new Date().toISOString(),
    ...(input.model ? { model: input.model } : {}),
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
  }
  const record: RecordsSessionAuditRecord = { id: expectedRecordId(content), ...content }
  const validation = validateRecordsRecord(record)
  if (!validation.ok) {
    const details = validation.issues.map((issue) => `${issue.field} (${issue.expected})`).join(", ")
    throw new SessionAuditError(`Invalid session-audit record: ${details}`)
  }
  return validation.record as RecordsSessionAuditRecord
}
