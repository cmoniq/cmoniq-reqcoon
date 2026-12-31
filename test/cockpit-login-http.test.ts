import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startCockpitServer } from "../src/index.js"
import { startCockpitWithRecords } from "./records-service-fixture.js"
import { hashRecordsPassword, makeRecordsToken, writeRecordsAccessFile } from "../src/records/access-config.js"
import { RECORDS_VERSION_HEADER } from "../src/records/http-service.js"
import { RECORDS_PROTOCOL_VERSION } from "../src/records/protocol.js"

/**
 * The login of the developer over plain http.
 *
 * The Cockpit may be reached over plain http: the login works there without a setting
 * and without an exception. The session travels in a cookie that carries HttpOnly and
 * SameSite, and the address that the lockout counts is the one the server sees - a
 * header cannot change it.
 *
 * The developer reviews a requirement as fulfilled and as violated, and the review goes
 * into the service of the records.
 */

const PASSWORD = "the password of the developer"

const directories: string[] = []

/** A workspace with one requirement, the way the tests of the Cockpit build one. */
function newWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-http-"))
  directories.push(dir)
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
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
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-http-access-"))
  directories.push(dir)
  writeRecordsAccessFile(dir, {
    clientId: "developer",
    token: makeRecordsToken(),
    passwordHash: hashRecordsPassword(PASSWORD),
  })
  return dir
}

/** Log in and return the answer of the server. */
async function login(
  url: string,
  csrfToken: string,
  password: string = PASSWORD,
  headers: Record<string, string> = {},
): Promise<Response> {
  return await fetch(`${url}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken, ...headers },
    body: JSON.stringify({ user: "developer", password }),
  })
}

test.after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
})

test("the developer logs in over plain http without a setting (WF-REQ-02)", async () => {
  const server = await startCockpitServer({
    workspaceRoot: newWorkspace(),
    port: 0,
    accessDirectory: newAccessDirectory(),
  })
  try {
    const answer = await login(server.url, server.token)
    assert.equal(answer.status, 200, await answer.text())

    const cookie = answer.headers.get("set-cookie") ?? ""
    assert.match(cookie, /HttpOnly/, "the cookie hides the session from the scripts of the page")
    assert.match(cookie, /SameSite=Strict/, "the cookie does not travel to another site")
  } finally {
    await server.close()
  }
})

test("the developer reviews a requirement over plain http, as fulfilled and as violated", async () => {
  const cockpit = await startCockpitWithRecords(newWorkspace())
  try {
    const cookie = await cockpit.login()

    for (const status of ["fulfilled", "violated"] as const) {
      const review = await fetch(`${cockpit.url}/api/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": cockpit.csrfToken, cookie },
        body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"], status }),
      })
      const body = await review.text()
      assert.equal(review.status, 200, body)
      const answer = JSON.parse(body) as { ok: boolean; count: number }
      assert.equal(answer.ok, true)
      assert.equal(answer.count, 1, `the review of one requirement was recorded as ${status}`)
    }

    // The reviews are in the service of the records — a review is never a file of the
    // workspace.
    const page = await fetch(`${cockpit.recordsUrl}/records/listRecords`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cockpit.accessToken}`,
        [RECORDS_VERSION_HEADER]: String(RECORDS_PROTOCOL_VERSION),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ limit: 50 }),
    })
    assert.equal(page.status, 200)
    const records = (await page.json()) as { value: { records: { kind: string; status?: string }[] } }
    const reviews = records.value.records.filter((record) => record.kind === "human-alignment-review")
    assert.equal(reviews.length, 2, "both reviews are in the service of the records")
    assert.deepEqual(
      reviews.map((review) => review.status).sort(),
      ["fulfilled", "violated"],
      "the decision of the human is the status of the review",
    )
  } finally {
    await cockpit.close()
  }
})

test("the address that the lockout counts is the one the server sees", async () => {
  const server = await startCockpitServer({
    workspaceRoot: newWorkspace(),
    port: 0,
    accessDirectory: newAccessDirectory(),
  })
  try {
    // Every wrong login carries a different address in the header: the header changes
    // nothing, so the fifth wrong login locks the client out.
    for (let attempt = 0; attempt < 5; attempt++) {
      const answer = await login(server.url, server.token, "the wrong password", {
        "X-Forwarded-For": `198.51.100.${attempt + 1}`,
      })
      assert.equal(answer.status, 401, `the wrong login ${attempt + 1} was refused`)
    }

    const locked = await login(server.url, server.token)
    assert.equal(locked.status, 429, "the client is locked out after five wrong logins")

    // The lockout is not lifted by a new address in the header.
    const again = await login(server.url, server.token, "the wrong password", {
      "X-Forwarded-For": "203.0.113.9",
    })
    assert.equal(again.status, 429, "the header does not open the lockout")
  } finally {
    await server.close()
  }
})
