import { appendFileSync } from "node:fs"

/**
 * The stub of reqflect for the tests of the Cockpit.
 *
 * The Cockpit does not depend on reqflect; the tests need one that speaks the same
 * language. The stub answers the three routes of reqflect and writes down what it
 * received, so that the test can see what the Cockpit handed over.
 */

/** The header that names the requirements of a route. */
export const SRQS_HEADER = "X-Reqflect-Srqs"

/** The environment variable that names the file the stub writes down. */
export const FAKE_LOG_ENV = "REQFLECT_FAKE_LOG"

interface FakeRequest {
  readonly method: string
  readonly path: string
  readonly headers?: Readonly<Record<string, string | string[] | undefined>>
  readonly body?: string
}

interface FakeResponse {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
}

/** The handler of the routes of the stub. */
export function createReqflectHandler(options?: {
  readonly root?: string
  readonly routeSrqs?: Readonly<Record<string, readonly string[]>>
}): (request: FakeRequest) => Promise<FakeResponse | undefined> {
  const routeSrqs = options?.routeSrqs ?? {}
  return async (request) => {
    const method = request.method.toUpperCase()
    const path = request.path.split("?")[0]
    const route = path.startsWith("/reqflect") ? path.slice("/reqflect".length) : path

    if (method === "GET" && route === "/overlay.js") {
      return answer(200, { "content-type": "application/javascript; charset=utf-8" }, overlayScript(), [])
    }

    const srq = /^\/srq\/([^/]+)$/.exec(route)
    if (method === "GET" && srq) {
      const id = decodeURIComponent(srq[1])
      const info = {
        id,
        project: "reqcoon",
        kind: "SRQ",
        serves: [],
        chain: { prqs: [], epics: [], ucs: [], srqs: [] },
      }
      return answer(200, { "content-type": "application/json; charset=utf-8" }, JSON.stringify(info), [id])
    }

    if (method === "POST" && route === "/feedback") {
      writeDown(request.body ?? "")
      const target = targetOf(request.body ?? "")
      return answer(
        200,
        { "content-type": "application/json; charset=utf-8" },
        JSON.stringify({ outcome: "queued", kind: "human-requirement-review", target }),
        target ? [target] : [],
      )
    }

    const srqs = routeSrqs[path] ?? []
    return answer(
      404,
      { "content-type": "application/json; charset=utf-8" },
      JSON.stringify({ outcome: "refused", reason: `there is no route of reqflect for ${method} ${path}.` }),
      srqs,
    )
  }
}

/** Put the script of the overlay into a page of HTML. */
export function injectOverlayScript(html: string, srqs: readonly string[] = []): string {
  const declared = JSON.stringify(srqs).replace(/"/g, "&quot;")
  const tag = `<script src="/reqflect/overlay.js" data-reqflect-srqs="${declared}" defer></script>`
  if (html.includes("</body>")) return html.replace("</body>", `${tag}\n</body>`)
  return `${html}\n${tag}`
}

/** The script of the overlay. */
export function overlayScript(): string {
  return 'customElements.define("reqflect-srq", class extends HTMLElement { connectedCallback() { this.dataset.reqflect = this.getAttribute("ref") || "" } })\n'
}

/** The answer of the stub, with the header that names the requirements. */
function answer(
  status: number,
  headers: Record<string, string>,
  body: string,
  srqs: readonly string[],
): FakeResponse {
  return { status, headers: { ...headers, [SRQS_HEADER]: JSON.stringify(srqs) }, body }
}

/** The target of a piece of feedback. */
function targetOf(body: string): string {
  try {
    const parsed = JSON.parse(body) as { target?: unknown }
    return typeof parsed.target === "string" ? parsed.target : ""
  } catch {
    return ""
  }
}

/** Write down what the stub received, when the test asks for it. */
function writeDown(body: string): void {
  const target = process.env[FAKE_LOG_ENV]
  if (!target) return
  appendFileSync(target, `${body}\n`)
}
