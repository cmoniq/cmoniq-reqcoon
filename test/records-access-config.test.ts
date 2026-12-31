import test from "node:test"
import assert from "node:assert/strict"
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  RecordsAccessConfigError,
  hashRecordsPassword,
  loadRecordsAccessDirectory,
  makeRecordsToken,
  verifyRecordsPassword,
  writeRecordsAccessFile,
} from "../src/records/access-config.js"

/**
 * The accesses of the clients live in files with limited rights.
 *
 * A file that others may read is refused instead of used, a file that names a right is
 * refused, and every client has its own file, so that one access can be replaced without
 * the others.
 */

const directories: string[] = []

/** A directory of its own for every case, so that one case does not see the files of another. */
function newDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "reqcoon-records-access-"))
  directories.push(directory)
  return directory
}

/** A token that is long enough to be one. */
function aToken(): string {
  return makeRecordsToken()
}

test("a directory that is not there is refused (WF-REQ-09)", () => {
  const missing = join(newDirectory(), "not-there")
  assert.throws(() => loadRecordsAccessDirectory(missing), RecordsAccessConfigError)
})

test("a directory without an access is refused", () => {
  assert.throws(() => loadRecordsAccessDirectory(newDirectory()), RecordsAccessConfigError)
})

test("a file that others may read is refused", () => {
  const directory = newDirectory()
  writeRecordsAccessFile(directory, { clientId: "agents", token: aToken() })
  chmodSync(join(directory, "agents.json"), 0o644)
  assert.throws(() => loadRecordsAccessDirectory(directory), RecordsAccessConfigError)
})

test("a file with an unknown client is refused", () => {
  const directory = newDirectory()
  writeFileSync(
    join(directory, "stranger.json"),
    JSON.stringify({ clientId: "stranger", token: aToken() }),
    { mode: 0o600 },
  )
  assert.throws(() => loadRecordsAccessDirectory(directory), RecordsAccessConfigError)
})

test("a custom project-scoped read-only client file is accepted only with non-empty projects and no password", () => {
  const directory = newDirectory()
  const token = aToken()
  writeFileSync(
    join(directory, "custom-bot.json"),
    JSON.stringify({ clientId: "custom-bot", token, projects: ["reqcoon"] }),
    { mode: 0o600 },
  )
  const registry = loadRecordsAccessDirectory(directory)
  assert.equal(registry.authenticate(token)?.clientId, "custom-bot")
  assert.deepEqual(registry.access("custom-bot")?.projects, ["reqcoon"])

  const emptyProjectsDir = newDirectory()
  writeFileSync(
    join(emptyProjectsDir, "custom-bot.json"),
    JSON.stringify({ clientId: "custom-bot", token: aToken(), projects: [] }),
    { mode: 0o600 },
  )
  assert.throws(() => loadRecordsAccessDirectory(emptyProjectsDir), RecordsAccessConfigError)
})

test("a file that names a right is refused", () => {
  const directory = newDirectory()
  writeFileSync(
    join(directory, "agents.json"),
    JSON.stringify({ clientId: "agents", token: aToken(), rights: ["write"] }),
    { mode: 0o600 },
  )
  assert.throws(() => loadRecordsAccessDirectory(directory), RecordsAccessConfigError)
})

test("a short token is refused", () => {
  const directory = newDirectory()
  writeFileSync(
    join(directory, "agents.json"),
    JSON.stringify({ clientId: "agents", token: "too-short" }),
    { mode: 0o600 },
  )
  assert.throws(() => loadRecordsAccessDirectory(directory), RecordsAccessConfigError)
})

test("the access of a client is found by its token and by its name", () => {
  const directory = newDirectory()
  const token = aToken()
  writeRecordsAccessFile(directory, { clientId: "agents", token })
  const registry = loadRecordsAccessDirectory(directory)
  assert.equal(registry.authenticate(token)?.clientId, "agents")
  assert.equal(registry.access("agents")?.token, token)
  assert.equal(registry.authenticate("a-token-of-another-client"), undefined)
  assert.deepEqual([...registry.clientIds()], ["agents"])
})

test("one access can be replaced without the others", () => {
  const directory = newDirectory()
  const oldToken = aToken()
  const otherToken = aToken()
  writeRecordsAccessFile(directory, { clientId: "agents", token: oldToken })
  writeRecordsAccessFile(directory, { clientId: "cli", token: otherToken })
  const otherFile = readFileSync(join(directory, "cli.json"), "utf8")

  const newToken = aToken()
  writeRecordsAccessFile(directory, { clientId: "agents", token: newToken })

  const registry = loadRecordsAccessDirectory(directory)
  assert.equal(registry.authenticate(newToken)?.clientId, "agents")
  assert.equal(registry.authenticate(oldToken), undefined)
  assert.equal(registry.authenticate(otherToken)?.clientId, "cli")
  assert.equal(readFileSync(join(directory, "cli.json"), "utf8"), otherFile)
})

test("the password of the developer is in the file as a hash and nowhere else", () => {
  const directory = newDirectory()
  const password = "the password of the developer"
  const stored = hashRecordsPassword(password)
  writeRecordsAccessFile(directory, { clientId: "developer", token: aToken(), passwordHash: stored })

  const raw = readFileSync(join(directory, "developer.json"), "utf8")
  assert.equal(raw.includes(password), false)
  assert.equal(raw.includes(stored.hash), true)

  const registry = loadRecordsAccessDirectory(directory)
  const developer = registry.access("developer")
  assert.ok(developer?.passwordHash)
  assert.equal(verifyRecordsPassword(password, developer.passwordHash), true)
  assert.equal(verifyRecordsPassword("another password", developer.passwordHash), false)
})

test("the file of an access is kept to its owner alone", () => {
  const directory = newDirectory()
  const path = writeRecordsAccessFile(directory, { clientId: "agents", token: aToken() })
  assert.equal(statSync(path).mode & 0o777, 0o600)
})

test.after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
})
