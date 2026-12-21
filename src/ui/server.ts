import { randomBytes } from "node:crypto"
import type { IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import { loadSystemManifest } from "../core/manifest.js"
import { evaluateWorkspace } from "../core/report.js"
import { loadRattorneyOngoing } from "../core/rattorney-bridge.js"
import type { EvaluatedSrqNode } from "../core/types.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "../records/model.js"
import type { RecordsHumanAlignmentReviewRecord } from "../records/review-model.js"
import {
  RECORDS_SERVICE_URL_ENV,
  readRecordsAs,
  writeRecordsRecord,
} from "../records/records-connection.js"
import { assertSwitchWindowClosed, switchWindowPath } from "../records/switch-window.js"
import { renderCockpitHtml } from "./page.js"
import {
  CockpitLogin,
  cockpitClearedSessionCookie,
  cockpitSessionCookie,
  cockpitSessionIdFromCookie,
  renderCockpitLoginPage,
} from "./login.js"
import { recordsAccessDirectory } from "../records/access-config.js"
import { loadCockpitDeveloperAccess } from "./cockpit-access.js"
import { findReviewableRequirements } from "./review-rules.js"
import { parseReviewRequest } from "./review-request.js"
import { handleRequirementReview } from "./requirement-review-endpoint.js"
import { handleProposalDecision } from "./proposal-endpoint.js"
import { proposalReplayGuard } from "./proposal-guard.js"
import { proposalViewsOfWorkspace } from "./proposal-view.js"
import { readJson, sendJson, sendWriteError } from "./http-json.js"
import { createRequestServer } from "../logging/http-request.js"
import { createReqflectMount } from "./reqflect-mount.js"
import { ROUTE_SRQ_MAP, srqsForRoute } from "../reqflect-map.js"

export interface StartCockpitServerOptions {
  readonly workspaceRoot: string
  readonly manifestPaths?: readonly string[]
  readonly port?: number
  readonly host?: string
  /**
   * Where the accesses of the clients live.
   *
   * The directory holds the hash of the password of the developer. Without it the
   * Cockpit has no login and writes reviews as it did before — the login is a part of
   * the switch of task 4, not a part of the records service.
   */
  readonly accessDirectory?: string
  /**
   * Where the service of the records listens.
   *
   * Without it the environment is asked. The Cockpit reads the records and writes the
   * reviews through it; without a service the records are unavailable and a review is
   * refused.
   */
  readonly recordsEndpoint?: string
  /**
   * Where the module of reqflect is.
   *
   * Reqcoon does not need reqflect: without it the Cockpit is the Cockpit of today.
   * The path is the way to name reqflect in a test or in a checkout where the sibling
   * package is not built.
   */
  readonly reqflectModule?: string
}

export interface RunningCockpitServer {
  readonly url: string
  readonly port: number
  readonly token: string
  readonly closed: Promise<void>
  close(): Promise<void>
}

/**
 * The address of the client that the server sees.
 *
 * The lockout of the wrong logins counts this address. A header cannot change it: a
 * proxy in front of the Cockpit is one client for the lockout, and a visitor that
 * writes a header chooses nothing.
 */
function clientAddress(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? "unknown"
}

export async function startCockpitServer(options: StartCockpitServerOptions): Promise<RunningCockpitServer> {
  const host = options.host ?? "127.0.0.1"
  const port = options.port ?? 0
  const csrfToken = randomBytes(24).toString("hex")
  const accessDirectory = options.accessDirectory ?? recordsAccessDirectory()
  // The way to the service of the records. Without it the Cockpit has no records to
  // show and no way to record a review: the records are unavailable, not empty.
  //
  // The Cockpit may open without a login: then it shows the requirements and the links
  // of the workspace, and the records stay away.
  const endpoint = options.recordsEndpoint ?? process.env[RECORDS_SERVICE_URL_ENV]
  const developer = loadCockpitDeveloperAccess(accessDirectory)
  const login = new CockpitLogin({ passwordHash: developer?.passwordHash })

  // The way to the records of the developer: the service of the records when one is
  // configured, the local store of the workspace when none is.
  const recordsWay = {
    ...(endpoint ? { endpoint } : {}),
    ...(developer ? { access: developer.token } : {}),
  }

  // The pilot of reqflect: the routes under its own prefix and the chips in the zones
  // of the page. A Cockpit without reqflect answers them the way it answered them
  // before: not at all, and the page carries no trace of them (SRQ-RFL-003).
  const reqflect = await createReqflectMount({
    workspaceRoot: options.workspaceRoot,
    accessDirectory,
    routeSrqs: ROUTE_SRQ_MAP,
    ...(options.reqflectModule ? { modulePath: options.reqflectModule } : {}),
  })

  // The ongoing work of `rattorney` is read from its service with the read-only access.
  // A service that cannot be read leaves the work unavailable — the Cockpit never
  // depends on it.
  //
  // The records are shown to the developer that is logged in and to nobody else: an
  // open page of the Cockpit shows the requirements and the links of the workspace.
  // The records of the service. While the service is away the local cache answers, so
  // that the reviews of the last visit are still there. The guard of the replay holds a
  // queued decision back when the facts of its proposal have changed since it was made.
  const readRecords = async () =>
    readRecordsAs("developer", {
      ...recordsWay,
      directory: accessDirectory,
      workspaceRoot: options.workspaceRoot,
      guard: proposalReplayGuard(options.workspaceRoot),
    })

  // The report of the workspace and the proposals of its systems: the two travel
  // together, because the state of a proposal is the comparison of its facts with the
  // text of the workspace today.
  const buildState = async (withRecords = false) => {
    const rattorney = await loadRattorneyOngoing(options.workspaceRoot)
    const read = withRecords ? await readRecords() : undefined
    const records = read?.available ? read : undefined
    const report = evaluateWorkspace(options.workspaceRoot, options.manifestPaths, rattorney, records)
    const proposals = proposalViewsOfWorkspace(report, records, options.workspaceRoot)
    return { report, proposals }
  }

  const buildReport = async (withRecords = false) => (await buildState(withRecords)).report

  const server = createRequestServer(async (req, res) => {
    const method = req.method ?? "GET"
    const urlPath = (req.url ?? "/").split("?")[0]
    const session = login.session(cockpitSessionIdFromCookie(req.headers.cookie))

    // The routes of reqflect live under their own prefix, and the Cockpit hands them
    // over. The feedback needs the login of the developer: the cookie of the session is
    // `SameSite=Strict`, so a request of another site carries no session at all — the
    // login is the guard against it (SRQ-RFL-006).
    if (reqflect.owns(urlPath)) {
      const answer = await reqflect.answer(req, method, urlPath, Boolean(session))
      if (answer) {
        res.writeHead(answer.status, { ...answer.headers })
        res.end(answer.body)
        return
      }
    }

    // The health of the service answers without reading the workspace: a probe of a
    // container must not fail because the report of a big workspace is slow to build.
    if (method === "GET" && urlPath === "/healthz") {
      sendJson(res, 200, { ok: true, service: "reqcoon" }, reqflect.headers(urlPath))
      return
    }

    if (method === "GET" && urlPath === "/") {
      const state = await buildState(Boolean(session))
      const page = renderCockpitHtml(state.report, {
        liveMode: true,
        csrfToken,
        proposals: state.proposals,
        ...(reqflect.available ? { reqflect: { zones: reqflect.zones } } : {}),
      })
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        ...reqflect.headers(urlPath),
      })
      res.end(reqflect.available ? reqflect.inject(page, srqsForRoute(urlPath)) : page)
      return
    }

    if (method === "GET" && urlPath === "/login") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
      res.end(renderCockpitLoginPage({ csrfToken, ...(session ? { loggedIn: true } : {}) }))
      return
    }

    if (method === "GET" && urlPath === "/api/report") {
      sendJson(res, 200, await buildReport(Boolean(session)), reqflect.headers(urlPath))
      return
    }

    // The report and the proposals together: the page needs both to show a proposal next
    // to the requirement it changes.
    if (method === "GET" && urlPath === "/api/state") {
      sendJson(res, 200, await buildState(Boolean(session)))
      return
    }

    if (method === "POST") {
      if (req.headers["x-csrf-token"] !== csrfToken) {
        sendJson(res, 403, { ok: false, error: "Invalid CSRF token." })
        return
      }

      if (urlPath === "/login") {
        const body = (await readJson(req)) as { user?: unknown; password?: unknown }
        const attempt = body.password
        const outcome = login.login(
          typeof body.user === "string" ? body.user : "",
          typeof attempt === "string" ? attempt : "",
          clientAddress(req),
        )
        if (!outcome.ok) {
          const error =
            outcome.reason === "locked"
              ? "Too many wrong logins. Try again later."
              : outcome.reason === "no-credential"
                ? "The Cockpit has no login configured."
                : "Wrong name or password."
          sendJson(res, outcome.reason === "locked" ? 429 : 401, { ok: false, error })
          return
        }
        const ttl = Math.max(1, Math.floor(login.sessionTtlMs / 1000))
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Set-Cookie": cockpitSessionCookie(outcome.session, ttl),
        })
        res.end(JSON.stringify({ ok: true, clientId: outcome.session.clientId }))
        return
      }

      if (urlPath === "/logout") {
        login.logout(cockpitSessionIdFromCookie(req.headers.cookie))
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Set-Cookie": cockpitClearedSessionCookie(),
        })
        res.end(JSON.stringify({ ok: true }))
        return
      }

      // The review is the one thing a human does in the Cockpit, and it goes into the
      // service of the records — never into a file.
      if (urlPath === "/api/review") {
        // Only the developer that is logged in may record a review: the review is the one
        // thing a human does in the Cockpit. Without a login the Cockpit shows the
        // requirements and the links of the workspace and changes nothing.
        if (!session) {
          sendJson(res, 401, { ok: false, error: "The developer must be logged in at /login." })
          return
        }
        try {
          const parsed = parseReviewRequest(await readJson(req))
          if (!parsed.ok) {
            sendJson(res, 400, { ok: false, error: parsed.error })
            return
          }
          const request = parsed.value

          const current = await buildReport(Boolean(session))
          const sys = current.systems.find((s) => s.id === request.systemId)
          if (!sys) {
            sendJson(res, 404, { ok: false, error: `Unknown system "${request.systemId}"` })
            return
          }

          const byId = new Map(sys.srqs.map((s) => [s.id, s]))
          let targets: readonly EvaluatedSrqNode[]
          if (request.srqIds) {
            const unknown = request.srqIds.filter((id) => !byId.has(id))
            if (unknown.length > 0) {
              sendJson(res, 400, { ok: false, error: `Unknown requirement ids: ${unknown.join(", ")}`, unknownSrqIds: unknown })
              return
            }
            // The decision of the developer is recorded as it is: the evidence against it
            // stays visible next to the review, it never refuses the review.
            targets = request.srqIds.map((id) => byId.get(id)!)
          } else {
            // Without an explicit selection a fulfilment covers every requirement the
            // evidence does not speak against; a violation may be recorded for any
            // requirement.
            targets = request.status === "fulfilled" ? findReviewableRequirements(sys.srqs, sys.findings) : sys.srqs
          }

          const now = new Date().toISOString()
          const records: RecordsHumanAlignmentReviewRecord[] = targets.map((s) => {
            const content = {
              schemaVersion: RECORDS_SCHEMA_VERSION,
              kind: "human-alignment-review" as const,
              system: sys.id,
              srq: s.id,
              status: request.status,
              reviewedAt: now,
              reviewer: "simon",
              ...(request.note ? { note: request.note } : {}),
              srqHash: s.srqHash,
              implHash: s.implHash,
              testHash: s.testHash,
              docHash: s.docHash,
            }
            return { id: expectedRecordId(content), ...content }
          })
          let queued = 0
          for (const record of records) {
            assertSwitchWindowClosed(switchWindowPath())
            // The review goes into the service of the records when one is configured, and
            // into the local store of the workspace when none is.
            const result = await writeRecordsRecord("developer", record, {
              ...recordsWay,
              directory: accessDirectory,
              workspaceRoot: options.workspaceRoot,
            })
            if (result.outcome === "queued") queued++
          }
          sendJson(res, 200, {
            ok: true,
            count: records.length,
            queued,
            report: await buildReport(Boolean(session)),
          })
        } catch (err) {
          sendWriteError(res, err)
        }
        return
      }

      // The requirement review is the second thing a human does in the Cockpit: it says
      // whether the requirement itself is good, while the alignment review says whether
      // the product fulfils it. Neither one refuses the other (SRQ-REQ-070).
      if (urlPath === "/api/requirement-review") {
        // Only the developer that is logged in may record a review.
        if (!session) {
          sendJson(res, 401, { ok: false, error: "The developer must be logged in at /login." })
          return
        }
        try {
          const answer = await handleRequirementReview(await readJson(req), {
            workspaceRoot: options.workspaceRoot,
            records: recordsWay,
            buildReport,
          })
          sendJson(res, answer.status, answer.payload)
        } catch (err) {
          sendWriteError(res, err)
        }
        return
      }

      // A proposal is decided by the developer alone: the decision goes into the service
      // of the records, or into the local outbox when the service is away (SRQ-REQ-078).
      if (urlPath === "/api/proposal-decision") {
        if (!session) {
          sendJson(res, 401, { ok: false, error: "The developer must be logged in at /login." })
          return
        }
        try {
          const answer = await handleProposalDecision(await readJson(req), {
            workspaceRoot: options.workspaceRoot,
            records: recordsWay,
            buildState,
          })
          sendJson(res, answer.status, answer.payload)
        } catch (err) {
          sendWriteError(res, err)
        }
        return
      }
    }

    sendJson(res, 404, { ok: false, error: "Not found" })
  })

  const closed = new Promise<void>((resolve) => server.once("close", () => resolve()))
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, host, () => resolve())
  })

  const addr = server.address() as AddressInfo
  return {
    url: `http://${host}:${addr.port}`,
    port: addr.port,
    token: csrfToken,
    closed,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
