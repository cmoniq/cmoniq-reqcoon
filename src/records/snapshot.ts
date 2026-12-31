import { posix } from "node:path"
import { isArtefactPageFile, parseArtefactPage, parseSrqRows, parseVisionPage } from "../core/parser.js"
import { appendWorkflowSnapshotNodes } from "./snapshot-workflows.js"
import { hashSrqDefinition, hashSrqTerms, sha256Content } from "../core/hash.js"
import { joinSnapshotRequirementText } from "../core/requirement-text.js"
import {
  commitTimestamp,
  listPathsAtCommit,
  pathTypeAtCommit,
  readFileAtCommit,
  readTextAtCommit,
  resolveCommitSha,
} from "./git.js"
import { checkRecordsSecrets } from "./secret-check.js"
import { readPackageMetadataAtCommit } from "./snapshot-package.js"
import { RECORDS_SCHEMA_VERSION, RECORDS_SNAPSHOT_NODE_KINDS, recordsContentId, recordsIdentityContent } from "./model.js"
import type { RecordsSnapshotNode, RecordsSystemCommit, RecordsSystemVersionRecord } from "./model.js"

/**
 * The snapshot of a system version.
 *
 * The snapshot is made from the commits and not from the working folder: an
 * uncommitted, untracked or ignored file can never get into it. It holds the nodes of
 * the graph — the requirements with their text and the files they are linked to with
 * their hashes — and never the content of a file.
 */

/** The error of a snapshot that could not be built. */
export class RecordsSnapshotError extends Error {
  constructor(
    /** What was read, without the content of it. */
    readonly what: string,
    message: string,
  ) {
    super(message)
    this.name = "RecordsSnapshotError"
  }
}

/** One repository of a system version. */
export interface RecordsRepositoryRef {
  /** The name of the repository — it is part of the identity of the version. */
  readonly name: string
  /** The path of the repository on this machine. */
  readonly path: string
  /** The commit to read — the head of the branch when it is not given. */
  readonly commit?: string
}

/** The settings of the snapshot. */
export interface RecordsSnapshotOptions {
  /** The system the version belongs to. */
  readonly system: string
  /** The repositories of the version — the first one holds the project. */
  readonly repositories: readonly RecordsRepositoryRef[]
  /** The path of the manifest of the system, relative to the root of its repository. */
  readonly manifestPath: string
  /** Optional separate repository that holds `manifestPath` (central workspace manifest). */
  readonly manifestRepository?: RecordsRepositoryRef
  /** Project root relative to the first repository when `manifestRepository` differs. */
  readonly projectRootInRepo?: string
}

/** What the manifest of a system says, as far as the snapshot needs it. */
interface SnapshotManifest {
  /** The root of the project, relative to the root of the repository. */
  readonly root: string
  /** The directories of the requirement rows, relative to the root of the repository. */
  readonly requirementDirs: readonly string[]
  /** The directories of the vision statements, relative to the root of the repository. */
  readonly visionDirs: readonly string[]
  /** The directories of the product requirements, relative to the root of the repository. */
  readonly intentDirs: readonly string[]
  /** Optional project-relative workflow specification files (`paths.workflows`, SRQ-REQ-097). */
  readonly workflowPaths: readonly string[]
  /** The links of the manifest. */
  readonly links: readonly {
    readonly srq: string
    readonly impl: readonly string[]
    readonly tests: readonly string[]
    readonly docs: readonly string[]
  }[]
}

/** A node of a snapshot while it is being built — the links are known later. */
interface MutableNode {
  id: string
  kind: string
  hash: string
  text?: string
  termsHash?: string
  links?: string[]
}

/** Read a string or a list of strings out of a section of a manifest. */
function readStringList(value: unknown, fallback: readonly string[]): string[] {
  if (typeof value === "string") return [value]
  if (Array.isArray(value)) return value.map((entry) => String(entry)).filter((entry) => entry !== "")
  return [...fallback]
}

/**
 * The root of the project in the repository.
 *
 * The manifest of a project names its root relative to the folder of the manifest — the
 * workspace keeps the manifests of every project in one folder — but the snapshot reads
 * the repository, so the root has to be the one of the repository.
 */
function projectRootInRepository(manifestPath: string, root: string): string {
  const slash = manifestPath.lastIndexOf("/")
  const dir = slash >= 0 ? manifestPath.slice(0, slash) : "."
  const joined = dir === "." ? root : `${dir}/${root}`
  const normalized = posix.normalize(joined)
  if (normalized === "." || normalized === "..") return normalized
  return normalized.replace(/^\.\//, "")
}

/**
 * The manifest of a system out of its text.
 *
 * The manifest is JSON: a file that does not hold a JSON object is a refusal, because a
 * manifest the tool cannot read is a manifest it cannot report on.
 */
function parseSnapshotManifest(text: string, manifestPath: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (cause) {
    throw new RecordsSnapshotError(
      manifestPath,
      `The manifest ${manifestPath} of the snapshot is not readable JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
    )
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new RecordsSnapshotError(
      manifestPath,
      `The manifest ${manifestPath} of the snapshot holds no object.`,
    )
  }
  return parsed as Record<string, unknown>
}

/** Read the manifest of a system out of its text. */
function readSnapshotManifest(
  text: string,
  manifestPath: string,
  projectRootOverride?: string,
): SnapshotManifest {
  const parsed = parseSnapshotManifest(text, manifestPath)
  const system = (parsed.system ?? parsed) as Record<string, unknown>
  const paths = (parsed.paths ?? {}) as Record<string, unknown>
  const base = typeof paths.base === "string" && paths.base !== "" ? paths.base : ".specify"
  const declaredRoot = typeof system.root === "string" && system.root !== "" ? system.root : "."
  const root = projectRootOverride ?? projectRootInRepository(manifestPath, declaredRoot)

  const linksRaw = Array.isArray(parsed.links) ? (parsed.links as Record<string, unknown>[]) : []
  const links = linksRaw
    .map((link) => ({
      srq: String(link.srq ?? ""),
      impl: readStringList(link.impl, []),
      tests: readStringList(link.tests ?? link.unit_tests, []),
      docs: readStringList(link.docs, []),
    }))
    .filter((link) => link.srq !== "")

  return {
    root,
    requirementDirs: readStringList(paths.requirements, [`${base}/system-requirements`]),
    visionDirs: readStringList(paths.vision, [`${base}/vision`]),
    intentDirs: readStringList(paths.intent, [`${base}/intent`]),
    workflowPaths: readStringList(paths.workflows, []),
    links,
  }
}

/** The path of a file in the repository, with the slashes of the repository. */
function repoPath(root: string, path: string): string {
  const joined = root === "." ? path : `${root}/${path}`
  return joined.replace(/^\.\//, "").replace(/\/+/g, "/")
}

/**
 * Build the snapshot of a system version and the record that carries it.
 *
 * The record is refused when the text of a node carries a credential: the check runs
 * before the record is built, and its answer names the category of the hit and never the
 * content that it found.
 */
export function buildSystemVersionSnapshot(
  options: RecordsSnapshotOptions,
): RecordsSystemVersionRecord {
  const first = options.repositories[0]
  if (!first) {
    throw new RecordsSnapshotError("the repository", "a system version needs a repository")
  }

  const sha = resolveCommitSha(first.path, first.commit ?? "HEAD")
  const committedAt = commitTimestamp(first.path, sha)
  const manifestRepo = options.manifestRepository
  const manifestSha = manifestRepo
    ? resolveCommitSha(manifestRepo.path, manifestRepo.commit ?? "HEAD")
    : sha
  const manifestText = readTextAtCommit(
    manifestRepo ? manifestRepo.path : first.path,
    manifestSha,
    options.manifestPath,
  )
  const manifest = readSnapshotManifest(
    manifestText,
    options.manifestPath,
    manifestRepo ? (options.projectRootInRepo ?? ".") : undefined,
  )

  const commits: RecordsSystemCommit[] = options.repositories.map((repository) => ({
    repository: repository.name,
    commit: resolveCommitSha(repository.path, repository.commit ?? "HEAD"),
  }))
  if (manifestRepo && !commits.some((entry) => entry.repository === manifestRepo.name)) {
    commits.push({ repository: manifestRepo.name, commit: manifestSha })
  }

  const nodes: MutableNode[] = []
  const linksOfNode = new Map<string, Set<string>>()
  const knownIds = new Set<string>()
  const srqFileById = new Map<string, string>()
  const referenceLinks: Array<{ readonly ownerId: string; readonly paths: readonly string[] }> = []

  /** Remember that two nodes are connected. */
  const connect = (id: string, other: string): void => {
    const set = linksOfNode.get(id) ?? new Set<string>()
    set.add(other)
    linksOfNode.set(id, set)
  }

  /** Whether a declared reference path stays inside the project root. */
  const isSafeRelativeRef = (refPath: string): boolean => {
    if (!refPath || refPath.startsWith("/") || /^[A-Za-z]:[\\/]/.test(refPath)) return false
    const parts = refPath.replace(/\\/g, "/").split("/")
    let depth = 0
    for (const part of parts) {
      if (!part || part === ".") continue
      if (part === "..") {
        depth -= 1
        if (depth < 0) return false
      } else {
        depth += 1
      }
    }
    return depth > 0
  }

  /** The nodes of the requirement rows. */
  for (const dir of manifest.requirementDirs) {
    const directory = repoPath(manifest.root, dir)
    const files = listPathsAtCommit(first.path, sha, directory).filter((file) => file.endsWith(".md"))
    for (const file of files) {
      const text = readTextAtCommit(first.path, sha, file)
      const area = file.slice(file.lastIndexOf("/") + 1, -3)
      for (const row of parseSrqRows(text, file, area)) {
        nodes.push({
          id: row.id,
          kind: RECORDS_SNAPSHOT_NODE_KINDS.requirement,
          hash: hashSrqDefinition(row),
          text: joinSnapshotRequirementText(row.requirement, row.verification),
          termsHash: hashSrqTerms(row.terms),
        })
        knownIds.add(row.id)
        srqFileById.set(row.id, file)
        if (row.references.length > 0) referenceLinks.push({ ownerId: row.id, paths: row.references })
      }
    }
  }

  /** Vision statement nodes (read first so PRQs can link upward to them). */
  const visionIds = new Set<string>()
  for (const dir of manifest.visionDirs) {
    const directory = repoPath(manifest.root, dir)
    for (const file of listPathsAtCommit(first.path, sha, directory)) {
      if (!isArtefactPageFile(file.slice(file.lastIndexOf("/") + 1))) continue
      const text = readTextAtCommit(first.path, sha, file)
      const page = parseVisionPage(text)
      if (!page) continue
      nodes.push({
        id: page.id,
        kind: RECORDS_SNAPSHOT_NODE_KINDS.vision,
        hash: page.contentHash,
        text,
      })
      knownIds.add(page.id)
      visionIds.add(page.id)
      if (page.references.length > 0) referenceLinks.push({ ownerId: page.id, paths: page.references })
    }
  }

  /**
   * The nodes of the product requirements, linked upward to the vision they name.
   *
   * A product requirement may name no vision statement — it is then a product
   * requirement without a vision, which is valid. A vision statement that is not
   * committed is not a node of the snapshot, so it can be no link either.
   */
  for (const dir of manifest.intentDirs) {
    const directory = repoPath(manifest.root, dir)
    for (const file of listPathsAtCommit(first.path, sha, directory)) {
      if (!isArtefactPageFile(file.slice(file.lastIndexOf("/") + 1))) continue
      const text = readTextAtCommit(first.path, sha, file)
      const page = parseArtefactPage(text, "PRQ")
      if (!page) continue
      nodes.push({
        id: page.id,
        kind: RECORDS_SNAPSHOT_NODE_KINDS.prq,
        hash: page.contentHash,
        text,
      })
      knownIds.add(page.id)
      if (page.references.length > 0) referenceLinks.push({ ownerId: page.id, paths: page.references })
      for (const visionId of page.visions) {
        if (!visionIds.has(visionId)) continue
        connect(page.id, visionId)
        connect(visionId, page.id)
      }
    }
  }

  /** The nodes of the files that the requirements are linked to. */
  for (const link of manifest.links) {
    for (const [group, paths] of [
      ["impl", link.impl],
      ["test", link.tests],
      ["doc", link.docs],
    ] as const) {
      for (const path of paths) {
        const full = repoPath(manifest.root, path)
        if (group === "doc" && full === srqFileById.get(link.srq)) continue
        const type = pathTypeAtCommit(first.path, sha, full)
        if (type === undefined) continue
        const files = type === "directory" ? listPathsAtCommit(first.path, sha, full) : [full]
        for (const file of files) {
          if (!knownIds.has(file)) {
            const content = readFileAtCommit(first.path, sha, file)
            nodes.push({ id: file, kind: RECORDS_SNAPSHOT_NODE_KINDS[group], hash: sha256Content(content) })
            knownIds.add(file)
          }
          connect(link.srq, file)
          connect(file, link.srq)
        }
      }
    }
  }

  /** Normative reference files declared inline via `ref:<relative-path>` (SRQ-REQ-087). */
  for (const { ownerId, paths } of referenceLinks) {
    for (const refPath of paths) {
      if (!isSafeRelativeRef(refPath)) continue
      const full = repoPath(manifest.root, refPath)
      if (pathTypeAtCommit(first.path, sha, full) !== "file") continue
      if (!knownIds.has(full)) {
        nodes.push({ id: full, kind: RECORDS_SNAPSHOT_NODE_KINDS.reference, hash: sha256Content(readFileAtCommit(first.path, sha, full)) })
        knownIds.add(full)
      }
      connect(ownerId, full)
      connect(full, ownerId)
    }
  }

  appendWorkflowSnapshotNodes({
    repoDir: first.path, sha, manifestRoot: manifest.root, workflowPaths: manifest.workflowPaths,
    nodes, knownIds, repoPath, isSafeRelativeRef, connect,
  })

  for (const node of nodes) {
    const links = linksOfNode.get(node.id)
    if (links && links.size > 0) node.links = [...links].sort()
  }

  const check = checkRecordsSecrets(
    nodes.flatMap((n) => [{ text: n.id }, ...(n.text ? [{ text: n.text }] : []), ...(n.links ?? []).map((link) => ({ text: link }))]),
  )
  if (!check.ok) throw new RecordsSnapshotError("the content of the snapshot", `the snapshot carries a ${check.category} and is not sent`)

  const pkg = readPackageMetadataAtCommit(first.path, sha, manifest.root)
  const content = {
    kind: "system-version" as const, schemaVersion: RECORDS_SCHEMA_VERSION, system: options.system,
    commits, snapshot: { nodes: nodes as readonly RecordsSnapshotNode[] }, committedAt, ...pkg,
  }
  return { ...content, id: recordsContentId("system-version", recordsIdentityContent(content)) }
}
