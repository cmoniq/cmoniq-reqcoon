import { loadRecordsAccessDirectory, recordsAccessDirectory, RECORDS_ACCESS_DIRECTORY_ENV } from "./access-config.js"
import { CouchdbRecordsStore } from "./couchdb-store.js"
import { startRecordsHttpService } from "./http-service.js"
import { RecordsService } from "./service.js"

/**
 * The service of the records, served as a process.
 *
 * The service is the only one that talks to the database: the process holds the login
 * of the database and gives nothing of it away. The clients reach the service with
 * their own access, and the service decides what each of them may do.
 *
 * The service refuses to start without a login for the database and without the access
 * directory: a service that starts without them would answer everybody the same.
 */

/** The error of a service that cannot start. */
export class RecordsServeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RecordsServeError"
  }
}

/** The settings of the service that is served. */
interface ServeRecordsOptions {
  /** The address to listen on. */
  readonly host?: string
  /** The port to listen on. */
  readonly port?: number
  /** Where the database of the records lives. */
  readonly endpoint?: string
  /** The user of the database. */
  readonly username?: string
  /** The password of the database. */
  readonly couchdbPassword?: string
  /** The database of the records. */
  readonly database?: string
  /** The directory the accesses of the clients live in. */
  readonly accessDirectory?: string
  /** The environment that names the settings. */
  readonly env?: NodeJS.ProcessEnv
}

/** The handle of a served service. */
interface ServeRecordsHandle {
  /** Where the service listens. */
  readonly url: string
  /** The port the service listens on. */
  readonly port: number
  /** Stop the service. */
  close(): Promise<void>
}

/** The port the service listens on when nothing else is named. */
const DEFAULT_RECORDS_PORT = 4180

/**
 * Start the service of the records.
 *
 * The database is created when it is not there yet, so that a fresh stack comes up with
 * an empty database of its own. The accesses of the clients are read before the service
 * answers anything: a service without accesses is a service that knows nobody.
 */
export async function serveRecords(options: ServeRecordsOptions = {}): Promise<ServeRecordsHandle> {
  const env = options.env ?? process.env
  const host = options.host ?? env.REQCOON_RECORDS_HOST ?? "127.0.0.1"
  const port = Number(options.port ?? env.REQCOON_RECORDS_PORT ?? DEFAULT_RECORDS_PORT)
  const endpoint =
    options.endpoint ?? env.REQCOON_RECORDS_COUCHDB_ENDPOINT ?? "http://127.0.0.1:5984"
  const username = options.username ?? env.REQCOON_RECORDS_COUCHDB_USER
  const couchdbPassword = options.couchdbPassword ?? env.REQCOON_RECORDS_COUCHDB_PASSWORD
  const database = options.database ?? env.REQCOON_RECORDS_DATABASE
  const directory =
    options.accessDirectory ?? env[RECORDS_ACCESS_DIRECTORY_ENV] ?? recordsAccessDirectory()

  if (!username || !couchdbPassword) {
    throw new RecordsServeError(
      "the service needs the login of its own database: REQCOON_RECORDS_COUCHDB_USER and REQCOON_RECORDS_COUCHDB_PASSWORD",
    )
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RecordsServeError(`the port ${port} is not a port`)
  }

  const accesses = loadRecordsAccessDirectory(directory)
  const store = new CouchdbRecordsStore({
    endpoint,
    username,
    couchdbPassword,
    ...(database ? { database } : {}),
  })
  await store.init()
  const service = new RecordsService({ store })
  const handle = await startRecordsHttpService({ service, accesses, host, port })
  // The list takes seconds to read. A client that asks for it reads it again when this fails,
  // and gets the reason then.
  service.prepareVersionList().catch(() => undefined)
  return {
    url: handle.url,
    port: handle.port,
    close: () => handle.close(),
  }
}
