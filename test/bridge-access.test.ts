import test from "node:test"
import assert from "node:assert/strict"
import { BridgeAccessError, resolveAllowedProjectSet } from "../src/bridge/bridge-access.js"

/**
 * The allowlist of the read-only bridge — what it serves and what it refuses.
 *
 * The tests are hermetic: they hold the environment of the process and give it back.
 */

/** Run the body with the environment variable of the allowlist set as it is given. */
function withAllowProjectsEnv(value: string | undefined, run: () => void): void {
  const before = process.env.REQCOON_BRIDGE_ALLOW_PROJECTS
  if (value === undefined) {
    delete process.env.REQCOON_BRIDGE_ALLOW_PROJECTS
  } else {
    process.env.REQCOON_BRIDGE_ALLOW_PROJECTS = value
  }
  try {
    run()
  } finally {
    if (before === undefined) {
      delete process.env.REQCOON_BRIDGE_ALLOW_PROJECTS
    } else {
      process.env.REQCOON_BRIDGE_ALLOW_PROJECTS = before
    }
  }
}

test("the allowlist of the caller wins over the environment and over the default", () => {
  withAllowProjectsEnv("board", () => {
    const allowed = resolveAllowedProjectSet(["marvin", "rattorney"])
    assert.deepEqual([...allowed].sort(), ["marvin", "rattorney"])
  })
})

test("the environment names the projects when the caller names none", () => {
  withAllowProjectsEnv("marvin, board", () => {
    const allowed = resolveAllowedProjectSet()
    assert.deepEqual([...allowed].sort(), ["board", "marvin"])
  })
})

test("a blank segment of the environment names no project and is dropped", () => {
  withAllowProjectsEnv("marvin,,board", () => {
    const allowed = resolveAllowedProjectSet()
    assert.deepEqual([...allowed].sort(), ["board", "marvin"])
  })
})

test("without a list the default allowlist serves the personal projects", () => {
  withAllowProjectsEnv(undefined, () => {
    const allowed = resolveAllowedProjectSet()
    assert.ok(allowed.has("marvin"))
    assert.ok(allowed.has("board"))
    assert.ok(allowed.size > 1)
  })
})

test("a blank project id of the allowlist of the caller is refused, not dropped", () => {
  withAllowProjectsEnv(undefined, () => {
    assert.throws(
      () => resolveAllowedProjectSet(["marvin", " ", "board"]),
      (error: unknown) => {
        assert.ok(error instanceof BridgeAccessError)
        assert.equal(error.code, "INVALID_ARGUMENT")
        assert.match(error.message, /the allowlist of the caller names an empty project id/)
        return true
      },
    )
  })
})
