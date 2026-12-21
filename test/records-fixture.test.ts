import test from "node:test"
import assert from "node:assert/strict"
import { startRecordsCouchdbFixture } from "./records-fixture.js"
import type { DockerRunner } from "./records-fixture.js"

/**
 * The setup of the database tests.
 *
 * The database of the tests lives in a container of its own, on a network of its own
 * without access to the outside. The tests are skipped only when docker is not there;
 * every other failure must fail the test, so that a broken setup cannot look green.
 */

/** A runner that behaves as if docker were not installed. */
function missingDocker(): DockerRunner {
  return () => {
    const error = new Error("spawnSync docker ENOENT") as NodeJS.ErrnoException
    error.code = "ENOENT"
    throw error
  }
}

/** A runner that answers the version of docker and fails on everything else. */
function brokenDocker(): DockerRunner {
  return (args) => {
    if (args[0] === "--version") return "Docker version 28.0.4, build deadbeef\n"
    const error = new Error(`docker ${args.join(" ")} failed`) as NodeJS.ErrnoException
    error.code = "ENOENT"
    throw error
  }
}

test("the fixture says that docker is not installed instead of starting a database", async () => {
  const fixture = await startRecordsCouchdbFixture({ runner: missingDocker() })
  assert.equal(fixture, undefined)
})

test("the fixture fails when docker is there but the network or the container does not start", async () => {
  await assert.rejects(
    () => startRecordsCouchdbFixture({ runner: brokenDocker() }),
    (error: unknown) => error instanceof Error,
  )
})

test("the database of the tests lives on an internal network without a route to the outside", async (t) => {
  const fixture = await startRecordsCouchdbFixture()
  if (!fixture) {
    t.skip("docker is not installed")
    return
  }
  try {
    const network = JSON.parse(fixture.runner(["network", "inspect", fixture.network])) as {
      Internal?: boolean
    }[]
    assert.equal(network[0]?.Internal, true, "the network of the tests is internal")

    const routes = fixture.runner(["exec", fixture.container, "cat", "/proc/net/route"])
    assert.doesNotMatch(routes, /^00000000/m, "the container has no route to the outside")

    const container = JSON.parse(
      fixture.runner(["inspect", fixture.container, "--format", "{{json .NetworkSettings.Networks}}"]),
    ) as Record<string, unknown>
    assert.deepEqual(Object.keys(container), [fixture.network])
  } finally {
    fixture.stop()
  }
})
