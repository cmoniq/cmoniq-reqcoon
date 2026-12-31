import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { createServer, type Server } from "node:http"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startCockpitServer } from "../src/index.js"
import { hashRecordsPassword, makeRecordsToken, writeRecordsAccessFile } from "../src/records/access-config.js"
import { sampleAuditReport, sampleSystemVersionOf } from "./records-samples.js"

/**
 * The Cockpit and the service of the records.
 *
 * A missing access file is no error: the Cockpit opens without a login, before and
 * after the switch, and then it shows requirements and links only. The records
 * themselves are only for the developer that is logged in: without a session the report
 * of the Cockpit shows none of them, and a review is refused.
 */

const PASSWORD = "the password of the developer"

const directories: string[] = []

/** A workspace with one requirement, the way the tests of the Cockpit build one. */
function newWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-switch-"))
  directories.push(dir)
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | Test | UC-DEM-001 | verified |\n",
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

/** An access directory with the access of the developer. */
function newAccessDirectory(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-switch-access-"))
  directories.push(dir)
  writeRecordsAccessFile(dir, {
    clientId: "developer",
    token: makeRecordsToken(),
    passwordHash: hashRecordsPassword(PASSWORD),
  })
  return dir
}

/** An access directory that was never set up — the directory is not there. */
function missingAccessDirectory(): string {
  return join(tmpdir(), `reqcoon-records-switch-missing-${Date.now()}-${Math.random()}`)
}

/**
 * A service of the records on the loopback.
 *
 * It answers with one system version of the workspace and one audit report — enough for
 * the report of the Cockpit to show a version and a summary of the audits.
 */
async function startRecordsService(): Promise<{ url: string; close: () => Promise<void> }> {
  const records = [sampleSystemVersionOf({ system: "demo" }), sampleAuditReport()]
  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on("data", (chunk: Buffer) => chunks.push(chunk))
    request.on("end", () => {
      const operation = (request.url ?? "").replace(/^\/records\//, "").split("?")[0]
      const value =
        operation === "listRecords" ? { records, hasMore: false } : operation === "health" ? { ok: true } : {}
      const body = JSON.stringify({ ok: true, value })
      response.writeHead(200, { "Content-Type": "application/json" })
      response.end(body)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  const port = typeof address === "object" && address !== null ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

test.after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
})

test("a missing access file gives a Cockpit without a login, before and after the switch (WF-REQ-02)", async () => {
  const workspaceRoot = newWorkspace()
  // Before the switch the Cockpit has no service of the records: it starts and shows the
  // requirements and the links of the workspace.
  const before = await startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory: missingAccessDirectory(),
  })
  await before.close()

  // After the switch it is pointed at the service of the records, and the missing access
  // file still does not turn the login off: the Cockpit starts without a login, and it
  // shows no records.
  const after = await startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory: missingAccessDirectory(),
    recordsEndpoint: "http://127.0.0.1:1",
  })
  try {
    const report = (await (await fetch(`${after.url}/api/report`)).json()) as {
      systems: { systemVersion?: unknown; reqoncile?: unknown }[]
    }
    assert.equal(report.systems[0]?.systemVersion, undefined)
    assert.equal(report.systems[0]?.reqoncile, undefined)

    // A review is refused: without a login there is no developer that may change
    // something, and the Cockpit writes no review into a file of the workspace.
    const review = await fetch(`${after.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": after.token },
      body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"], status: "fulfilled" }),
    })
    assert.equal(review.status, 401)
  } finally {
    await after.close()
  }
})

test("the report of the Cockpit shows no records without a login", async () => {
  const workspaceRoot = newWorkspace()
  const accessDirectory = newAccessDirectory()
  const service = await startRecordsService()
  const cockpit = await startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory,
    recordsEndpoint: service.url,
  })
  try {
    const without = (await (await fetch(`${cockpit.url}/api/report`)).json()) as {
      systems: { systemVersion?: unknown; reqoncile?: unknown }[]
    }
    assert.equal(without.systems[0]?.systemVersion, undefined)
    assert.equal(without.systems[0]?.reqoncile, undefined)

    const login = await fetch(`${cockpit.url}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": cockpit.token },
      body: JSON.stringify({ user: "developer", password: PASSWORD }),
    })
    assert.equal(login.status, 200)
    const cookie = login.headers.get("set-cookie") ?? ""
    const with_ = (await (
      await fetch(`${cockpit.url}/api/report`, { headers: { cookie } })
    ).json()) as { systems: { systemVersion?: unknown; reqoncile?: unknown }[] }
    assert.notEqual(with_.systems[0]?.systemVersion, undefined)
    assert.notEqual(with_.systems[0]?.reqoncile, undefined)
  } finally {
    await cockpit.close()
    await service.close()
  }
})
