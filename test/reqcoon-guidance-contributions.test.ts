import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { rizzplayPath, writeStoredRizzplay, type Rizzplay } from "@cmoniq/cmoniq-rizzler"
import {
  buildChainPropagationInstruction,
  canonicalFileKey,
  chainStateFilePath,
  createReqcoonSessionTool,
  evaluateRequirementIdentification,
  indexWorkspaceSystems,
  isRequirementLookupEnabled,
  loadBundledReqcoonContributionRefs,
  readRequirementOntologyConcepts,
  renderRequirementIdentification,
  type ChainReport,
  type ContractRequirementContext,
  type RequirementOpeningSnapshot,
} from "../src/index.js"

/**
 * Reqcoon-owned requirement-identification and chain-propagation contribution tests
 * (`t-ab0e6d`: `SRQ-REQ-081`, `SRQ-REQ-092`, `SRQ-RIZ-009`, `SRQ-RIZ-075`, `SRQ-RIZ-040`, `SRQ-RIZ-086`).
 */

const THIS_DIR = dirname(fileURLToPath(import.meta.url))
const REQCOON_ROOT = resolve(THIS_DIR, "../..")
const BUNDLED_RIZZDECK = resolve(REQCOON_ROOT, "rizzdeck")
const BUNDLED_RIZZPLAY = resolve(REQCOON_ROOT, "rizzplay/reqcoon.json")
const SIBLING_RIZZSTRUCTIONS = resolve(REQCOON_ROOT, "../rizzstructions/dist/src/index.js")

const LANDING_CONCEPT = {
  id: "landing",
  label: "Branch landing",
  definition: "Integration of committed work from a worktree into its base branch.",
  srqs: [],
}

const PR_READY_CONCEPT = {
  id: "pr-ready",
  label: "PR-ready branch",
  definition: "A branch carrying tested commits ready to land on the base branch.",
  avoid: ["review-ready branch"],
  srqs: [],
}

function writeOntology(dir: string, concepts: readonly unknown[]): void {
  mkdirSync(join(dir, ".reqcoon"), { recursive: true })
  writeFileSync(
    join(dir, ".reqcoon", "ontology.json"),
    JSON.stringify({ version: 1, concepts, dependsOn: [] }, null, 2),
    "utf8",
  )
}

function readingSnapshot(
  context?: ContractRequirementContext,
  claimedTask?: { readonly id: string; readonly project?: string },
  overrides?: Partial<RequirementOpeningSnapshot> & { readonly searched?: boolean; readonly registered?: boolean },
): RequirementOpeningSnapshot {
  return {
    phase: overrides?.phase ?? "reading",
    isChatOnly: overrides?.isChatOnly ?? false,
    requirements: {
      registered: overrides?.registered ?? true,
      searched: overrides?.searched ?? false,
      projects: ["rizzstructions", "rattorney"],
      ...(claimedTask ? { claimedTask } : {}),
      ...(context ? { context } : {}),
    },
  }
}

function writeToolsRegistry(
  dir: string,
  tools: Record<string, unknown>,
): NodeJS.ProcessEnv {
  const cfgDir = join(dir, "xdg-config")
  const stateDir = join(dir, "xdg-state")
  mkdirSync(cfgDir, { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  const registryPath = join(cfgDir, "cmoniq-tools.json")
  writeFileSync(registryPath, JSON.stringify({ version: 1, tools }, null, 2), "utf8")
  return {
    ...process.env,
    HOME: dir,
    XDG_CONFIG_HOME: cfgDir,
    XDG_STATE_HOME: stateDir,
    CMONIQ_TOOLS_FILE: registryPath,
  }
}

test("t-ab0e6d Check 1: lookup and stale citation policy respects absent/disabled/enabled Reqcoon and Rattorney toggles (WF-REQ-06)", () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-lookup-toggles-"))
  try {
    writeOntology(dir, [LANDING_CONCEPT, PR_READY_CONCEPT])
    const claimedSnap = readingSnapshot(undefined, { id: "task:t-1", project: "rizzstructions" })

    // 1. Reqcoon absent from cmoniq-tools.json -> silent.
    const envAbsent = writeToolsRegistry(dir, {
      rattorney: { package: "@cmoniq/cmoniq-rattorney", enabled: true },
    })
    assert.equal(isRequirementLookupEnabled(envAbsent), false)
    assert.equal(evaluateRequirementIdentification({ snapshot: claimedSnap, workspaceRoot: dir, env: envAbsent }), undefined)

    // 2. Reqcoon registered but disabled -> silent.
    const envDisabled = writeToolsRegistry(dir, {
      rattorney: { package: "@cmoniq/cmoniq-rattorney", enabled: true },
      reqcoon: { package: "@cmoniq/cmoniq-reqcoon", enabled: false },
    })
    assert.equal(isRequirementLookupEnabled(envDisabled), false)
    assert.equal(evaluateRequirementIdentification({ snapshot: claimedSnap, workspaceRoot: dir, env: envDisabled }), undefined)

    // 3. Reqcoon enabled, Rattorney features.requests = false -> silent.
    const ratReqOff = join(dir, "rat-req-off.json")
    writeFileSync(ratReqOff, JSON.stringify({ features: { requests: false } }), "utf8")
    const envReqOff = writeToolsRegistry(dir, {
      rattorney: { package: "@cmoniq/cmoniq-rattorney", enabled: true, configFiles: [ratReqOff] },
      reqcoon: { package: "@cmoniq/cmoniq-reqcoon", enabled: true },
    })
    assert.equal(isRequirementLookupEnabled(envReqOff), false)

    // 4. Reqcoon enabled, Rattorney features.reqcoonLookup = false -> silent.
    const ratLookupOff = join(dir, "rat-lookup-off.json")
    writeFileSync(ratLookupOff, JSON.stringify({ features: { reqcoonLookup: false } }), "utf8")
    const envLookupOff = writeToolsRegistry(dir, {
      rattorney: { package: "@cmoniq/cmoniq-rattorney", enabled: true, configFiles: [ratLookupOff] },
      reqcoon: { package: "@cmoniq/cmoniq-reqcoon", enabled: true },
    })
    assert.equal(isRequirementLookupEnabled(envLookupOff), false)

    // 5. Reqcoon enabled, Rattorney broken config -> fails open (active!).
    const ratBroken = join(dir, "rat-broken.json")
    writeFileSync(ratBroken, "{ not valid json", "utf8")
    const envBroken = writeToolsRegistry(dir, {
      rattorney: { package: "@cmoniq/cmoniq-rattorney", enabled: true, configFiles: [ratBroken] },
      reqcoon: { package: "@cmoniq/cmoniq-reqcoon", enabled: true },
    })
    assert.equal(isRequirementLookupEnabled(envBroken), true)
    const active = evaluateRequirementIdentification({ snapshot: claimedSnap, workspaceRoot: dir, env: envBroken })
    assert.ok(active)
    assert.match(active.text, /reqcoon search --project rizzstructions/)
    assert.doesNotMatch(active.text, /rattorney/, "scoped to claimed task project only")

    // 6. Previously searched in this turn -> advises naming only governing hits.
    const searched = evaluateRequirementIdentification({
      snapshot: readingSnapshot(undefined, { id: "task:t-1", project: "rizzstructions" }, { searched: true }),
      workspaceRoot: dir,
      env: envBroken,
    })
    assert.ok(searched)
    assert.match(searched.text, /lookup already ran in this turn/i)

    // 7. Untasked turn stays silent; chat-only stays silent; non-reading phase stays silent.
    assert.equal(evaluateRequirementIdentification({ snapshot: readingSnapshot(), workspaceRoot: dir, env: envBroken }), undefined)
    assert.equal(
      evaluateRequirementIdentification({
        snapshot: readingSnapshot(undefined, { id: "task:t-1", project: "rizzstructions" }, { isChatOnly: true }),
        workspaceRoot: dir,
        env: envBroken,
      }),
      undefined,
    )
    assert.equal(
      evaluateRequirementIdentification({
        snapshot: readingSnapshot(undefined, { id: "task:t-1", project: "rizzstructions" }, { phase: "working" }),
        workspaceRoot: dir,
        env: envBroken,
      }),
      undefined,
    )

    // 8. Previously matched requirement citations (fresh context) -> replaces search with governing IDs + ontology avoid words.
    const fresh = evaluateRequirementIdentification({
      snapshot: readingSnapshot({
        governing: [
          { id: "SRQ-RIZ-075", textHash: "1d30402ce653787a" },
          { id: "SRQ-REQ-081", textHash: "deac7e8d8a4f3e35" },
        ],
        concepts: ["landing", "pr-ready", "missing-concept"],
        fresh: true,
        changed: [],
        source: "task",
      }),
      workspaceRoot: dir,
      env: envBroken,
    })
    assert.ok(fresh)
    assert.match(fresh.text, /SRQ-RIZ-075, SRQ-REQ-081/)
    assert.match(fresh.text, /Branch landing/)
    assert.match(fresh.text, /Words to avoid: "review-ready branch"/)
    assert.doesNotMatch(fresh.text, /missing-concept/)
    assert.doesNotMatch(fresh.text, /reqcoon search/)

    // 9. Stale previously matched citations -> names changed IDs with reqcoon show.
    const stale = evaluateRequirementIdentification({
      snapshot: readingSnapshot({
        governing: [
          { id: "SRQ-RIZ-075", textHash: "oldhash" },
          { id: "SRQ-REQ-081", textHash: "deac7e8d8a4f3e35" },
        ],
        concepts: ["landing"],
        fresh: false,
        changed: ["SRQ-RIZ-075"],
        source: "task",
      }),
      workspaceRoot: dir,
      env: envBroken,
    })
    assert.ok(stale)
    assert.match(stale.text, /not fresh.*SRQ-RIZ-075/)
    assert.match(stale.text, /reqcoon show <ID> --chain --tests/)
    assert.doesNotMatch(stale.text, /Branch landing/)

    // 10. Broken ontology file fails open (governing IDs still rendered).
    writeFileSync(join(dir, ".reqcoon", "ontology.json"), "{ broken", "utf8")
    assert.deepEqual(readRequirementOntologyConcepts(dir), [])
    const brokenOnt = renderRequirementIdentification(
      readingSnapshot({ governing: [{ id: "SRQ-RIZ-075" }], concepts: ["landing"], fresh: true, changed: [], source: "task" }),
      readRequirementOntologyConcepts(dir),
    )
    assert.match(brokenOnt ?? "", /SRQ-RIZ-075/)
    assert.doesNotMatch(brokenOnt ?? "", /Branch landing/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("t-ab0e6d Check 2: chain-propagation preserves source selection, evidence silence, internal vs external orphans, and broken-report fail-open", () => {
  const report: ChainReport = {
    workspaceRoot: "/repo",
    systems: [
      {
        id: "alpha",
        name: "alpha",
        mode: "internal",
        rootDir: "/repo/alpha",
        manifestPath: "/repo/.reqcoon/projects/alpha.json",
        prqs: [
          {
            id: "PRQ-ALP-001",
            title: "Alpha outcome",
            file: ".specify/intent/PRQ-ALP-001.md",
            directUcs: [{ id: "UC-ALP-001", title: "Alpha flow", file: ".specify/use-cases/UC-ALP-001.md", prqs: ["PRQ-ALP-001"] }],
          },
        ],
        srqs: [
          {
            id: "SRQ-ALP-001",
            requirement: "Keep alpha aligned.",
            alignmentState: "aligned",
            serves: ["UC-ALP-001"],
            file: ".specify/system-requirements/alpha.md",
            impl: [{ path: "src/core.ts", exists: true }],
            tests: [{ path: "test/core.test.ts", exists: true }],
            docs: [{ path: "docs/core.md", exists: true }],
          },
        ],
        reverseImpl: [
          { path: "src/core.ts", exists: true, srqs: ["SRQ-ALP-001"], orphan: false },
          { path: "src/unclaimed.ts", exists: true, srqs: [], orphan: true },
        ],
      },
      {
        id: "ext",
        name: "ext",
        mode: "external",
        rootDir: "/repo/ext",
        manifestPath: "/repo/.reqcoon/projects/ext.json",
        srqs: [{ id: "SRQ-EXT-001", impl: [{ path: "src/lib.ts", exists: true }] }],
        reverseImpl: [{ path: "src/unlinked-ext.ts", exists: true, srqs: [], orphan: true }],
      },
    ],
  }

  // Implementation edit surfaces chain + tests + docs.
  const implEdit = buildChainPropagationInstruction("src/core.ts", report, { mode: "edit" })
  assert.ok(implEdit)
  assert.match(implEdit.text, /SRQ-ALP-001/)
  assert.match(implEdit.text, /PRQ-ALP-001 → UC-ALP-001 → SRQ-ALP-001/)
  assert.match(implEdit.text, /test\/core\.test\.ts/)
  assert.match(implEdit.text, /docs\/core\.md/)

  // Requirement document and ancestor UC edits also carry the requirement.
  assert.ok(buildChainPropagationInstruction(".specify/system-requirements/alpha.md", report, { mode: "edit" }))
  assert.ok(buildChainPropagationInstruction(".specify/use-cases/UC-ALP-001.md", report, { mode: "edit" }))

  // Test-only and doc-only evidence stay silent on read and edit.
  assert.equal(buildChainPropagationInstruction("test/core.test.ts", report, { mode: "edit" }), undefined)
  assert.equal(buildChainPropagationInstruction("test/core.test.ts", report, { mode: "read" }), undefined)
  assert.equal(buildChainPropagationInstruction("docs/core.md", report, { mode: "edit" }), undefined)
  assert.equal(buildChainPropagationInstruction("docs/core.md", report, { mode: "read" }), undefined)

  // Unclaimed internal file warns on edit, stays silent on read.
  const orphanEdit = buildChainPropagationInstruction("src/unclaimed.ts", report, { mode: "edit" })
  assert.ok(orphanEdit)
  assert.match(orphanEdit.text, /orphan file in the internal project alpha/)
  assert.match(orphanEdit.text, /\.reqcoon\/projects\/alpha\.json/)
  assert.equal(buildChainPropagationInstruction("src/unclaimed.ts", report, { mode: "read" }), undefined)

  // External project unlinked file and unrelated outside paths stay silent.
  assert.equal(buildChainPropagationInstruction("/repo/ext/src/unlinked-ext.ts", report, { mode: "edit" }), undefined)
  assert.equal(buildChainPropagationInstruction("/somewhere/unrelated/file.ts", report, { mode: "edit" }), undefined)

  // Broken report JSON fails open to undefined.
  assert.equal(buildChainPropagationInstruction("src/core.ts", "{ broken json", { mode: "edit" }), undefined)
})

test("t-7074ed: chain-propagation suppresses enclosing-project unlinked warnings for nested registered projects while preserving direct enclosing warnings", () => {
  const report: ChainReport = {
    workspaceRoot: "/repo",
    systems: [
      {
        id: "monorepo",
        name: "monorepo",
        mode: "internal",
        rootDir: "/repo",
        manifestPath: "/repo/.reqcoon/projects/monorepo.json",
        srqs: [
          {
            id: "SRQ-MNR-010",
            requirement: "Workspace hooks guard commits.",
            alignmentState: "aligned",
            impl: [
              { path: "configs/git/hooks/pre-commit.sh", exists: true },
              { path: "packages/nested-cli/src/land.ts", exists: true },
            ],
          },
        ],
      },
      {
        id: "nested-app",
        name: "nested-app",
        mode: "internal",
        rootDir: "/repo/packages/nested-app",
        manifestPath: "/repo/.reqcoon/projects/nested-app.json",
        srqs: [
          {
            id: "SRQ-APP-008",
            requirement: "App UI renders skills view.",
            alignmentState: "aligned",
            impl: [
              { path: "src/ui/page.ts", exists: true },
              { path: "src/ui/skills-view.ts", exists: true },
            ],
          },
        ],
        reverseImpl: [
          { path: "src/ui/page.ts", exists: true, srqs: ["SRQ-APP-008"], orphan: false },
          { path: "src/ui/skills-view.ts", exists: true, srqs: ["SRQ-APP-008"], orphan: false },
        ],
      },
      {
        id: "nested-cli",
        name: "nested-cli",
        mode: "internal",
        rootDir: "/repo/packages/nested-cli",
        manifestPath: "/repo/.reqcoon/projects/nested-cli.json",
        srqs: [
          {
            id: "SRQ-CLI-001",
            requirement: "Land branch safely.",
            alignmentState: "aligned",
            impl: [{ path: "src/land.ts", exists: true }],
          },
        ],
      },
      {
        id: "ext-pkg",
        name: "ext-pkg",
        mode: "external",
        rootDir: "/repo/packages/ext-pkg",
        manifestPath: "/repo/.reqcoon/projects/ext-pkg.json",
        srqs: [{ id: "SRQ-EXT-001", impl: [{ path: "src/entry.ts", exists: true }] }],
      },
    ],
  }

  // 1. Linked file inside nested registered project: surfaces nested chain, zero enclosing orphans.
  for (const touched of [
    "packages/nested-app/src/ui/page.ts",
    "/repo/packages/nested-app/src/ui/page.ts",
  ]) {
    const inst = buildChainPropagationInstruction(touched, report, { mode: "edit" })
    assert.ok(inst, `expected chain instruction for ${touched}`)
    assert.deepEqual(
      inst.links.map((l) => l.srq.id),
      ["SRQ-APP-008"],
    )
    assert.deepEqual(inst.orphans, [], `expected zero unlinked-file warnings for ${touched}`)
    assert.doesNotMatch(inst.text, /monorepo/)
  }

  // 2. Unlinked file inside nested internal project: warns ONLY for nested project, never enclosing.
  const nestedUnlinked = buildChainPropagationInstruction(
    "packages/nested-app/src/ui/new-panel.ts",
    report,
    { mode: "edit" },
  )
  assert.ok(nestedUnlinked)
  assert.equal(nestedUnlinked.orphans.length, 1)
  assert.equal(nestedUnlinked.orphans[0]!.system, "nested-app")
  assert.equal(nestedUnlinked.orphans[0]!.path, "src/ui/new-panel.ts")
  assert.equal(nestedUnlinked.orphans[0]!.manifest, ".reqcoon/projects/nested-app.json")
  assert.doesNotMatch(nestedUnlinked.text, /monorepo/)

  // 3. Unlinked file inside nested external project: stays completely silent.
  assert.equal(
    buildChainPropagationInstruction("packages/ext-pkg/src/helper.ts", report, { mode: "edit" }),
    undefined,
  )

  // 4. File explicitly linked by BOTH enclosing and nested project still surfaces both chains.
  const sharedLink = buildChainPropagationInstruction(
    "packages/nested-cli/src/land.ts",
    report,
    { mode: "edit" },
  )
  assert.ok(sharedLink)
  assert.deepEqual(
    sharedLink.links.map((l) => l.srq.id),
    ["SRQ-MNR-010", "SRQ-CLI-001"],
  )
  assert.deepEqual(sharedLink.orphans, [])

  // 5. Genuinely unlinked file owned directly by enclosing project still emits unlinked-file warning.
  for (const touched of [
    "configs/git/hooks/new-hook.sh",
    "/repo/configs/git/hooks/new-hook.sh",
  ]) {
    const enclosingUnlinked = buildChainPropagationInstruction(touched, report, { mode: "edit" })
    assert.ok(enclosingUnlinked, `expected enclosing unlinked warning for ${touched}`)
    assert.equal(enclosingUnlinked.orphans.length, 1)
    assert.equal(enclosingUnlinked.orphans[0]!.system, "monorepo")
    assert.equal(enclosingUnlinked.orphans[0]!.path, "configs/git/hooks/new-hook.sh")
    assert.equal(enclosingUnlinked.orphans[0]!.manifest, ".reqcoon/projects/monorepo.json")
  }

  // 6. Canonical file keys pick the most specific nested project for both absolute and relative paths.
  const indexes = indexWorkspaceSystems(report.systems)
  assert.equal(
    canonicalFileKey("/repo/packages/nested-app/src/ui/page.ts", indexes, "/repo"),
    "nested-app|src/ui/page.ts",
  )
  assert.equal(
    canonicalFileKey("packages/nested-app/src/ui/page.ts", indexes, "/repo"),
    "nested-app|src/ui/page.ts",
  )
  assert.equal(
    canonicalFileKey("/repo/configs/git/hooks/new-hook.sh", indexes, "/repo"),
    "monorepo|configs/git/hooks/new-hook.sh",
  )
})

test(
  "t-ab0e6d Check 1-3 E2E: live rizzstructions service delivers Reqcoon contributions across observe-only deferral, workspace refresh, restart, session deletion, and adherence",
  { skip: !existsSync(SIBLING_RIZZSTRUCTIONS) ? "built sibling rizzstructions missing" : false },
  async () => {
    const rizz = (await import(pathToFileURL(SIBLING_RIZZSTRUCTIONS).href)) as {
      startRizzstructionsService: (opts: Record<string, unknown>) => Promise<{
        url: string
        close(): Promise<void>
      }>
      evaluateAdherence: (opts: Record<string, unknown>) => Promise<{
        rizzes: readonly {
          readonly id: string
          readonly source: string
          readonly measurable: boolean
          readonly deliveries: number
          readonly followed: number
          readonly notFollowed: number
        }[]
      }>
    }

    const dir = mkdtempSync(join(tmpdir(), "reqcoon-live-contrib-"))
    const wsRoot = join(dir, "workspace")
    const configDir = join(dir, "playbook")
    const stateDir = join(dir, "rizz-state")
    const historyDir = join(dir, "history")
    const chainStateDir = join(dir, "chain-state")
    mkdirSync(join(wsRoot, ".reqcoon", "projects"), { recursive: true })
    mkdirSync(join(wsRoot, ".specify", "system-requirements"), { recursive: true })
    mkdirSync(join(wsRoot, "src"), { recursive: true })
    mkdirSync(join(wsRoot, "test"), { recursive: true })
    mkdirSync(configDir, { recursive: true })
    mkdirSync(stateDir, { recursive: true })
    mkdirSync(historyDir, { recursive: true })

    writeFileSync(join(wsRoot, "src", "core.ts"), "export const core = 1\n", "utf8")
    writeFileSync(join(wsRoot, "src", "extra.ts"), "export const extra = 1\n", "utf8")
    writeFileSync(join(wsRoot, "test", "core.test.ts"), "// test\n", "utf8")
    writeFileSync(
      join(wsRoot, ".specify", "system-requirements", "demo.md"),
      "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DMO-001 | Core requirement. | Test | UC-DMO-001 | implemented |\n| SRQ-DMO-002 | Extra requirement. | Test | UC-DMO-001 | implemented |\n",
      "utf8",
    )
    const manifestPath = join(wsRoot, ".reqcoon", "projects", "demo.json")
    writeFileSync(
      manifestPath,
      JSON.stringify({
        system: { id: "demo", name: "demo", prefix: "DMO", mode: "internal", root: "../.." },
        coverage: { tracked_impl: ["src"] },
        links: [{ srq: "SRQ-DMO-001", impl: ["src/core.ts"], tests: ["test/core.test.ts"] }],
      }),
      "utf8",
    )
    writeOntology(wsRoot, [LANDING_CONCEPT, PR_READY_CONCEPT])
    writeFileSync(join(configDir, "targets.json"), JSON.stringify({ general: { reminders: [] }, targets: {} }), "utf8")

    const bundledPlay = JSON.parse(readFileSync(BUNDLED_RIZZPLAY, "utf8")) as Rizzplay
    const env = writeToolsRegistry(dir, {})
    const svcEnv = {
      ...env,
      RIZZSTRUCTIONS_CONFIG_DIR: configDir,
      RIZZSTRUCTIONS_STATE_DIR: stateDir,
    }
    const storedPlayPath = rizzplayPath(svcEnv, "reqcoon", "any")
    writeStoredRizzplay(storedPlayPath, {
      tool: "reqcoon",
      surface: "any",
      inputHash: bundledPlay.inputHash,
      compiledAt: new Date().toISOString(),
      rizzplay: bundledPlay,
    })
    writeFileSync(
      env.CMONIQ_TOOLS_FILE!,
      JSON.stringify({
        version: 1,
        tools: {
          rattorney: { package: "@cmoniq/cmoniq-rattorney", enabled: true },
          reqcoon: {
            package: "@cmoniq/cmoniq-reqcoon",
            enabled: true,
            governedBy: "rizzstructions",
            rizzdeck: BUNDLED_RIZZDECK,
            rizzplays: [storedPlayPath],
          },
        },
      }),
      "utf8",
    )

    const service = await rizz.startRizzstructionsService({
      configDir,
      historyDir,
      port: 0,
      announce: false,
      env: svcEnv,
    })

    try {
      const refs = loadBundledReqcoonContributionRefs(BUNDLED_RIZZPLAY)
      assert.ok(refs.requirementIdentification)
      assert.ok(refs.chainPropagation)

      const tool = createReqcoonSessionTool({
        env: svcEnv,
        workspaceRoot: wsRoot,
        stateDir: chainStateDir,
        serviceUrl: service.url,
        contentRefs: refs,
      })

      const postContract = async (session: string, value: RequirementOpeningSnapshot) => {
        const res = await fetch(`${service.url}/state`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ program: "antigravity", session, namespace: "contract", value }),
        })
        assert.equal(res.status, 200)
      }

      const askEvent = async (
        session: string,
        moments: string[],
        eventId: string,
        overrides: Record<string, unknown>,
        observeOnly = false,
      ) => {
        const res = await fetch(`${service.url}/event`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            program: "antigravity",
            session,
            moments,
            commitMode: "handoff",
            eventId,
            eventKind: moments[0] === "prompt" ? "prompt" : "tool.after",
            observeOnly,
            overrides,
          }),
        })
        assert.equal(res.status, 200)
        return (await res.json()) as {
          deliveries: readonly { id: string; text: string }[]
          handoff?: { awaitsConfirmation: boolean; epoch: number; sayText?: string }
        }
      }

      const confirm = async (
        session: string,
        eventId: string,
        answer: { handoff?: { awaitsConfirmation: boolean; epoch: number; sayText?: string } },
        sayStatus: "emitted" | "failed" = "emitted",
      ) => {
        if (!answer.handoff?.awaitsConfirmation) return
        const res = await fetch(`${service.url}/handoff`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            program: "antigravity",
            session,
            eventId,
            epoch: answer.handoff.epoch,
            ...(answer.handoff.sayText ? { sayStatus, sayBoundary: "stdout-write" } : {}),
          }),
        })
        assert.equal(res.status, 200)
      }

      const sessionId = "ses-reqcoon-e2e"

      // 1. Fresh requirement context on prompt -> emits requirement-identification with ontology avoid word!
      await postContract(
        sessionId,
        readingSnapshot({
          governing: [{ id: "SRQ-DMO-001", textHash: "abc" }],
          concepts: ["pr-ready"],
          fresh: true,
          changed: [],
          source: "task",
        }),
      )
      await tool.handle({
        kind: "prompt",
        ide: "antigravity",
        sessionId,
        prompt: "Implement core.",
        cwd: wsRoot,
        origin: "user",
        marks: [],
        ideDetails: {},
        sources: {},
      })
      const p1 = await askEvent(sessionId, ["prompt"], "ev-p1", { prompt: "Implement core." })
      const reqDel = p1.deliveries.find((d) => d.id === "requirement-identification")
      assert.ok(reqDel, "expected requirement-identification delivery via reqcoon contribution")
      assert.match(reqDel.text, /SRQ-DMO-001/)
      assert.match(reqDel.text, /review-ready branch/)
      await confirm(sessionId, "ev-p1", p1, "emitted")

      // 2. Observe-only tool.after edit of src/core.ts -> deferred, NOT lost; flushed on next prompt!
      await tool.handle({
        kind: "tool.after",
        ide: "antigravity",
        sessionId,
        tool: "edit_file",
        input: { filePath: join(wsRoot, "src", "core.ts") },
        result: "ok",
        cwd: wsRoot,
      })
      const obsEdit = await askEvent(
        sessionId,
        ["post-tool"],
        "ev-t1",
        { tool: "edit_file", path: join(wsRoot, "src", "core.ts") },
        true,
      )
      assert.equal(obsEdit.deliveries.length, 0, "observe-only tool.after must not emit")

      // Move contract phase past reading so requirement-identification withdraws while chain flushes.
      await postContract(sessionId, readingSnapshot(undefined, undefined, { phase: "working" }))
      await tool.handle({
        kind: "prompt",
        ide: "antigravity",
        sessionId,
        prompt: "Continue.",
        cwd: wsRoot,
        origin: "user",
        marks: [],
        ideDetails: {},
        sources: {},
      })
      const p2 = await askEvent(sessionId, ["prompt"], "ev-p2", { prompt: "Continue." })
      const chDel = p2.deliveries.find((d) => d.id === "chain-propagation-instruction")
      assert.ok(chDel, "deferred chain-propagation must flush on next speakable prompt")
      assert.match(chDel.text, /SRQ-DMO-001/)
      assert.equal(p2.deliveries.some((d) => d.id === "requirement-identification"), false)
      await confirm(sessionId, "ev-p2", p2, "emitted")

      // 3. Re-reading src/core.ts via a restarted tool instance stays silent (persisted stateDir!).
      const restartedTool = createReqcoonSessionTool({
        env: svcEnv,
        workspaceRoot: wsRoot,
        stateDir: chainStateDir,
        serviceUrl: service.url,
        contentRefs: refs,
      })
      await restartedTool.handle({
        kind: "tool.after",
        ide: "antigravity",
        sessionId,
        tool: "read_file",
        input: { path: "src/core.ts" },
        result: "ok",
        cwd: wsRoot,
      })
      const p3 = await askEvent(sessionId, ["post-tool"], "ev-t2", { tool: "read_file", path: "src/core.ts" })
      assert.equal(
        p3.deliveries.some((d) => d.id === "chain-propagation-instruction"),
        false,
        "already-surfaced src/core.ts must remain suppressed across restart and different path spelling",
      )

      // 4. Refresh workspace manifest on disk to link src/extra.ts -> SRQ-DMO-002; tool reloads and surfaces it!
      writeFileSync(
        manifestPath,
        JSON.stringify({
          system: { id: "demo", name: "demo", prefix: "DMO", mode: "internal", root: "../.." },
          coverage: { tracked_impl: ["src"] },
          links: [
            { srq: "SRQ-DMO-001", impl: ["src/core.ts"], tests: ["test/core.test.ts"] },
            { srq: "SRQ-DMO-002", impl: ["src/extra.ts"] },
          ],
        }),
        "utf8",
      )
      const future = new Date(Date.now() + 2000)
      utimesSync(manifestPath, future, future)

      await restartedTool.handle({
        kind: "tool.after",
        ide: "antigravity",
        sessionId,
        tool: "edit_file",
        input: { filePath: join(wsRoot, "src", "extra.ts") },
        result: "ok",
        cwd: wsRoot,
      })
      const p4 = await askEvent(sessionId, ["post-tool"], "ev-t3", { tool: "edit_file", path: join(wsRoot, "src", "extra.ts") })
      const refreshedDel = p4.deliveries.find((d) => d.id === "chain-propagation-instruction")
      assert.ok(refreshedDel, "refreshed workspace manifest must surface newly linked SRQ-DMO-002")
      assert.match(refreshedDel.text, /SRQ-DMO-002/)
      await confirm(sessionId, "ev-t3", p4, "emitted")

      // 5. Turn-only session.end keeps persisted state; real session.end removes it.
      const stateFile = chainStateFilePath("antigravity", sessionId, { stateDir: chainStateDir })
      assert.equal(existsSync(stateFile), true)
      await restartedTool.handle({ kind: "session.end", ide: "antigravity", sessionId, reason: "turn-complete" })
      assert.equal(existsSync(stateFile), true)
      await restartedTool.handle({ kind: "session.end", ide: "antigravity", sessionId, reason: "closed" })
      assert.equal(existsSync(stateFile), false)

      // 6. Adherence measures both historical wireId and new canonical deliveries via reqcoon's compiled rizzplay.
      const adherence = await rizz.evaluateAdherence({ historyDir, configDir, env: svcEnv })
      const reqIdRow = adherence.rizzes.find((r) => r.id === "requirement-identification")
      assert.ok(reqIdRow, "requirement-identification must remain present in adherence report")
      assert.equal(reqIdRow.source, "rizzplay")
      assert.equal(reqIdRow.measurable, true)
      assert.equal(reqIdRow.deliveries, 1)
    } finally {
      await service.close()
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
