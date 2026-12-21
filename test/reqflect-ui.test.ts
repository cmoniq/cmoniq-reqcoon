import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { evaluateWorkspace, renderCockpitHtml, startCockpitServer } from "../src/index.js"
import { hashRecordsPassword } from "../src/records/access-config.js"
import { UI_ZONE_SRQ_MAP } from "../src/reqflect-map.js"
import { REQFLECT_CSS } from "../src/ui/page/styles/base.js"

/**
 * The pilot of reqflect in the Cockpit.
 *
 * The Cockpit mounts the routes of reqflect under their own prefix and shows the chip
 * of a requirement in the zones of the page. A Cockpit without reqflect is the
 * Cockpit of today — the same page, the same routes, the same answers.
 * Proves TST-REQ-010, TST-REQ-011, TST-REQ-064 — the system requirements whose proof
 * this suite carries.
 */

const FAKE_MODULE = join(dirname(fileURLToPath(import.meta.url)), "fixture", "fake-reqflect.js")
const PASSWORD = "the password of the developer"

const directories: string[] = []

/** A workspace with one requirement, the way the tests of the Cockpit build one. */
function newWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-reqflect-ui-"))
  directories.push(dir)
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-DEM-001 — Demo\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | Test | UC-DEM-001 | verified |\n",
  )
  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-DEM-001",
        impl: ["src/a.ts"]
      }
    ]
  })
  return dir
}

/** An access directory with the access of the developer and the hash of the password. */
function newAccessDirectory(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-reqflect-access-"))
  directories.push(dir)
  writeFileSync(
    join(dir, "developer.json"),
    JSON.stringify({
      clientId: "developer",
      token: "the-token-of-the-developer-that-is-long-enough",
      password: hashRecordsPassword(PASSWORD),
    }),
    { mode: 0o600 },
  )
  chmodSync(join(dir, "developer.json"), 0o600)
  return dir
}

/** The Cockpit of a test, with or without reqflect. */
function startCockpit(workspaceRoot: string, options: { reqflectModule?: string; accessDirectory?: string }) {
  return startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory: options.accessDirectory ?? join(workspaceRoot, "no-access"),
    ...(options.reqflectModule ? { reqflectModule: options.reqflectModule } : {}),
  })
}

/** The login of the developer, with the cookie of the session. */
async function login(url: string, csrfToken: string): Promise<string> {
  const answer = await fetch(`${url}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify({ user: "developer", password: PASSWORD }),
  })
  assert.equal(answer.status, 200)
  return (answer.headers.get("set-cookie") ?? "").split(";")[0] ?? ""
}

test("TST-REQ-010 the Cockpit shows the chip of the requirement in the zones of the page", async () => {
  const workspace = newWorkspace()
  const server = await startCockpit(workspace, { reqflectModule: FAKE_MODULE })
  try {
    const page = await (await fetch(`${server.url}/`)).text()
    assert.match(page, /<reqflect-srq ref="SRQ-REQ-032">/, "the graph is a zone of reqflect")
    assert.match(page, /<reqflect-srq ref="SRQ-REQ-010">/, "the windows of the detail are a zone of reqflect")
    assert.match(page, /reqflect-srq \{ display: contents; \}/, "the element of reqflect does not change the layout")
    assert.match(page, /<script src="\/reqflect\/overlay\.js"/, "the script of the overlay is in the page")
  } finally {
    await server.close()
  }
})

test("TST-REQ-010 the route of the Cockpit names the requirements that govern it", async () => {
  const workspace = newWorkspace()
  const server = await startCockpit(workspace, { reqflectModule: FAKE_MODULE })
  try {
    const page = await fetch(`${server.url}/`)
    assert.equal(page.headers.get("x-reqflect-srqs"), JSON.stringify(["SRQ-REQ-010", "SRQ-REQ-041"]))
    const health = await fetch(`${server.url}/healthz`)
    assert.equal(health.status, 200)
    assert.equal(health.headers.get("x-reqflect-srqs"), JSON.stringify(["SRQ-REQ-011", "SRQ-REQ-064"]))
    const report = await fetch(`${server.url}/api/report`)
    assert.equal(report.status, 200)
    assert.equal(report.headers.get("x-reqflect-srqs"), JSON.stringify(["SRQ-REQ-009", "SRQ-REQ-041"]))
  } finally {
    await server.close()
  }
})

test("TST-REQ-010 the Cockpit answers the routes of reqflect", async () => {
  const workspace = newWorkspace()
  const server = await startCockpit(workspace, { reqflectModule: FAKE_MODULE })
  try {
    const overlay = await fetch(`${server.url}/reqflect/overlay.js`)
    assert.equal(overlay.status, 200)
    assert.match(await overlay.text(), /customElements\.define/)

    const srq = await fetch(`${server.url}/reqflect/srq/SRQ-DEM-001`)
    assert.equal(srq.status, 200)
    assert.equal(((await srq.json()) as { id: string }).id, "SRQ-DEM-001")
    assert.equal(srq.headers.get("x-reqflect-srqs"), JSON.stringify(["SRQ-DEM-001"]))
  } finally {
    await server.close()
  }
})

test("TST-REQ-010 the feedback needs the login of the developer", async () => {
  const workspace = newWorkspace()
  const accessDirectory = newAccessDirectory()
  const log = join(workspace, "feedback.log")
  process.env.REQFLECT_FAKE_LOG = log
  const server = await startCockpit(workspace, { reqflectModule: FAKE_MODULE, accessDirectory })
  try {
    const without = await fetch(`${server.url}/reqflect/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "human-requirement-review", target: "SRQ-DEM-001", status: "accepted" }),
    })
    assert.equal(without.status, 401, "a feedback without a login is refused")

    const cookie = await login(server.url, server.token)
    const with_ = await fetch(`${server.url}/reqflect/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ kind: "human-requirement-review", target: "SRQ-DEM-001", status: "accepted" }),
    })
    assert.equal(with_.status, 200)
    const written = readFileSync(log, "utf8").trim()
    assert.match(written, /SRQ-DEM-001/)
  } finally {
    delete process.env.REQFLECT_FAKE_LOG
    await server.close()
  }
})

test("TST-REQ-010 a Cockpit without reqflect is the Cockpit of today", async () => {
  const workspace = newWorkspace()
  const server = await startCockpit(workspace, { reqflectModule: join(workspace, "no-reqflect") })
  try {
    const page = await (await fetch(`${server.url}/`)).text()
    assert.doesNotMatch(page, /<reqflect-srq/, "the page carries no zone of reqflect")
    assert.doesNotMatch(page, /reqflect-srq \{/, "the page carries no rule of reqflect")
    assert.doesNotMatch(page, /overlay\.js/, "the page carries no script of reqflect")
    const overlay = await fetch(`${server.url}/reqflect/overlay.js`)
    assert.equal(overlay.status, 404, "the routes of reqflect do not exist")
    const health = await fetch(`${server.url}/healthz`)
    assert.equal(health.status, 200)
    assert.equal(health.headers.get("x-reqflect-srqs"), null)
  } finally {
    await server.close()
  }
})

test("TST-REQ-010 the page without reqflect differs from the page with it in nothing but reqflect", () => {
  const workspace = newWorkspace()
  const report = evaluateWorkspace(workspace)
  const today = renderCockpitHtml(report, { liveMode: true, csrfToken: "the-token" })
  const pilot = renderCockpitHtml(report, {
    liveMode: true,
    csrfToken: "the-token",
    reqflect: { zones: UI_ZONE_SRQ_MAP },
  })
  assert.doesNotMatch(today, /<reqflect-srq/, "the page of today has no zone of reqflect")
  assert.match(pilot, /<reqflect-srq ref="SRQ-REQ-041">/, "the strip of the projects is a zone of reqflect")
  assert.equal(pilot.split(REQFLECT_CSS).length, 2, "the sheet of reqflect is in the page exactly once")
  const withoutReqflect = pilot
    .replace(/<reqflect-srq ref="[^"]+">/g, "")
    .replace(/<\/reqflect-srq>/g, "")
    .replace(REQFLECT_CSS, "")
  assert.equal(withoutReqflect, today, "the zones and the sheet of reqflect are the whole difference")
})

test.after(() => {
  for (const dir of directories) rmSync(dir, { recursive: true, force: true })
})
