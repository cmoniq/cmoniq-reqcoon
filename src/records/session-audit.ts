import { existsSync, readFileSync, statSync } from "node:fs"
import { isAbsolute, relative, resolve } from "node:path"
import { hashNodeContent, sha256Content } from "../core/hash.js"
import type { SystemAlignmentReport } from "../core/types.js"
import {
  GitReadError,
  readFileAtCommit,
  readTextAtCommit,
  resolveCommitSha,
  resolveRepositoryRoot,
} from "./git.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "./model.js"
import type {
  RecordsAuditDifference,
  RecordsAuditNode,
  RecordsSessionAuditRecord,
  RecordsSystemVersionRecord,
} from "./model.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsAuditPhaseReview,
  RecordsCodeQualityReview,
} from "./review-model.js"
import {
  collectAuditChainNodes,
  findChainArtefactFile,
  resolveAuditStartNode,
} from "./session-audit-nodes.js"
import { validateRecordsRecord } from "./validation.js"
import type { WorkspaceRecords } from "./workspace-records.js"

export {
  collectAuditChainNodes,
  resolveAuditStartNode,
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
  /** Optional sibling workspace systems for resolving cross-project workflow hashes (SRQ-REQ-097). */
  readonly workspaceSystems?: readonly SystemAlignmentReport[]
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

interface VersionGitContext {
  readonly repoRoot: string
  readonly commit: string
}

type VersionBindingCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string }

function resolveVersionGitContext(
  system: SystemAlignmentReport,
  version: RecordsSystemVersionRecord,
): VersionGitContext | undefined {
  try {
    const repoRoot = resolveRepositoryRoot(system.rootDir)
    const headSha = resolveCommitSha(system.rootDir, "HEAD")
    if (version.commits.some((entry) => entry.commit === headSha)) {
      return { repoRoot, commit: headSha }
    }
    for (const entry of version.commits) {
      try {
        return { repoRoot, commit: resolveCommitSha(system.rootDir, entry.commit) }
      } catch (err) {
        if (!(err instanceof GitReadError)) throw err
      }
    }
    return undefined
  } catch (err) {
    if (err instanceof GitReadError) return undefined
    throw err
  }
}

function committedNodeHash(
  system: SystemAlignmentReport,
  nodeId: string,
  relFile: string,
  gitCtx: VersionGitContext,
): string | undefined {
  const repoRel = relative(gitCtx.repoRoot, resolve(system.rootDir, relFile)).replace(/\\/g, "/")
  if (repoRel === "" || repoRel.startsWith("../") || repoRel === "..") return undefined
  try {
    if (nodeId.startsWith("VIS-") || nodeId.startsWith("PRQ-")) {
      return hashNodeContent(readTextAtCommit(gitCtx.repoRoot, gitCtx.commit, repoRel))
    }
    return sha256Content(readFileAtCommit(gitCtx.repoRoot, gitCtx.commit, repoRel))
  } catch (err) {
    if (err instanceof GitReadError) return undefined
    throw err
  }
}

function versionMatchesAuditedNodes(
  version: RecordsSystemVersionRecord,
  system: SystemAlignmentReport,
  nodes: readonly RecordsAuditNode[],
  requireGitForNonSnapshotted: boolean,
): VersionBindingCheck {
  const snapshotNodes = version.snapshot?.nodes
  if (!snapshotNodes || snapshotNodes.length === 0) {
    return { ok: false, reason: "version snapshot holds no nodes" }
  }
  const byId = new Map(snapshotNodes.map((n) => [n.id, n]))
  let gitResolved = false
  let gitCtx: VersionGitContext | undefined
  let matchedAny = false

  for (const node of nodes) {
    const exact = byId.get(node.id)
    if (exact) {
      if (exact.hash !== node.hash) {
        return { ok: false, reason: `node "${node.id}" hash does not match stored snapshot` }
      }
      matchedAny = true
      continue
    }
    if (node.kind === "requirement") {
      if (node.id.startsWith("SRQ-")) {
        return { ok: false, reason: `node "${node.id}" is absent from stored snapshot` }
      }
      const relFile = findChainArtefactFile(system, node.id)
      if (!relFile) return { ok: false, reason: `connected node "${node.id}" has no source file` }
      if (!gitResolved) {
        gitCtx = resolveVersionGitContext(system, version)
        gitResolved = true
      }
      if (gitCtx) {
        if (committedNodeHash(system, node.id, relFile, gitCtx) !== node.hash) {
          return { ok: false, reason: `connected node "${node.id}" on disk does not match committed version` }
        }
        continue
      }
      const isNonSnapshottedChain = node.id.startsWith("UC-") || node.id.startsWith("EPI-")
      if (!isNonSnapshottedChain || requireGitForNonSnapshotted) {
        return { ok: false, reason: `node "${node.id}" is absent from stored snapshot` }
      }
      continue
    }
    if (node.kind === "workflow") {
      const ownedLocally = (system.workflows ?? []).some((wf) => wf.id === node.id)
      if (ownedLocally) {
        return { ok: false, reason: `workflow node "${node.id}" is absent from stored snapshot` }
      }
      continue
    }
    const suffix = `/${node.id}`
    const suffixMatches = snapshotNodes.filter((n) => n.id.endsWith(suffix))
    if (suffixMatches.length !== 1 || suffixMatches[0]!.hash !== node.hash) {
      return { ok: false, reason: `file node "${node.id}" does not match stored snapshot` }
    }
    matchedAny = true
  }
  return matchedAny ? { ok: true } : { ok: false, reason: "no audited nodes matched stored snapshot" }
}

/**
 * Bind `systemVersionId` automatically only when the checkout matches a stored system
 * version AND every snapshotted and committed chain node matches that version.
 */
export function resolveMatchingSystemVersionId(
  records: WorkspaceRecords | undefined,
  system: SystemAlignmentReport,
  nodes: readonly RecordsAuditNode[],
): string | undefined {
  if (!records?.available || system.systemVersion?.matchesCheckout !== true) return undefined
  const version = records.systemVersions.find(
    (entry) => entry.id === system.systemVersion?.id && entry.system === system.id,
  )
  if (!version) return undefined
  return versionMatchesAuditedNodes(version, system, nodes, true).ok ? version.id : undefined
}

function validateSystemVersionBinding(
  records: WorkspaceRecords | undefined,
  system: SystemAlignmentReport,
  nodes: readonly RecordsAuditNode[],
  systemVersionId: string,
): VersionBindingCheck {
  const version = records?.available
    ? records.systemVersions.find((entry) => entry.id === systemVersionId)
    : undefined
  if (!version) {
    return {
      ok: false,
      reason: `systemVersionId "${systemVersionId}" was not found in stored system versions for project "${system.id}".`,
    }
  }
  if (version.system !== system.id) {
    return {
      ok: false,
      reason: `systemVersionId "${systemVersionId}" belongs to project "${version.system}", not "${system.id}".`,
    }
  }
  const match = versionMatchesAuditedNodes(version, system, nodes, false)
  return match.ok
    ? { ok: true }
    : { ok: false, reason: `systemVersionId "${systemVersionId}" does not match the audited nodes (${match.reason}).` }
}

/** Build and validate a deterministic, content-addressed `session-audit` record. */
export function buildSessionAuditRecord(input: SessionAuditBuildInput): RecordsSessionAuditRecord {
  const start = resolveAuditStartNode(input.system, input.startNode)
  if (!start) {
    throw new SessionAuditError(
      `Unknown audit node "${input.startNode}" in project "${input.system.id}". Name the id of a requirement or a use case of that project.`,
    )
  }
  const nodes = collectAuditChainNodes(input.system, start, input.workspaceSystems)
  const codeQuality = input.codeQuality
    ? verifyCodeQualityReviews(input.system.rootDir, input.codeQuality)
    : undefined
  const auditPhases = input.auditPhases
    ? verifyAuditPhaseReviews(input.system.rootDir, input.auditPhases)
    : undefined
  let systemVersionId: string | undefined
  if (input.systemVersionId !== undefined) {
    const binding = validateSystemVersionBinding(
      input.records,
      input.system,
      nodes,
      input.systemVersionId,
    )
    if (!binding.ok) {
      throw new SessionAuditError(binding.reason)
    }
    systemVersionId = input.systemVersionId
  } else {
    systemVersionId = resolveMatchingSystemVersionId(input.records, input.system, nodes)
  }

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
