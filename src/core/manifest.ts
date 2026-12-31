import { cmoniqToolsPath, readCmoniqUiUrls } from "@cmoniq/cmoniq-config"
import { existsSync, readdirSync } from "node:fs"
import { basename, dirname, isAbsolute, join, resolve } from "node:path"
import type {
  ProjectMode,
  SystemColour,
  SystemDependencyDeclaration,
  SystemLinkDeclaration,
  SystemManifest,
  SystemRizzstructionsConfig,
  SystemScopeConfig,
  SystemTestCase,
  SystemTestConfig,
  TestClass,
  WorkspaceRizzstructionsConfig,
} from "./types.js"
import type { ElementExtractorSpec } from "./element-types.js"
import { str, strArr, strOrArr } from "./config/config-value.js"
import {
  LEGACY_STANDALONE_MANIFEST_NAME,
  PROJECTS_FOLDER,
  STANDALONE_MANIFEST_NAME,
  jsonPathOf,
} from "./config/config-paths.js"
import { findStandaloneManifests } from "./config/find-configs.js"
import {
  legacyConfigRefusal,
  legacyConfigsWithoutJson,
  readManifestConfig,
  readWorkspaceConfig,
} from "./config/read-config.js"

/** Seconds a functional test run may take before it is killed and reported as an error. */
export const DEFAULT_TEST_TIMEOUT_SECONDS = 900

/**
 * The environment variable that moves the writable state of a workspace out of it.
 *
 * A board mounts the workspace read-only: there the reviews and the test results live
 * in a directory of their own, and the cockpit writes there.
 */
export const STATE_DIR_ENV = "REQCOON_STATE_DIR"

function readScopeConfig(raw: unknown): SystemScopeConfig | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const sec = raw as Record<string, unknown>
  const epics = strArr(sec.epics)
  const excludeEpics = strArr(sec.exclude_epics)
  const areas = strArr(sec.areas)
  const excludeAreas = strArr(sec.exclude_areas)
  if (!epics.length && !excludeEpics.length && !areas.length && !excludeAreas.length) return undefined
  return {
    ...(epics.length ? { epics } : {}),
    ...(excludeEpics.length ? { excludeEpics } : {}),
    ...(areas.length ? { areas } : {}),
    ...(excludeAreas.length ? { excludeAreas } : {}),
  }
}

function resolvePath(base: string, p: string): string {
  return isAbsolute(p) ? p : resolve(base, p)
}

/**
 * Read the optional `[[coverage.elements]]` declarations of a manifest.
 *
 * An element extractor names the parts of a structured file — a skill, a tool, a cron
 * job, a channel — that a use case may claim. A declaration without a kind, or without
 * a glob and a file, names nothing and is skipped: half a declaration is a typo, not a
 * feature.
 */
function readElementSpecs(raw: unknown): ElementExtractorSpec[] {
  if (!Array.isArray(raw)) return []
  const specs: ElementExtractorSpec[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue
    const sec = entry as Record<string, unknown>
    const kind = str(sec.kind)
    const glob = str(sec.glob)
    const file = str(sec.file)
    if (!kind || (!glob && !file)) continue
    const nameFromRaw = str(sec.name_from)
    const nameFrom =
      nameFromRaw === "parent_dir" || nameFromRaw === "file_stem" || nameFromRaw === "basename"
        ? nameFromRaw
        : undefined
    const jsonPath = str(sec.json_path)
    const name = str(sec.name)
    specs.push({
      kind,
      ...(glob ? { glob } : {}),
      ...(nameFrom ? { nameFrom } : {}),
      ...(file ? { file } : {}),
      ...(jsonPath ? { jsonPath } : {}),
      ...(name ? { name } : {}),
    })
  }
  return specs
}

/**
 * Read the optional `[rizzstructions]` section of the workspace registry.
 *
 * The section names the file that holds the project handbooks and, optionally, the studio
 * that edits them. A workspace without the section is not connected to `rizzstructions`:
 * the function then returns `undefined` and every caller stays exactly as it was.
 */
export function loadWorkspaceRizzstructionsConfig(
  workspaceRoot: string,
): WorkspaceRizzstructionsConfig | undefined {
  const parsed = readWorkspaceConfig(workspaceRoot)
  if (!parsed) return undefined
  const sec = parsed.rizzstructions
  if (!sec || typeof sec !== "object" || Array.isArray(sec)) return undefined
  const targetsFile = str((sec as Record<string, unknown>).targets_file)
  if (!targetsFile) return undefined
  const uiUrl = str((sec as Record<string, unknown>).ui_url) ?? readToolsRizzstructionsUiUrl()
  return {
    targetsFile,
    ...(uiUrl ? { uiUrl } : {}),
  }
}

function readToolsRizzstructionsUiUrl(): string | undefined {
  try {
    return readCmoniqUiUrls(cmoniqToolsPath()).rizzstructions
  } catch {
    return undefined
  }
}

/**
 * Read the optional `[rizzstructions]` section of a project manifest.
 *
 * The section names the project handbook of the project; without it the project handbook id of the
 * project is the id of its project handbook.
 */
function readRizzstructionsConfig(raw: unknown): SystemRizzstructionsConfig | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const target = str((raw as Record<string, unknown>).target)
  return target ? { target } : {}
}

/**
 * The workspace a manifest belongs to.
 *
 * A central manifest lives in `<workspace>/.reqcoon/projects/`, a standalone one beside its
 * own files. The workspace root is where `.reqcoon/` and `.reqoncile/` live, so the bridges
 * that read them need it.
 */
export function resolveWorkspaceRoot(manifest: SystemManifest): string {
  const manifestDir = dirname(manifest.manifestPath)
  if (basename(manifestDir) === "projects" && basename(dirname(manifestDir)) === ".reqcoon") {
    return dirname(dirname(manifestDir))
  }
  return manifest.rootDir
}

/** Load a single system's `alignment.json` manifest. */
export function loadSystemManifest(manifestPath: string): SystemManifest {
  const absManifest = resolve(manifestPath)
  const manifestDir = dirname(absManifest)
  const parsed = readManifestConfig(absManifest)

  const sys = (parsed.system ?? parsed) as Record<string, unknown>
  const pathsSec = (parsed.paths ?? {}) as Record<string, unknown>
  const rootRel = str(sys.root, ".")
  const rootDir = resolvePath(manifestDir, rootRel)

  const id = str(sys.id)
  if (!id) throw new Error(`Manifest ${absManifest} is missing [system].id`)

  const linksRaw = Array.isArray(parsed.links) ? (parsed.links as Record<string, unknown>[]) : []
  const links: SystemLinkDeclaration[] = linksRaw
    .map((l) => ({
      srq: str(l.srq),
      impl: strArr(l.impl),
      tests: strArr(l.tests),
      unit_tests: strArr(l.unit_tests),
      deployment_tests: strArr(l.deployment_tests),
      docs: strArr(l.docs),
    }))
    .filter((l) => l.srq.length > 0)

  const depsRaw = Array.isArray(parsed.dependencies) ? (parsed.dependencies as Record<string, unknown>[]) : []
  const dependencies: SystemDependencyDeclaration[] = depsRaw
    .map((d) => ({
      target: str(d.target),
      kind: str(d.kind, "uses"),
      ...(str(d.srq) ? { srq: str(d.srq) } : {}),
      ...(str(d.note) ? { note: str(d.note) } : {}),
    }))
    .filter((d) => d.target.length > 0)

  const reqBase = str(pathsSec.base, ".specify")
  const rawMode = str(sys.mode, "internal").toLowerCase()
  const mode: ProjectMode = rawMode === "external" ? "external" : "internal"

  // If the manifest lives inside `.reqcoon/projects/<name>.toml`, the writable state lives
  // centrally, so that zero dotfiles are ever written inside the target repos.
  const inCentralProjects =
    basename(manifestDir) === "projects" && basename(dirname(manifestDir)) === ".reqcoon"
  // The writable state of a central workspace lives next to its manifests. A workspace
  // that is mounted read-only names another directory in the environment: the manifests
  // stay where they are, and the cockpit writes into the directory it was given.
  const stateDir = process.env[STATE_DIR_ENV]?.trim()
  const writableRoot = inCentralProjects
    ? stateDir
      ? resolve(stateDir)
      : dirname(manifestDir)
    : rootDir

  // The recorded functional test results live in the writable state of the workspace:
  // central for a workspace, inside the project's own `.alignment` folder for a standalone
  // manifest.
  const defaultTestResultsPath = inCentralProjects
    ? join(writableRoot, "test-results", `${id}.json`)
    : resolvePath(rootDir, `.alignment/test-results/${id}.json`)
  const explicitTestResults = str(pathsSec.test_results)
  const testResultsPath = explicitTestResults
    ? resolvePath(inCentralProjects ? dirname(manifestDir) : rootDir, explicitTestResults)
    : defaultTestResultsPath

  // The human reviews live in the writable state as well: they are read by the import of
  // the old reviews, and the Cockpit writes the new ones into the service of the records.
  const defaultReviewsPath = inCentralProjects
    ? join(writableRoot, "reviews", `${id}.json`)
    : resolvePath(rootDir, `.alignment/reviews/${id}.json`)
  const explicitReviews = str(pathsSec.reviews)
  const reviewsPath = explicitReviews
    ? resolvePath(inCentralProjects ? dirname(manifestDir) : rootDir, explicitReviews)
    : defaultReviewsPath

  // The record of the release the copy of the workspace holds: the refresh of the copy
  // writes it after it moved the copy, and the cockpit names it in the report. It lives
  // beside the reviews, because both are facts about the deployment.
  const defaultReleasePath = inCentralProjects
    ? join(writableRoot, "release.json")
    : resolvePath(rootDir, ".alignment/release.json")
  const explicitRelease = str(pathsSec.release)
  const releasePath = explicitRelease
    ? resolvePath(inCentralProjects ? dirname(manifestDir) : rootDir, explicitRelease)
    : defaultReleasePath

  const tests = readTestConfig(parsed.tests, rootDir)
  const scope = readScopeConfig(parsed.scope)
  const docsUrl = str(sys.docs_url)
  const rizzstructions = readRizzstructionsConfig(parsed.rizzstructions)
  const coverage = (parsed.coverage ?? {}) as Record<string, unknown>
  const elements = readElementSpecs(coverage.elements)

  return {
    id,
    name: str(sys.name, id),
    prefix: str(sys.prefix, id.slice(0, 3).toUpperCase()),
    mode,
    colour: (str(sys.colour, "info") as SystemColour) || "info",
    description: str(sys.description),
    ...(docsUrl ? { docsUrl } : {}),
    rootDir,
    manifestPath: absManifest,
    paths: {
      intent: (pathsSec.intent ? strOrArr(pathsSec.intent, reqBase) : [reqBase, join(reqBase, "intent")]).map((p) =>
        resolvePath(rootDir, p),
      ),
      epics: strOrArr(pathsSec.epics, join(reqBase, "epics")).map((p) => resolvePath(rootDir, p)),
      useCases: strOrArr(pathsSec.use_cases, join(reqBase, "use-cases")).map((p) => resolvePath(rootDir, p)),
      requirements: strOrArr(pathsSec.requirements, join(reqBase, "system-requirements")).map((p) => resolvePath(rootDir, p)),
      // The vision statements of the project: `.specify/vision/` unless the manifest
      // names another folder.
      vision: strOrArr(pathsSec.vision, join(reqBase, "vision")).map((p) => resolvePath(rootDir, p)),
      // Optional project-relative multi-kind workflow specifications (explicit opt-in; SRQ-REQ-097).
      workflows: pathsSec.workflows ? strOrArr(pathsSec.workflows, "").filter(Boolean) : [],
      ...(str(pathsSec.design) ? { design: str(pathsSec.design) } : {}),
      testResults: testResultsPath,
      reviews: reviewsPath,
      release: releasePath,
    },
    ...(scope ? { scope } : {}),
    trackedImpl: strArr(sys.tracked_impl ?? coverage.tracked_impl),
    ignoreImpl: strArr(sys.ignore_impl ?? coverage.ignore_impl),
    // The pages that list the parts of the project: the list a reader can trust. A
    // project that names none is not checked against one.
    elementDocs: strArr(coverage.element_docs),
    ...(elements.length ? { elements } : {}),
    links,
    dependencies,
    ...(tests ? { tests } : {}),
    ...(rizzstructions ? { rizzstructions } : {}),
  }
}

/**
 * Read the optional `[tests]` section of a manifest.
 *
 * A section without a `command` is not a test configuration: the project declares no
 * functional tests, which is a different statement from "the tests pass".
 */
function readTestConfig(raw: unknown, rootDir: string): SystemTestConfig | undefined {
  const sec = (raw ?? {}) as Record<string, unknown>
  const command = str(sec.command)
  if (!command) return undefined

  const casesRaw = Array.isArray(sec.cases) ? (sec.cases as Record<string, unknown>[]) : []
  const cases: SystemTestCase[] = casesRaw
    .map((c) => ({ srq: str(c.srq), command: str(c.command), class: readTestClass(c.class) }))
    .filter((c) => c.srq.length > 0 && c.command.length > 0)

  const timeoutRaw = Number(sec.timeout ?? DEFAULT_TEST_TIMEOUT_SECONDS)
  const timeoutSeconds = Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? timeoutRaw : DEFAULT_TEST_TIMEOUT_SECONDS

  const cwd = str(sec.cwd)
  return {
    command,
    cwd: cwd ? resolvePath(rootDir, cwd) : rootDir,
    timeoutSeconds,
    class: readTestClass(sec.class),
    cases,
  }
}

/**
 * Read the class of a test.
 *
 * A test without a class is a test of the code: the code class runs without a
 * deployment, and it is the class the cockpit can run on its own. A name that is
 * neither of the two classes is read as the code class too — the class names the
 * manifest may use are the two of them, and anything else is a typo that must not
 * make the run disappear.
 */
export function readTestClass(raw: unknown): TestClass {
  return str(raw).trim().toLowerCase() === "deployment_test" ? "deployment_test" : "unit_test"
}

/**
 * Discover all project manifests inside a workspace.
 * Precedence:
 * 1. Central Reqcoon registry: `<workspaceRoot>/.reqcoon/projects/*.json`
 *    (optionally ordered by `<workspaceRoot>/.reqcoon/workspace.json` `workspace.projects`).
 * 2. Fallback scan for standalone `alignment.json` files up to depth 4.
 *
 * A workspace that still carries a TOML manifest without its JSON is refused: the file
 * that is there is not the manifest the tool reads, and the way out is the migration.
 */
export function discoverWorkspaceManifests(workspaceRoot: string): string[] {
  const root = resolve(workspaceRoot)

  const reqcoonProjectsDir = join(root, PROJECTS_FOLDER)
  if (existsSync(reqcoonProjectsDir)) {
    const legacy = legacyConfigsWithoutJson(reqcoonProjectsDir)
    if (legacy.length > 0) throw legacyConfigRefusal(legacy[0]!)

    const allManifests = readdirSync(reqcoonProjectsDir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => join(reqcoonProjectsDir, f))
    const workspaceConfig = readWorkspaceConfig(root)
    const ws = (workspaceConfig?.workspace ?? {}) as Record<string, unknown>
    const order = strArr(ws.projects)
    if (order.length > 0) {
      const ordered: string[] = []
      const seen = new Set<string>()
      for (const id of order) {
        const candidate = join(reqcoonProjectsDir, id.endsWith(".json") ? id : `${id}.json`)
        if (existsSync(candidate) && !seen.has(candidate)) {
          ordered.push(candidate)
          seen.add(candidate)
        }
      }
      for (const f of allManifests) {
        if (!seen.has(f)) ordered.push(f)
      }
      if (ordered.length > 0) return ordered
    }
    if (allManifests.length > 0) return allManifests
  }

  const found = findStandaloneManifests(root, STANDALONE_MANIFEST_NAME)
  const legacyStandalone = findStandaloneManifests(root, LEGACY_STANDALONE_MANIFEST_NAME)
  for (const legacyPath of legacyStandalone) {
    if (!existsSync(jsonPathOf(legacyPath))) throw legacyConfigRefusal(legacyPath)
  }
  return found
}
