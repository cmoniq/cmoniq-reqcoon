import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import vm from "node:vm"
import type { ConnectionData } from "@cmoniq/cmoniq-config"
import type { MapOverlay } from "@cmoniq/cmoniq-map"
import {
  buildSystemVersionSnapshot,
  evaluateSystem,
  evaluateWorkspace,
  loadSystemManifest,
} from "../src/index.js"
import { SCRIPT_OVERVIEW } from "../src/ui/page/script/overview.js"
import { writeConfig } from "./write-config.js"

/**
 * TST-REQ-007 & TST-REQ-096:
 * - Project reports include map connections and map libraries with machine-local `place`
 *   (including uninstalled tools), alongside manifest-only dependencies.
 * - Stored system versions (`buildSystemVersionSnapshot`) never carry `place`.
 * - `kind: "mapped"` manifest entries are confirmed against connections, libraries, and Pro-package
 *   aliases; unconfirmed entries report `not-checkable` while extension is not `loaded` and
 *   `cmoniq-map` lacks the project or target, and emit a project finding otherwise.
 */

function makeConnectionData(options: {
  readonly installedTools?: readonly string[]
  readonly extensionState?: "loaded" | "absent" | "invalid"
  readonly extensionReason?: "read_error" | "invalid_json" | "invalid_shape"
  readonly extensionMap?: MapOverlay | null
  readonly env?: Readonly<Record<string, string | undefined>>
}): ConnectionData {
  const state = options.extensionState ?? (options.extensionMap ? "loaded" : "absent")
  return {
    installedTools: options.installedTools ?? ["reqcoon", "rattorney", "taskybara", "tracehound", "quotapus"],
    machineAddresses: ["127.0.0.1", "::1"],
    env: options.env ?? {},
    extension:
      state === "loaded"
        ? { state: "loaded", map: (options.extensionMap ?? {}) as unknown as Readonly<Record<string, unknown>> }
        : state === "invalid"
          ? { state: "invalid", map: null, reason: options.extensionReason ?? "invalid_json" }
          : { state: "absent", map: null },
    readFile: () => ({ state: "missing" }),
  }
}

function createProjectFixture(options: {
  readonly id: string
  readonly prefix: string
  readonly srqId: string
  readonly dependencies: readonly Record<string, unknown>[]
}): { readonly dir: string; readonly manifestPath: string; readonly cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), `reqcoon-map-${options.id}-`))
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/main.ts"), "export const ok = true\n")
  writeFileSync(join(dir, ".specify/intent.md"), `# PRQ-${options.prefix}-001 — Intent\n`)
  writeFileSync(
    join(dir, `.specify/use-cases/UC-${options.prefix}-001.md`),
    `# UC-${options.prefix}-001 — Use case\n**Required by:** [PRQ-${options.prefix}-001](../intent.md)\n`,
  )
  writeFileSync(
    join(dir, ".specify/system-requirements/core.md"),
    `| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| ${options.srqId} | Works. | Test — pending | UC-${options.prefix}-001 | verified |\n`,
  )
  const manifestPath = join(dir, "alignment.json")
  writeConfig(manifestPath, {
    system: {
      id: options.id,
      name: options.id,
      prefix: options.prefix,
      tracked_impl: ["src"],
    },
    links: [{ srq: options.srqId, impl: ["src/main.ts"] }],
    dependencies: options.dependencies,
  })
  return {
    dir,
    manifestPath,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}

test("TST-REQ-007: shows map connections and libraries with place (including uninstalled tools) alongside manifest-only deps (WF-REQ-08)", () => {
  const fx = createProjectFixture({
    id: "taskybara",
    prefix: "TKB",
    srqId: "SRQ-TKB-001",
    dependencies: [
      { target: "rattorney", kind: "mapped", srq: "SRQ-TKB-001" },
      { target: "demo-workspace", kind: "hosted-on", note: "lives in 08_devOps_projects/taskybara" },
    ],
  })
  try {
    // Only taskybara and rattorney are installed; quotapus, reqoncile, wotter are NOT installed.
    const data = makeConnectionData({
      installedTools: ["taskybara", "rattorney"],
      extensionState: "absent",
    })
    const manifest = loadSystemManifest(fx.manifestPath)
    const report = evaluateSystem(manifest, undefined, undefined, undefined, { connectionData: data })

    assert.ok(report.mapConnections)
    assert.equal(report.mapConnections.extensionState, "absent")
    assert.equal(report.mapConnections.notCheckable.length, 0)
    assert.equal(
      report.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency").length,
      0,
    )

    // Outgoing connection to installed rattorney is `here` and carries SRQ-TKB-001.
    const toRattorney = report.mapConnections.connections.find(
      (c) => c.from === "taskybara" && c.to === "rattorney" && c.type === "cli",
    )
    assert.ok(toRattorney)
    assert.equal(toRattorney.place, "here")
    assert.deepEqual(toRattorney.srqs, ["SRQ-TKB-001"])

    // Outgoing connection to uninstalled quotapus is still shown with place `not-installed`.
    const toQuotapus = report.mapConnections.connections.find(
      (c) => c.from === "taskybara" && c.to === "quotapus" && c.type === "cli",
    )
    assert.ok(toQuotapus)
    assert.equal(toQuotapus.place, "not-installed")

    // Shared libraries used by taskybara are shown with their place.
    const loggingLib = report.mapConnections.libraries.find((l) => l.id === "cmon-logging" && l.role === "uses")
    assert.ok(loggingLib)
    assert.equal(loggingLib.place, "here")

    // Manifest-only dependency stays intact.
    assert.ok(report.dependencies.some((d) => d.target === "demo-workspace" && d.kind === "hosted-on"))

    // Workspace report combines map edges (with place) and manifest-only edges.
    const ws = evaluateWorkspace(fx.dir, [fx.manifestPath], undefined, undefined, { connectionData: data })
    assert.ok(ws.edges.some((e) => e.from === "taskybara" && e.to === "rattorney" && e.place === "here" && e.srq === "SRQ-TKB-001"))
    assert.ok(ws.edges.some((e) => e.from === "taskybara" && e.to === "quotapus" && e.place === "not-installed"))
    assert.ok(ws.edges.some((e) => e.from === "taskybara" && e.to === "demo-workspace" && e.kind === "hosted-on"))

    // Overview UI renders map connections with place and excludes `kind: "mapped"` from manifest chips.
    const sandbox: Record<string, unknown> = {
      LIVE: false,
      esc: (v: unknown) => String(v ?? ""),
      systemDisplayName: (s: { name?: string } | string) => (typeof s === "string" ? s : s.name ?? ""),
      contradictsFulfilment: () => [],
      testStatusMeta: () => ({ label: "ok", dot: "aligned" }),
      renderInstructionSetPanel: () => "",
      renderWorkflowsSection: () => "",
      renderReqoncilePanel: () => "",
      renderRattorneyPanel: () => "",
    }
    vm.runInNewContext(`${SCRIPT_OVERVIEW}\nthis.out = renderSystemOverview(sys);`, { ...sandbox, sys: report })
    const html = String(
      vm.runInNewContext(`${SCRIPT_OVERVIEW}\nrenderSystemOverview(sys);`, { ...sandbox, sys: report }),
    )
    assert.match(html, /data-map-connections="true"/)
    assert.match(html, /taskybara → rattorney \(cli\)/)
    assert.match(html, /data-map-place="not-installed"/)
    assert.match(html, /demo-workspace/)
    assert.doesNotMatch(html, /proj-dep-kind">mapped/)
  } finally {
    fx.cleanup()
  }
})

test("TST-REQ-007: leaves `place` out of every stored system version", () => {
  const fx = createProjectFixture({
    id: "taskybara",
    prefix: "TKB",
    srqId: "SRQ-TKB-001",
    dependencies: [{ target: "rattorney", kind: "mapped", srq: "SRQ-TKB-001" }],
  })
  try {
    const git = (args: readonly string[]): void => {
      execFileSync("git", ["-C", fx.dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", ...args], {
        stdio: "ignore",
        env: {
          ...process.env,
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_AUTHOR_NAME: "Test",
          GIT_AUTHOR_EMAIL: "test",
          GIT_COMMITTER_NAME: "Test",
          GIT_COMMITTER_EMAIL: "test",
        },
      })
    }
    git(["init", "-q"])
    git(["add", "."])
    git(["commit", "-q", "-m", "initial"])

    const version = buildSystemVersionSnapshot({
      system: "taskybara",
      repositories: [{ name: "taskybara", path: fx.dir }],
      manifestPath: "alignment.json",
    })
    const serialized = JSON.stringify(version)
    assert.doesNotMatch(serialized, /"place"/)
    assert.doesNotMatch(serialized, /not-installed/)
    assert.doesNotMatch(serialized, /elsewhere/)
  } finally {
    fx.cleanup()
  }
})

test("TST-REQ-096: confirms Pro-package mapped dependencies via free tool in cmoniq-map", () => {
  const fx = createProjectFixture({
    id: "tracehound-pro",
    prefix: "TRP",
    srqId: "SRQ-TRP-003",
    dependencies: [
      { target: "redactor", kind: "mapped", srq: "SRQ-TRP-003" },
      { target: "cmon-logging", kind: "mapped", srq: "SRQ-TRP-008" },
    ],
  })
  try {
    const data = makeConnectionData({ installedTools: ["tracehound"], extensionState: "absent" })
    const manifest = loadSystemManifest(fx.manifestPath)
    const report = evaluateSystem(manifest, undefined, undefined, undefined, { connectionData: data })

    assert.ok(report.mapConnections)
    assert.equal(report.mapConnections.notCheckable.length, 0)
    assert.equal(report.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency").length, 0)
    assert.ok(report.mapConnections.libraries.some((l) => l.id === "redactor" && l.srqs?.includes("SRQ-TRP-003")))
  } finally {
    fx.cleanup()
  }
})

test("TST-REQ-096: reports unconfirmed mapped dependency as not-checkable when extension is absent/invalid and public map lacks project or target", () => {
  const privateProj = createProjectFixture({
    id: "readmeerkat",
    prefix: "RMK",
    srqId: "SRQ-RMK-005",
    dependencies: [
      { target: "rizzler", kind: "mapped", srq: "SRQ-RMK-005" },
      { target: "cmoniq-config", kind: "mapped", srq: "SRQ-RMK-005" },
    ],
  })
  const publicToPrivate = createProjectFixture({
    id: "reqcoon",
    prefix: "REQ",
    srqId: "SRQ-REQ-007",
    dependencies: [{ target: "custom-outbox", kind: "mapped", srq: "SRQ-REQ-007" }],
  })
  try {
    for (const extensionState of ["absent", "invalid"] as const) {
      const data = makeConnectionData({ extensionState, extensionReason: "invalid_json" })

      const r1 = evaluateSystem(loadSystemManifest(privateProj.manifestPath), undefined, undefined, undefined, {
        connectionData: data,
      })
      assert.equal(r1.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency").length, 0)
      assert.equal(r1.mapConnections?.notCheckable.length, 2)
      assert.equal(r1.mapConnections?.notCheckable[0]?.status, "not-checkable")

      const r2 = evaluateSystem(loadSystemManifest(publicToPrivate.manifestPath), undefined, undefined, undefined, {
        connectionData: data,
      })
      assert.equal(r2.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency").length, 0)
      assert.equal(r2.mapConnections?.notCheckable.length, 1)
      assert.equal(r2.mapConnections?.notCheckable[0]?.target, "custom-outbox")
    }

    // With loaded personal extension defining the library link, readmeerkat -> rizzler is confirmed;
    // any unconfirmed entry under a loaded extension becomes a finding (not not-checkable).
    const loadedData = makeConnectionData({
      extensionState: "loaded",
      extensionMap: {
        tools: {
          components: [{ id: "readmeerkat", scope: "personal" }],
          libraries: {
            rizzler: { usedBy: ["readmeerkat"] },
          },
        },
      },
    })
    const rLoaded = evaluateSystem(loadSystemManifest(privateProj.manifestPath), undefined, undefined, undefined, {
      connectionData: loadedData,
    })
    assert.equal(rLoaded.mapConnections?.notCheckable.length, 0)
    const unconfirmed = rLoaded.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency")
    assert.equal(unconfirmed.length, 1)
    assert.match(unconfirmed[0]!.message, /cmoniq-config/)
  } finally {
    privateProj.cleanup()
    publicToPrivate.cleanup()
  }
})

test("TST-REQ-096: reports unconfirmed mapped dependency between two public tools as a project finding even without personal extension", () => {
  const fx = createProjectFixture({
    id: "lockodile",
    prefix: "LCK",
    srqId: "SRQ-LCK-001",
    dependencies: [{ target: "tracehound", kind: "mapped", srq: "SRQ-LCK-001" }],
  })
  try {
    const data = makeConnectionData({ extensionState: "absent" })
    const report = evaluateSystem(loadSystemManifest(fx.manifestPath), undefined, undefined, undefined, {
      connectionData: data,
    })
    assert.equal(report.mapConnections?.notCheckable.length, 0)
    const unconfirmed = report.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency")
    assert.equal(unconfirmed.length, 1)
    assert.match(unconfirmed[0]!.message, /lockodile: mapped dependency on "tracehound" \(SRQ-LCK-001\)/)
  } finally {
    fx.cleanup()
  }
})
