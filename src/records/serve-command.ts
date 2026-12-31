/**
 * The command that serves the service of the records.
 *
 * The command holds the login of the database and gives nothing of it away: the clients
 * reach the service with their own access. The credentials are read from the
 * environment, never from the command line, so that they never show in the process
 * list of the remote server.
 */

import { serveRecords } from "./serve.js"
import { printResult } from "../logging/output.js"

/**
 * Serve the service of the records until the process is asked to stop.
 *
 * The service answers `/health` without an access, and every other call with one. It
 * refuses to start without the login of the database and without the access directory:
 * a service that starts without accesses would answer everybody the same.
 */
export async function runServeCommand(options: {
  readonly host?: string
  readonly port?: number
  readonly endpoint?: string
  readonly accessDirectory?: string
}): Promise<void> {
  const handle = await serveRecords({
    ...(options.host ? { host: options.host } : {}),
    ...(options.port ? { port: options.port } : {}),
    ...(options.endpoint ? { endpoint: options.endpoint } : {}),
    ...(options.accessDirectory ? { accessDirectory: options.accessDirectory } : {}),
  })
  printResult(`the service of the records listens on ${handle.url}`)
  await new Promise<void>((resolve) => {
    const stop = (): void => {
      void handle.close().then(resolve)
    }
    process.once("SIGINT", stop)
    process.once("SIGTERM", stop)
  })
  printResult("the service of the records is closed")
}
