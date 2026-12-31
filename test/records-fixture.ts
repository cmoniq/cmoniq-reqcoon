import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { containerFetch } from "./records-container-fetch.js"

/**
 * The CouchDB the tests of the records bring with them.
 *
 * The container, its network and its database carry the name of this chain, so that a
 * test never touches the container of another session and never touches the database of
 * the machine. The network is internal: the container has no route to the outside, and
 * the container leaves with the test run.
 */

/** The image the fixture runs - the same release the remote server runs, named by its digest. */
const COUCHDB_IMAGE =
  "couchdb:3.5.3@sha256:0ba6b4b8dd823232185fa2c7de04634b925be62f97c9b7cbece7dd9119470e17"

/** How many times the fixture asks the container whether the database is up. */
const START_ATTEMPTS = 60

/** How long the fixture waits between two questions. */
const START_DELAY_MS = 500

/** How a call to the docker command line is made. */
export type DockerRunner = (args: readonly string[], input?: string) => string

/** The runner the fixture uses when the test does not bring its own. */
const defaultRunner: DockerRunner = (args, input) =>
  execFileSync("docker", [...args], {
    encoding: "utf8",
    input: input ?? "",
    stdio: ["pipe", "pipe", "pipe"],
  })

/** A CouchDB that belongs to one test run and leaves with it. */
export interface RecordsCouchdbFixture {
  /** The address of the database inside the container. */
  readonly endpoint: string
  /** The user of the database. */
  readonly username: string
  /** The password of the database. */
  readonly password: string
  /** The database of the records inside the container. */
  readonly database: string
  /** The name of the container. */
  readonly container: string
  /** The name of the network of the container. */
  readonly network: string
  /** The transport that reaches the database inside the container. */
  readonly fetch: typeof fetch
  /** How the fixture calls docker - the test uses it to look at the container. */
  readonly runner: DockerRunner
  /** Remove the container and its network. */
  stop(): void
}

/** The settings of the fixture. */
export interface RecordsCouchdbFixtureOptions {
  /** How the fixture calls docker - the test brings its own to break a step. */
  readonly runner?: DockerRunner
}

/** A failure of the setup of the database - the test fails, it does not skip. */
export class RecordsFixtureError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = "RecordsFixtureError"
  }
}

/** Whether the failure means that docker is not installed on this machine. */
function isMissingCommand(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT"
}

/**
 * Whether the failure means that the daemon of docker does not run on this machine.
 *
 * The binary of docker can be installed while its daemon is stopped - a desktop that is
 * not open, a service that was stopped. The database of the test needs a running daemon,
 * so the test skips there as well: the tool that holds the container is not there.
 */
function isDaemonNotRunning(error: unknown): boolean {
  const stderr = (error as { stderr?: string } | undefined)?.stderr
  if (typeof stderr !== "string") return false
  const text = stderr.toLowerCase()
  return text.includes("cannot connect to the docker daemon") || text.includes("docker daemon is not running")
}

/** What the command said when it failed - never the command line with its secrets. */
function describeFailure(error: unknown): string {
  const stderr = (error as { stderr?: string } | undefined)?.stderr
  if (typeof stderr === "string" && stderr.trim() !== "") return stderr.trim().slice(0, 300)
  return "the command failed"
}

/**
 * Write the credentials of the container into a file of its own.
 *
 * The file is only readable by its owner, and it leaves with the container: the password
 * of the database never stands in a command line, where every process of the machine
 * could read it.
 */
function writeCredentialsFile(username: string, password: string): { file: string; directory: string } {
  const directory = mkdtempSync(join(tmpdir(), "reqcoon-records-env-"))
  const file = join(directory, "couchdb.env")
  writeFileSync(file, `COUCHDB_USER=${username}\nCOUCHDB_PASSWORD=${password}\n`, { mode: 0o600 })
  chmodSync(file, 0o600)
  return { file, directory }
}

/**
 * Wait until the database answers its liveness probe.
 *
 * The probe goes through the container, because the network of the container is internal
 * and no port of it reaches the machine. The loop polls instead of sleeping a fixed
 * time, so a slow start does not become a flaky test.
 */
async function waitForDatabase(fetchImpl: typeof fetch, attempts = START_ATTEMPTS): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetchImpl("http://127.0.0.1:5984/_up")
      if (response.ok) return true
    } catch {
      // The container is not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, START_DELAY_MS))
  }
  return false
}

/**
 * Start a throwaway CouchDB in a container of this chain.
 *
 * The container gets its own internal network, its own credentials and its own
 * database, and it is removed again when the test ends. When docker is not installed, or
 * when its daemon does not run, the fixture says so and the test skips; every other
 * failure is an error, so that a broken setup cannot look like a green test.
 */
export async function startRecordsCouchdbFixture(
  options: RecordsCouchdbFixtureOptions = {},
): Promise<RecordsCouchdbFixture | undefined> {
  const runner = options.runner ?? defaultRunner

  try {
    runner(["--version"])
  } catch (error) {
    if (isMissingCommand(error)) return undefined
    throw new RecordsFixtureError(`docker is installed but does not answer: ${describeFailure(error)}`, {
      cause: error,
    })
  }

  // The binary of docker is not enough: its daemon has to answer. A machine with docker
  // installed and a daemon that does not run cannot hold the database of the test, so the
  // test skips there as well - and it says so, instead of failing with a message about a
  // network that was never created.
  try {
    runner(["info", "--format", "{{.ServerVersion}}"])
  } catch (error) {
    if (isDaemonNotRunning(error)) return undefined
    throw new RecordsFixtureError(`docker is installed but does not answer: ${describeFailure(error)}`, {
      cause: error,
    })
  }

  const suffix = randomBytes(4).toString("hex")
  const container = `reqcoon-records-couchdb-${suffix}`
  const network = `reqcoon-records-net-${suffix}`
  const database = `reqcoon-records-test-${suffix}`
  const username = "admin"
  const password = randomBytes(16).toString("hex")
  const credentials = writeCredentialsFile(username, password)

  const stop = () => {
    try {
      runner(["rm", "--force", container])
    } catch {
      // The container is already gone.
    }
    try {
      runner(["network", "rm", network])
    } catch {
      // The network is already gone.
    }
    rmSync(credentials.directory, { recursive: true, force: true })
  }

  try {
    runner(["network", "create", "--internal", network])
  } catch (error) {
    stop()
    throw new RecordsFixtureError(`the network ${network} could not be created: ${describeFailure(error)}`, {
      cause: error,
    })
  }

  try {
    runner([
      "run",
      "--rm",
      "--detach",
      "--name",
      container,
      "--network",
      network,
      "--env-file",
      credentials.file,
      COUCHDB_IMAGE,
    ])
  } catch (error) {
    stop()
    throw new RecordsFixtureError(`the container ${container} did not start: ${describeFailure(error)}`, {
      cause: error,
    })
  }

  const fetchImpl = containerFetch(container)
  if (!(await waitForDatabase(fetchImpl))) {
    stop()
    throw new RecordsFixtureError(`the database in the container ${container} did not become ready`)
  }

  return {
    endpoint: "http://127.0.0.1:5984",
    username,
    password,
    database,
    container,
    network,
    fetch: fetchImpl,
    runner,
    stop,
  }
}
