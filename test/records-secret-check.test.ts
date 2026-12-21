import test from "node:test"
import assert from "node:assert/strict"
import { checkRecordsSecret, checkRecordsSecrets } from "../src/records/secret-check.js"

/**
 * The check that runs before something is sent.
 *
 * The literals of the credentials are written in parts here as they are in the check, so
 * that this test file does not carry the very secrets that it looks for.
 */

/** A secret of the invented kind. */
const SECRET = "sk-" + "abcdefghijklmnopqrstuvwxyz012345"

test("a text without a credential passes", () => {
  const check = checkRecordsSecret("The cockpit shows the state of the systems of a repository.")
  assert.equal(check.ok, true)
})

test("a credential is found, and the answer never carries it", () => {
  const check = checkRecordsSecret(`the key is ${SECRET}`)
  assert.equal(check.ok, false)
  assert.equal(check.ok === false ? check.category : "", "credential")
  assert.equal(JSON.stringify(check).includes(SECRET), false)
})

test("a private key is found", () => {
  const check = checkRecordsSecret("-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----")
  assert.equal(check.ok, false)
  assert.equal(check.ok === false ? check.category : "", "credential")
})

test("an assignment of a password is found", () => {
  const check = checkRecordsSecret("password: hunter2hunter2")
  assert.equal(check.ok, false)
  assert.equal(check.ok === false ? check.category : "", "credential")
})

test("the first hit of many texts is named", () => {
  const check = checkRecordsSecrets([
    { text: "a text without a hit" },
    { text: "the key is " + SECRET },
    { text: "another text without a hit" },
  ])
  assert.equal(check.ok, false)
  assert.equal(check.ok === false ? check.category : "", "credential")
})

test("many texts without a hit pass", () => {
  const check = checkRecordsSecrets([
    { text: "the first text" },
    { text: "the second text" },
  ])
  assert.equal(check.ok, true)
})
