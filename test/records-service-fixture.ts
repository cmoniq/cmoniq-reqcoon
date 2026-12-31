import { mkdtempSync, rmSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startCockpitServer } from "../src/index.js"
import { RecordsService } from "../src/records/service.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { MemoryRecordsStore } from "./records-memory-store.js"
import {
  hashRecordsPassword,
  makeRecordsToken,
  recordsAccessRegistry,
  writeRecordsAccessFile,
} from "../src/records/access-config.js"
import type { RecordsAccess } from "../src/records/access.js"

/**
 * The address of a service of the records that is not there.
 *
 * A service that cannot be reached is not the same as a service that is not configured:
 * the first one is away, the second one is not there at all. The port is taken from the
 * loopback and given back, so that nothing listens on it.
 */
export async function findAwayEndpoint(): Promise<string> {
  const server = createServer()
  const port = await new Promise<number>((resolve, reject) => {
    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (address === null || typeof address === "string") {
        server.close(() => reject(new Error("the loopback did not hand out a port")))
        return
      }
      resolve(address.port)
    })
  })
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return `http://127.0.0.1:${port}`
}

/**
 * The Cockpit with the service of the records behind it.
 *
 * The service runs in the process with its store in the memory: the tests need the real
 * transport, not a mock — the Cockpit writes the review through the service and reads it
 * back through the same door.
 *
 * The Cockpit has a login, because the access of the developer carries the hash of a
 * password: a review is only written by the developer that is logged in.
 */
export interface CockpitWithRecords {
  /** Where the Cockpit listens. */
  readonly url: string
  /** The token that every POST of the Cockpit needs. */
  readonly csrfToken: string
  /** Where the service of the records listens. */
  readonly recordsUrl: string
  /** The service itself — a test that puts a record into it writes it the way a client does. */
  readonly service: RecordsService
  /** The directory with the access files of the clients. */
  readonly accessDirectory: string
  /** The token of the developer — the answer of the Cockpit must never carry it. */
  readonly accessToken: string
  /** The token of the command line. */
  readonly cliToken: string
  /** The token of the agents. */
  readonly agentsToken: string
  /** The token of the recorder — the client that writes the versions of the systems. */
  readonly recorderToken: string
  /** The password of the developer. */
  readonly password: string
  /** Log in and return the cookie of the session. */
  login(): Promise<string>
  close(): Promise<void>
}

/** The password of the developer in the tests. */
export const COCKPIT_PASSWORD = "the password of the developer"

/** Start the Cockpit of a test with the service of the records behind it. */
export async function startCockpitWithRecords(
  workspaceRoot: string,
): Promise<CockpitWithRecords> {
  const accessToken = makeRecordsToken()
  const access: RecordsAccess = {
    clientId: "developer",
    token: accessToken,
    passwordHash: hashRecordsPassword(COCKPIT_PASSWORD),
  }
  // The command line and the agents are clients of the same service: each of them has its
  // own access, because a client is only what its own file says it is.
  const cliAccess: RecordsAccess = { clientId: "cli", token: makeRecordsToken() }
  const agentsAccess: RecordsAccess = { clientId: "agents", token: makeRecordsToken() }
  // The recorder writes the versions of the systems — the developer may only name them.
  const recorderAccess: RecordsAccess = { clientId: "recorder", token: makeRecordsToken() }
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const records = await startRecordsHttpService({
    service,
    accesses: recordsAccessRegistry([access, cliAccess, agentsAccess, recorderAccess]),
  })
  const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-records-access-"))
  writeRecordsAccessFile(accessDirectory, access)
  writeRecordsAccessFile(accessDirectory, cliAccess)
  writeRecordsAccessFile(accessDirectory, agentsAccess)
  writeRecordsAccessFile(accessDirectory, recorderAccess)
  const server = await startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory,
    recordsEndpoint: records.url,
  })

  return {
    url: server.url,
    csrfToken: server.token,
    recordsUrl: records.url,
    service,
    accessDirectory,
    accessToken,
    cliToken: cliAccess.token,
    agentsToken: agentsAccess.token,
    recorderToken: recorderAccess.token,
    password: COCKPIT_PASSWORD,
    login: async () => {
      const answer = await fetch(`${server.url}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": server.token },
        body: JSON.stringify({ user: "developer", password: COCKPIT_PASSWORD }),
      })
      const cookie = (answer.headers.get("set-cookie") ?? "").split(";")[0] ?? ""
      if (cookie === "") throw new Error("the login of the developer did not give a session")
      return cookie
    },
    close: async () => {
      await server.close()
      await records.close()
    },
  }
}

/** The Cockpit with no remote records service configured — uses `.reqcoon/records.db` (SRQ-REQ-080). */
export interface LocalCockpit {
  readonly url: string
  readonly csrfToken: string
  login(): Promise<string>
  close(): Promise<void>
}

/** Start a hermetic local-mode Cockpit backed only by `.reqcoon/records.db`. */
export async function startCockpitWithLocalRecords(workspaceRoot: string): Promise<LocalCockpit> {
  const cleanHome = mkdtempSync(join(tmpdir(), "reqcoon-local-cockpit-home-"))
  const accessDirectory = mkdtempSync(join(tmpdir(), "reqcoon-local-cockpit-access-"))
  writeRecordsAccessFile(accessDirectory, {
    clientId: "developer",
    token: makeRecordsToken(),
    passwordHash: hashRecordsPassword(COCKPIT_PASSWORD),
  })
  const server = await startCockpitServer({
    workspaceRoot,
    port: 0,
    accessDirectory,
    env: {
      HOME: cleanHome,
      XDG_CONFIG_HOME: join(cleanHome, ".config"),
      XDG_CACHE_HOME: join(cleanHome, ".cache"),
      XDG_STATE_HOME: join(cleanHome, ".local", "state"),
    },
  })
  return {
    url: server.url,
    csrfToken: server.token,
    login: async () => {
      const answer = await fetch(`${server.url}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": server.token },
        body: JSON.stringify({ user: "developer", password: COCKPIT_PASSWORD }),
      })
      const cookie = (answer.headers.get("set-cookie") ?? "").split(";")[0] ?? ""
      if (cookie === "") throw new Error("the login of the developer did not give a session")
      return cookie
    },
    close: async () => {
      await server.close()
      rmSync(cleanHome, { recursive: true, force: true })
      rmSync(accessDirectory, { recursive: true, force: true })
    },
  }
}
