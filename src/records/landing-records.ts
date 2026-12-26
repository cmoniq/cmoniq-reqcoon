import { existsSync, readFileSync, realpathSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { discoverWorkspaceManifests, loadSystemManifest } from "../core/manifest.js"
import type { SystemManifest } from "../core/types.js"
import { text } from "./cli-args.js"
import { readRecordsAs, writeRecordsRecord } from "./records-connection.js"
import type { Arguments } from "./cli-args.js"
import type { RecordsDelivery } from "./client.js"
import { changedPathsBetween, GitReadError, resolveRepositoryRoot } from "./git.js"
import {
  resolveLandingAuditStateDir,
  scheduleLandingAuditJob,
  type LandingAuditScheduleResult,
} from "./landing-audits-worker.js"
import { buildSystemVersionSnapshot } from "./snapshot.js"

/**
 * The records of a landing (SRQ-HRN-111).
 *
 * The step that follows a landing stores the snapshot of the landed commit in the store
 * of the records and starts the audits of the nodes that changed with it. The rules live in
 * the repository that is landed (`.reqcoon/records.json`), so every repository names its
 * own system, its own projects and its own auditor; the command itself knows none of them.
 */

/** The name of the file that holds the rules of the records of a landing. */
export const LANDING_RECORDS_FILE = ".reqcoon/records.json"

/** The rules of the records of a landing, read from the repository that is landed. */
export interface LandingRecordsRules {
  /** The file the rules were read from. */
  readonly source: string
  /** The id of the system the snapshot belongs to. */
  readonly system: string
  /** The directory of the workspace, relative to the root of the repository. */
  readonly workspace: string
  /** The projects whose nodes are audited. */
  readonly projects: readonly string[]
  /** Whether the audits start after the landing. */
  readonly automaticAudits: boolean
  /** Whether the background landing worker records `test-report` records for changed projects. */
  readonly recordTestReports: boolean
  /** The tool that audits the changed nodes, relative to the root of the repository. */
  readonly auditor: string
}

/** A rules file that cannot be read as the rules of the records of a landing. */
export class LandingRecordsError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "LandingRecordsError"
  }
}

/** The rules of the records of a landing; undefined when the repository names none. */
export function readLandingRecordsRules(repoRoot: string): LandingRecordsRules | undefined {
  const file = join(repoRoot, LANDING_RECORDS_FILE)
  if (!existsSync(file)) return undefined
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, "utf8")) as unknown
  } catch (err) {
    throw new LandingRecordsError(
      `Could not read ${file}: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new LandingRecordsError(`${file} must hold a JSON object.`)
  }
  const table = raw as Record<string, unknown>
  const system = typeof table["system"] === "string" ? table["system"].trim() : ""
  if (!system) throw new LandingRecordsError(`${file} needs "system": the id of the system.`)
  const workspace = typeof table["workspace"] === "string" ? table["workspace"].trim() : ""
  if (!workspace) throw new LandingRecordsError(`${file} needs "workspace": the workspace of the system.`)
  const projects = table["projects"]
  if (!Array.isArray(projects) || !projects.every((entry) => typeof entry === "string" && entry !== "")) {
    throw new LandingRecordsError(`${file} needs "projects": the projects whose nodes are audited.`)
  }
  const auditor = typeof table["auditor"] === "string" ? table["auditor"].trim() : ""
  if (!auditor) throw new LandingRecordsError(`${file} needs "auditor": the tool that audits the nodes.`)
  return {
    source: file,
    system,
    workspace,
    projects: projects as string[],
    automaticAudits: table["automatic_audits"] === "on",
    recordTestReports: table["record_test_reports"] === "on",
    auditor,
  }
}

/** The manifest of a system in a workspace. */
function manifestOf(workspaceRoot: string, system: string): SystemManifest {
  const manifests = discoverWorkspaceManifests(workspaceRoot)
  const systems: string[] = []
  for (const path of manifests) {
    const manifest = loadSystemManifest(path)
    if (manifest.id === system) return manifest
    systems.push(manifest.id)
  }
  throw new LandingRecordsError(
    `The workspace ${workspaceRoot} knows no system '${system}'. It knows: ${systems.join(", ")}.`,
  )
}

/** The outcome of snapshotting the primary system and changed/missing monorepo projects. */
export interface LandingSnapshotsResult {
  readonly primary: RecordsDelivery
  readonly projects: readonly string[]
  readonly queuedCount: number
}

/** Snapshot one system at `commit` (same-repo or cross-repo manifest) and write it into workspace records. */
async function snapshotSystemAtCommit(
  workspaceRoot: string,
  manifest: SystemManifest,
  projectRepoRoot: string,
  commit: string,
  args: Arguments,
): Promise<RecordsDelivery> {
  const realRootDir = realpathSync(manifest.rootDir)
  const realManifestPath = realpathSync(manifest.manifestPath)
  const manifestRepoRoot = realpathSync(resolveRepositoryRoot(dirname(realManifestPath)))
  const crossRepo = manifestRepoRoot !== projectRepoRoot
  const manifestPath = relative(
    crossRepo ? manifestRepoRoot : projectRepoRoot,
    realManifestPath,
  ).replace(/\\/g, "/")
  const projectRootInRepo = crossRepo
    ? relative(projectRepoRoot, realRootDir).replace(/\\/g, "/") || "."
    : undefined
  const record = buildSystemVersionSnapshot({
    system: manifest.id,
    repositories: [{ name: "the project", path: projectRepoRoot, commit }],
    manifestPath,
    ...(crossRepo
      ? { manifestRepository: { name: "workspace", path: manifestRepoRoot }, projectRootInRepo }
      : {}),
  })
  return writeRecordsRecord("recorder", record, { workspaceRoot, endpoint: text(args, "url") })
}

/**
 * Store the landed snapshot with the other workspace records (SRQ-REQ-080).
 *
 * The snapshot holds the nodes of the system at the commit that landed; the service keeps
 * one version per commit, so a commit that lands twice is stored once.
 */
export async function storeLandingSnapshot(
  rules: LandingRecordsRules,
  repoRoot: string,
  commit: string,
  args: Arguments,
): Promise<RecordsDelivery> {
  const workspaceRoot = resolve(repoRoot, rules.workspace)
  const manifest = manifestOf(workspaceRoot, rules.system)
  const projectRoot = resolveRepositoryRoot(manifest.rootDir)
  return snapshotSystemAtCommit(workspaceRoot, manifest, projectRoot, commit, args)
}

/**
 * Store snapshots for `rules.system` plus every same-repository monorepo project listed
 * in `rules.projects` or discovered in the workspace manifests whose files or manifest
 * changed in `base..commit`, or that has no stored snapshot yet.
 *
 * Including discovered same-repo workspace manifests prevents newly registered projects
 * (in `.reqcoon/workspace.json`) from missing a `system-version` when `.reqcoon/records.json`
 * has not duplicated their ID yet. External-repository projects (different git root) are
 * skipped cleanly so a monorepo landing never fails trying to read another repository's commit.
 */
export async function storeLandingSnapshots(
  rules: LandingRecordsRules,
  repoRoot: string,
  base: string,
  commit: string,
  args: Arguments,
): Promise<LandingSnapshotsResult> {
  const workspaceRoot = resolve(repoRoot, rules.workspace)
  const primaryManifest = manifestOf(workspaceRoot, rules.system)
  const primaryRepoRoot = realpathSync(resolveRepositoryRoot(primaryManifest.rootDir))
  const primary = await snapshotSystemAtCommit(workspaceRoot, primaryManifest, primaryRepoRoot, commit, args)

  const snapshotted = [rules.system]
  let queuedCount = primary.outcome === "queued" ? 1 : 0
  const byId = new Map(
    discoverWorkspaceManifests(workspaceRoot).map((path) => {
      const m = loadSystemManifest(path)
      return [m.id, m] as const
    }),
  )
  const extraIds = [...new Set([...rules.projects, ...byId.keys()])].filter((id) => id !== rules.system)
  if (extraIds.length === 0) return { primary, projects: snapshotted, queuedCount }

  const changed = changedPathsBetween(primaryRepoRoot, base, commit)
  const existing = await readRecordsAs("recorder", { workspaceRoot, endpoint: text(args, "url") })
  const systemsWithVersion = new Set(existing.systemVersions.map((v) => v.system))

  for (const id of extraIds) {
    const manifest = byId.get(id)
    if (!manifest) continue
    let projectRepoRoot: string
    try {
      projectRepoRoot = realpathSync(resolveRepositoryRoot(manifest.rootDir))
    } catch (error) {
      if (error instanceof GitReadError) continue
      throw error
    }
    if (projectRepoRoot !== primaryRepoRoot) continue

    const manifestRel = relative(primaryRepoRoot, realpathSync(manifest.manifestPath)).replace(/\\/g, "/")
    const projectRel = relative(primaryRepoRoot, realpathSync(manifest.rootDir)).replace(/\\/g, "/")
    const touched =
      changed === undefined ||
      !systemsWithVersion.has(id) ||
      changed.some(
        (path) =>
          path === manifestRel ||
          projectRel === "" ||
          projectRel === "." ||
          path === projectRel ||
          path.startsWith(`${projectRel}/`),
      )
    if (!touched) continue

    const delivery = await snapshotSystemAtCommit(workspaceRoot, manifest, primaryRepoRoot, commit, args)
    if (delivery.outcome === "queued") queuedCount += 1
    snapshotted.push(id)
  }

  return { primary, projects: snapshotted, queuedCount }
}

/** Outcome of scheduling background audit planning after a landing. */
export type LandingAuditsOutcome =
  | { readonly status: "disabled"; readonly spawned: 0 }
  | LandingAuditScheduleResult

/**
 * Schedule one detached, serialized workspace-wide audit-planning pass for the landed
 * commit range (SRQ-HRN-111).
 *
 * Overlapping landings coalesce behind a repository lock rather than spawning one
 * detached `reqoncile plan-audits` process per project.
 */
export function scheduleLandingAudits(
  rules: LandingRecordsRules,
  repoRoot: string,
  base: string,
  commit: string,
  snapshottedProjects: readonly string[] = [],
): LandingAuditsOutcome {
  if (!rules.automaticAudits && !rules.recordTestReports) return { status: "disabled", spawned: 0 }
  const workspaceRoot = resolve(repoRoot, rules.workspace)
  const auditor = resolve(repoRoot, rules.auditor)
  const stateDir = resolveLandingAuditStateDir(repoRoot, workspaceRoot)
  const testReportProjects = rules.recordTestReports ? snapshottedProjects : []
  let auditProjects: readonly string[] | undefined
  try {
    const landedRepo = realpathSync(resolveRepositoryRoot(repoRoot))
    const wsRepo = realpathSync(resolveRepositoryRoot(workspaceRoot))
    if (landedRepo !== wsRepo) {
      auditProjects = [...new Set([rules.system, ...rules.projects])]
    }
  } catch {
    // Same-repo or non-git fixture fallback keeps workspace-wide planning.
  }
  return scheduleLandingAuditJob({
    stateDir,
    workspaceRoot,
    auditor,
    base,
    commit,
    runAudits: rules.automaticAudits,
    testReportProjects,
    ...(auditProjects ? { auditProjects } : {}),
  })
}

/**
 * Start the background workspace-wide audit planning pass for the landed commit range.
 *
 * Returns the number of detached worker processes spawned (`1` when started, `0` when
 * disabled or coalesced into an already-running serialized worker).
 */
export function startLandingAudits(
  rules: LandingRecordsRules,
  repoRoot: string,
  base: string,
  commit: string,
): number {
  return scheduleLandingAudits(rules, repoRoot, base, commit).spawned
}
