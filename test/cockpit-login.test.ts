import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startCockpitServer } from "../src/index.js"
import { startTestCockpit } from "./cockpit-fixture.js"
import { startCockpitWithRecords } from "./records-service-fixture.js"
import { hashRecordsPassword, makeRecordsToken, writeRecordsAccessFile } from "../src/records/access-config.js"

/**
 * The login of the developer in the Cockpit.
 *
 * The session is kept in the server, the cookie carries nothing but the id of it, and a
 * page of another site cannot log in here: every POST needs the token of the server.
 * No access value is in a page, in an answer or in a log.
 */

const PASSWORD = "the password of the developer"

const directories: string[] = []

/** A workspace with one requirement, the way the tests of the Cockpit build one. */
function newWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-records-login-"))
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

/** A Cockpit with a login, and the access of the developer that is not printed. */
async function startCockpit(): Promise<{
  url: string
  csrfToken: string
  accessToken: string
  close: () => Promise<void>
}> {
  const workspaceRoot = newWorkspace()
  const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-records-access-"))
  directories.push(accessDirectory)
  const accessToken = makeRecordsToken()
  writeRecordsAccessFile(accessDirectory, {
    clientId: "developer",
    token: accessToken,
    passwordHash: hashRecordsPassword(PASSWORD),
  })
  const server = await startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory,
  })
  return { url: server.url, csrfToken: server.token, accessToken, close: () => server.close() }
}

/** Log in with the given name and password. */
async function login(
  cockpit: { url: string; csrfToken: string },
  user: string,
  password: string,
): Promise<Response> {
  return fetch(`${cockpit.url}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": cockpit.csrfToken },
    body: JSON.stringify({ user, password }),
  })
}

test.after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
})

test("the login page asks for the name and the password, and shows no access (WF-REQ-02)", async () => {
  const cockpit = await startCockpit()
  try {
    const page = await (await fetch(`${cockpit.url}/login`)).text()
    assert.match(page, /Log in/)
    assert.match(page, /type="password"/)
    assert.equal(page.includes(cockpit.accessToken), false)
    assert.equal(page.includes(PASSWORD), false)
  } finally {
    await cockpit.close()
  }
})

test("a wrong password is refused, and the answer shows no access", async () => {
  const cockpit = await startCockpit()
  try {
    const answer = await login(cockpit, "developer", "not the password")
    assert.equal(answer.status, 401)
    assert.equal(answer.headers.get("set-cookie"), null)
    const text = await answer.text()
    assert.equal(text.includes(cockpit.accessToken), false)
    assert.equal(text.includes(PASSWORD), false)
  } finally {
    await cockpit.close()
  }
})

test("a wrong name is refused the same way as a wrong password", async () => {
  const cockpit = await startCockpit()
  try {
    const wrongPassword = await login(cockpit, "developer", "not the password")
    const wrongName = await login(cockpit, "somebody-else", PASSWORD)
    assert.equal(wrongName.status, wrongPassword.status)
    assert.equal(await wrongName.text(), await wrongPassword.text())
  } finally {
    await cockpit.close()
  }
})

test("too many wrong logins lock the source", async () => {
  const cockpit = await startCockpit()
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const answer = await login(cockpit, "developer", "not the password")
      assert.equal(answer.status, 401)
    }
    const locked = await login(cockpit, "developer", PASSWORD)
    assert.equal(locked.status, 429)
    assert.equal((await locked.text()).includes(PASSWORD), false)
  } finally {
    await cockpit.close()
  }
})

test("a right password gives a session in a cookie that stays in the browser", async () => {
  const cockpit = await startCockpit()
  try {
    const answer = await login(cockpit, "developer", PASSWORD)
    assert.equal(answer.status, 200)
    const cookie = answer.headers.get("set-cookie") ?? ""
    assert.match(cookie, /reqcoon_session=/)
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Strict/)
    assert.equal(cookie.includes(cockpit.accessToken), false)
    const text = await answer.text()
    assert.equal(text.includes(cockpit.accessToken), false)
    assert.equal(text.includes(PASSWORD), false)
  } finally {
    await cockpit.close()
  }
})

test("a request without the token of the server is refused", async () => {
  const cockpit = await startCockpit()
  try {
    const answer = await fetch(`${cockpit.url}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: "developer", password: PASSWORD }),
    })
    assert.equal(answer.status, 403)
  } finally {
    await cockpit.close()
  }
})

test("a review without a session is refused, and a review with a session is written", async () => {
  const cockpit = await startCockpitWithRecords(newWorkspace())
  try {
    const body = JSON.stringify({
      systemId: "demo",
      srqIds: ["SRQ-DEM-001"],
      status: "fulfilled",
    })
    const without = await fetch(`${cockpit.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": cockpit.csrfToken },
      body,
    })
    assert.equal(without.status, 401)

    const cookie = await cockpit.login()
    const with_ = await fetch(`${cockpit.url}/api/review`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": cockpit.csrfToken,
        Cookie: cookie,
      },
      body,
    })
    assert.equal(with_.status, 200)
    const text = await with_.text()
    assert.equal(text.includes(cockpit.accessToken), false)
  } finally {
    await cockpit.close()
  }
})

test("the Cockpit without a configured password has no login and keeps working", async () => {
  const workspaceRoot = newWorkspace()
  const server = await startTestCockpit(workspaceRoot)
  try {
    // The Cockpit works without a login: the report of the workspace is answered.
    const report = await fetch(`${server.url}/api/report`)
    assert.equal(report.status, 200)

    // A review needs the developer that is logged in: without a login the Cockpit writes
    // no review into a file of the workspace, with or without the service of the records.
    const answer = await fetch(`${server.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": server.token },
      body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"], status: "fulfilled" }),
    })
    assert.equal(answer.status, 401)
  } finally {
    await server.close()
  }
})

test("in-cockpit auth dialog and /login stay reload-free via AJAX", async () => {
  const cockpit = await startCockpit()
  try {
    const homeHtml = await (await fetch(`${cockpit.url}/`)).text()
    assert.match(homeHtml, /id="authActionBtn"/)
    assert.match(homeHtml, /id="authDialog"/)
    assert.match(homeHtml, /id="authLoginForm" data-ajax-form="1"/)
    assert.match(homeHtml, /const AUTH_ENABLED = true;/)
    assert.match(homeHtml, /const AUTH_OPEN_ON_BOOT = false;/)
    assert.equal(homeHtml.includes("window.location.href ="), false)

    const loginHtml = await (await fetch(`${cockpit.url}/login`)).text()
    assert.match(loginHtml, /const AUTH_OPEN_ON_BOOT = true;/)
    assert.match(loginHtml, /history\.replaceState\(null, "", "\/"\)/)
    assert.equal(loginHtml.includes("window.location.href ="), false)
  } finally {
    await cockpit.close()
  }
})
