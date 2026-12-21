import type { IncomingMessage } from "node:http"
import { UI_ZONE_SRQ_MAP } from "../reqflect-map.js"
import { loadReqflect, type ReqflectHandler } from "../reqflect-runtime.js"
import { readBody } from "./http-json.js"

/**
 * The mount of reqflect in the Cockpit.
 *
 * The mount owns the routes under the prefix of reqflect and nothing else: the page of
 * the Cockpit stays the page of today when reqflect is not there (SRQ-RFL-003).
 */

const REQFLECT_PREFIX = "/reqflect"

interface ReqflectMountOptions {
  /** The root of the workspace — the sink of reqflect writes into it. */
  readonly workspaceRoot: string
  /** Where the accesses of the clients live — the review needs the access of the developer. */
  readonly accessDirectory?: string
  /** Where the module of reqflect is, when the host knows it. */
  readonly modulePath?: string
  /** The requirements that govern the routes of the host. */
  readonly routeSrqs?: Readonly<Record<string, readonly string[]>>
  /** The environment of the process. */
  readonly env?: Readonly<Record<string, string | undefined>>
}

interface ReqflectAnswer {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
}

interface ReqflectMount {
  /** Whether reqflect is there at all. */
  readonly available: boolean
  /** The name of the header that names the requirements of a route. */
  readonly headerName: string
  /** Whether the path belongs to reqflect. */
  owns(path: string): boolean
  /** The answer of reqflect for a request of the host. */
  answer(
    req: IncomingMessage,
    method: string,
    path: string,
    developer: boolean,
  ): Promise<ReqflectAnswer | undefined>
  /** The zones of the page, with the requirement that governs each of them. */
  readonly zones: Readonly<Record<string, string>>
  /** Put the script of the overlay into a page of HTML. */
  inject(html: string, srqs?: readonly string[]): string
  /** The headers that name the requirements of a route of the host. */
  headers(path: string): Record<string, string>
}

/**
 * The mount of reqflect, when reqflect is there.
 *
 * The zones of the page are the parts of the Cockpit that a requirement is about; they
 * carry the id of that requirement, and the element of reqflect shows the chip of it.
 */
export async function createReqflectMount(options: ReqflectMountOptions): Promise<ReqflectMount> {
  const module = await loadReqflect(options.modulePath)
  if (!module) return absentMount()

  const handler = module.createReqflectHandler({
    root: options.workspaceRoot,
    ...(options.routeSrqs ? { routeSrqs: options.routeSrqs } : {}),
    ...(options.accessDirectory
      ? { env: { ...(options.env ?? {}), REQCOON_RECORDS_ACCESS_DIR: options.accessDirectory } }
      : options.env
        ? { env: options.env }
        : {}),
  })

  return {
    available: true,
    headerName: module.SRQS_HEADER ?? "X-Reqflect-Srqs",
    owns: (path: string) => path === REQFLECT_PREFIX || path.startsWith(`${REQFLECT_PREFIX}/`),
    zones: UI_ZONE_SRQ_MAP,
    inject: (html: string, srqs: readonly string[] = []) => module.injectOverlayScript(html, srqs),
    headers: (path: string) => headersOf(module.SRQS_HEADER ?? "X-Reqflect-Srqs", options.routeSrqs?.[path]),
    answer: async (req: IncomingMessage, method: string, path: string, developer: boolean) =>
      answerOf(handler, req, method, path, developer),
  }
}

/**
 * The mount of a Reqcoon without reqflect.
 *
 * It answers nothing and owns nothing: the routes of reqflect do not exist, and the page
 * of the Cockpit carries no trace of them (SRQ-RFL-003).
 */
function absentMount(): ReqflectMount {
  return {
    available: false,
    headerName: "X-Reqflect-Srqs",
    owns: () => false,
    zones: {},
    inject: (html: string) => html,
    headers: () => ({}),
    answer: async () => undefined,
  }
}

/**
 * The answer of reqflect for a request of the host.
 *
 * The feedback is the one route that needs the developer: a review of a human is
 * recorded in the name of a human, and only the developer may record one
 * (SRQ-RFL-006). The cookie of the session is `SameSite=Strict`, so a request of
 * another site carries no session at all — the login is the guard against it.
 */
async function answerOf(
  handler: ReqflectHandler,
  req: IncomingMessage,
  method: string,
  path: string,
  developer: boolean,
): Promise<ReqflectAnswer | undefined> {
  if (method === "POST" && path === `${REQFLECT_PREFIX}/feedback` && !developer) {
    return {
      status: 401,
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        outcome: "refused",
        reason: "The developer must be logged in to record a review.",
      }),
    }
  }

  const body = method === "POST" ? await readBody(req) : undefined
  const answer = await handler({
    method,
    path,
    headers: req.headers,
    ...(body === undefined ? {} : { body }),
  })
  if (!answer) return undefined
  return { status: answer.status, headers: answer.headers, body: answer.body }
}

/** The headers that name the requirements of a route, as JSON. */
function headersOf(headerName: string, srqs: readonly string[] | undefined): Record<string, string> {
  if (!srqs) return {}
  return { [headerName]: JSON.stringify(srqs) }
}
