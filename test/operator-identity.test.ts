import test from "node:test"
import assert from "node:assert/strict"
import {
  DEFAULT_OPERATOR_IDENTITY,
  OPERATOR_IDENTITY_ENV,
  resolveOperatorIdentity,
} from "../src/ui/operator-identity.js"

/**
 * The identity of the operator that decides a review.
 *
 * A record of the Cockpit names the operator, and the name must not be the name of the
 * developer of the workspace: the published package carries it to every installation.
 * The operator therefore names itself, the account of the operating system names it next,
 * and the neutral word "operator" closes the row when neither of the two names anybody.
 */

test("the environment variable names the operator", () => {
  const identity = resolveOperatorIdentity({
    env: { [OPERATOR_IDENTITY_ENV]: "reviewer-of-the-workspace" },
    account: "account-of-the-machine",
  })
  assert.equal(identity, "reviewer-of-the-workspace")
})

test("the account of the operating system names the operator when the environment names none", () => {
  const identity = resolveOperatorIdentity({ env: {}, account: "account-of-the-machine" })
  assert.equal(identity, "account-of-the-machine")
})

test("the operator stays unnamed when neither the environment nor the account names one", () => {
  const identity = resolveOperatorIdentity({ env: {}, account: null })
  assert.equal(identity, DEFAULT_OPERATOR_IDENTITY)
})

test("a blank environment variable names nobody", () => {
  const identity = resolveOperatorIdentity({
    env: { [OPERATOR_IDENTITY_ENV]: "   " },
    account: "account-of-the-machine",
  })
  assert.equal(identity, "account-of-the-machine")
})
