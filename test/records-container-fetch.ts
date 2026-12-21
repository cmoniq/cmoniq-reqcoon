import { execFileSync } from "node:child_process"

/**
 * The HTTP transport of the database tests: the request travels into the container.
 *
 * The database of the tests lives on an internal network without access to the outside,
 * and docker publishes no port of such a network. The request therefore goes over the
 * channel of docker into the container and from there over the internal network to the
 * database. The container keeps its own credentials, so the transport never carries them.
 */

/** The script that makes the request inside the container. */
const REQUEST_SCRIPT = [
  'method="$1"',
  'url="$2"',
  "shift 2",
  'exec curl --silent --show-error --include --request "$method" --url "$url" --user "$COUCHDB_USER:$COUCHDB_PASSWORD" "$@"',
].join("; ")

/** How long a call into the container may take before it is given up on. */
const CALL_TIMEOUT_MS = 15_000

/** How a call to the docker command line is made. */
export type ContainerFetchRunner = (args: readonly string[], input?: string) => string

/** The runner the transport uses when the test does not bring its own. */
const defaultRunner: ContainerFetchRunner = (args, input) =>
  execFileSync("docker", [...args], {
    encoding: "utf8",
    input: input ?? "",
    stdio: ["pipe", "pipe", "pipe"],
    timeout: CALL_TIMEOUT_MS,
  })

/**
 * Read the answer of curl into a response.
 *
 * The answer carries the status line, the headers and the body of the database; the
 * first empty line ends the header, and the body is what follows it.
 */
function parseResponse(raw: string): Response {
  const separator = raw.indexOf("\r\n\r\n")
  if (separator < 0) throw new Error("the answer of the database had no header")
  const lines = raw.slice(0, separator).split("\r\n")
  const status = Number((lines[0] ?? "").split(" ")[1])
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    throw new Error("the answer of the database had no status")
  }
  const headers = new Headers()
  for (const line of lines.slice(1)) {
    const separatorIndex = line.indexOf(":")
    if (separatorIndex > 0) {
      headers.append(line.slice(0, separatorIndex).trim(), line.slice(separatorIndex + 1).trim())
    }
  }
  const body = raw.slice(separator + 4)
  const withoutBody = status === 204 || status === 205 || status === 304
  return new Response(withoutBody ? null : body, { status, headers })
}

/**
 * The transport that reaches the database inside the container.
 *
 * The access of the container is in its own environment, so the header of the request is
 * dropped: the request runs with the credentials of the container and never with the ones
 * of the caller.
 */
export function containerFetch(
  container: string,
  runner: ContainerFetchRunner = defaultRunner,
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers)
    headers.delete("authorization")
    const args = ["exec", "-i", container, "sh", "-c", REQUEST_SCRIPT, "sh", init?.method ?? "GET", String(input)]
    for (const [name, value] of headers) args.push("--header", `${name}: ${value}`)
    const body = typeof init?.body === "string" ? init.body : undefined
    if (body !== undefined) args.push("--data-binary", "@-")
    return parseResponse(runner(args, body))
  }
}
