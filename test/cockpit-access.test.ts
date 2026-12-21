import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { chmodSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startCockpitServer } from "../src/index.js"

/**
 * The access files of the Cockpit.
 *
 * A file that is broken, that cannot be read or that others may read must never turn
 * the login off: the Cockpit refuses to start instead. A login that is not there is no
 * error: the Cockpit opens without one and then shows requirements and links only.
 */

const directories: string[] = []

/** The access of a client, as the tool writes it. */
function accessFile(clientId: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ clientId, token: `the-token-of-${clientId}-that-is-long-enough`, ...extra })
}

/** A workspace with one requirement, the way the tests of the Cockpit build one. */
function newWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-access-"))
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

/** An access directory with the given files. */
function newAccessDirectory(files: Readonly<Record<string, string>>): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-accesses-"))
  directories.push(dir)
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, { mode: 0o600 })
  }
  return dir
}

/**
 * The Cockpit of an access directory, without a login.
 *
 * The Cockpit answers the report of the workspace and refuses the review: without a
 * login there is no developer that may change something.
 */
async function assertCockpitWithoutLogin(accessDirectory: string): Promise<void> {
  const server = await startCockpitServer({ workspaceRoot: newWorkspace(), port: 0, accessDirectory })
  try {
    const report = await fetch(`${server.url}/api/report`)
    assert.equal(report.status, 200)

    const review = await fetch(`${server.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": server.token },
      body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"], status: "fulfilled" }),
    })
    assert.equal(review.status, 401)
  } finally {
    await server.close()
  }
}

test.after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
})

test("the Cockpit refuses to start when the access file of the developer is broken", async () => {
  const accessDirectory = newAccessDirectory({ "developer.json": "{ this is not json" })
  await assert.rejects(() =>
    startCockpitServer({ workspaceRoot: newWorkspace(), port: 0, accessDirectory }),
  )
})

test("the Cockpit refuses to start when an access file may be read by others", async () => {
  const accessDirectory = newAccessDirectory({ "developer.json": accessFile("developer") })
  chmodSync(join(accessDirectory, "developer.json"), 0o644)
  await assert.rejects(() =>
    startCockpitServer({ workspaceRoot: newWorkspace(), port: 0, accessDirectory }),
  )
})

test("the Cockpit refuses to start when an access file cannot be read", async () => {
  const accessDirectory = newAccessDirectory({ "developer.json": accessFile("developer") })
  chmodSync(join(accessDirectory, "developer.json"), 0o000)
  await assert.rejects(() =>
    startCockpitServer({ workspaceRoot: newWorkspace(), port: 0, accessDirectory }),
  )
})

test("the Cockpit refuses to start when the file of another client is broken", async () => {
  const accessDirectory = newAccessDirectory({
    "developer.json": accessFile("developer"),
    "agents.json": "{ this is not json",
  })
  await assert.rejects(() =>
    startCockpitServer({ workspaceRoot: newWorkspace(), port: 0, accessDirectory }),
  )
})

test("the Cockpit starts without a login when no access was set up", async () => {
  await assertCockpitWithoutLogin(newAccessDirectory({}))
})

test("a broken access never turns the login off", async () => {
  const accessDirectory = newAccessDirectory({ "developer.json": "{ this is not json" })
  await assert.rejects(() =>
    startCockpitServer({ workspaceRoot: newWorkspace(), port: 0, accessDirectory }),
  )
})

test("the Cockpit starts without a login when the developer has no access", async () => {
  await assertCockpitWithoutLogin(newAccessDirectory({ "agents.json": accessFile("agents") }))
})

test("the Cockpit starts without a login when the access of the developer has no password", async () => {
  await assertCockpitWithoutLogin(newAccessDirectory({ "developer.json": accessFile("developer") }))
})
