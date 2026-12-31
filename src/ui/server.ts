import { randomBytes } from "node:crypto"
import type { AddressInfo } from "node:net"
import { evaluateWorkspace, type EvaluateWorkspaceOptions } from "../core/report.js"
import { buildRequirementsMapLayer } from "../core/requirements-map-layer.js"
import { buildWorkflowMapLayer } from "../core/workflow-map.js"
import { loadRattorneyOngoing } from "../core/rattorney-bridge.js"
import { shownSystemVersions } from "../core/shown-versions.js"
import { addShownVersions } from "../records/needed-records.js"
import { RECORDS_SERVICE_URL_ENV, readRecordsAs, recordsConnection } from "../records/records-connection.js"
import { recordsAccessDirectory } from "../records/access-config.js"
import { createRequestServer } from "../logging/http-request.js"
import { ROUTE_SRQ_MAP, srqsForRoute } from "../reqflect-map.js"
import { handleAlignmentReview } from "./alignment-review-endpoint.js"
import { loadCockpitDeveloperAccess } from "./cockpit-access.js"
import { createReqcoonCockpitDiscovery } from "./cockpit-links.js"
import { readSelfHostedFont } from "./fonts.js"
import { readJson, sendJson, sendWriteError } from "./http-json.js"
import { CockpitLogin, cockpitSessionIdFromCookie } from "./login.js"
import { handleCockpitLogin, handleCockpitLogout } from "./login-endpoint.js"
import { handleMapRouteRequest } from "./map-routes.js"
import type { TracehoundCliResult } from "./map-siblings.js"
import type { LayerSnapshot } from "@cmoniq/cmoniq-map"
import { renderCockpitHtml } from "./page.js"
import { buildBrandLockupSvg } from "./page/brand-marks.js"
import { handleProposalDecision } from "./proposal-endpoint.js"
import { proposalReplayGuard } from "./proposal-guard.js"
import { proposalViewsOfWorkspace } from "./proposal-view.js"
import { createCockpitRecordsCache } from "./records-cache.js"
import { createReqflectMount } from "./reqflect-mount.js"
import { handleRequirementReview } from "./requirement-review-endpoint.js"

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
  /** Optional environment for reading `cmoniq-tools.json` during live cockpit discovery. */
  readonly env?: NodeJS.ProcessEnv
  /** Optional custom fetch used when probing sibling cockpits on `GET /api/cockpits`. */
  readonly probeFetch?: typeof fetch
  /** Optional custom fetch used when proxying sibling map layers (`Health`, `Activity`). */
  readonly mapLayerFetch?: typeof fetch
  /** Optional injectable Health layer provider for `GET /api/map/layers/health`. */
  readonly getHealthLayer?: (forceRefresh: boolean) => Promise<LayerSnapshot>
  /** Optional injectable Activity layer provider for `GET /api/map/layers/activity`. */
  readonly getActivityLayer?: (forceRefresh: boolean) => Promise<LayerSnapshot>
  /** Optional injectable CLI runner for `tracehound map-layer --json` fallback. */
  readonly runTracehoundCli?: (args: readonly string[], timeoutMs: number, env: NodeJS.ProcessEnv) => Promise<TracehoundCliResult>
  /** Optional timeout budget (ms) for sibling map layer proxies. */
  readonly mapLayerTimeoutMs?: number
}

export interface RunningCockpitServer {
  readonly url: string
  readonly port: number
  readonly token: string
  readonly closed: Promise<void>
  close(): Promise<void>
}

export async function startCockpitServer(options: StartCockpitServerOptions): Promise<RunningCockpitServer> {
  const host = options.host ?? "127.0.0.1"
  const port = options.port ?? 0
  const env = options.env ?? process.env
  const cockpitDiscovery = createReqcoonCockpitDiscovery(env, options.probeFetch)
  const csrfToken = randomBytes(24).toString("hex")
  const accessDirectory = options.accessDirectory ?? recordsAccessDirectory()
  // The way to the service of the records. Without it the Cockpit has no records to
  // show and no way to record a review: the records are unavailable, not empty.
  //
  // The Cockpit may open without a login: then it shows the requirements and the links
  // of the workspace, and the records stay away.
  const endpoint =
    options.recordsEndpoint !== undefined ? options.recordsEndpoint : env[RECORDS_SERVICE_URL_ENV]
  const developer = loadCockpitDeveloperAccess(accessDirectory)
  const login = new CockpitLogin({ passwordHash: developer?.passwordHash })

  // The way to the records of the developer: the service of the records when one is
  // configured, the local store of the workspace when none is.
  const recordsWay = {
    ...(endpoint !== undefined ? { endpoint } : {}),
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

  // The records of the service. While the service is away the local cache answers, so
  // that the reviews of the last visit are still there. The guard of the replay holds a
  // queued decision back when the facts of its proposal have changed since it was made.
  const readRecords = async () =>
    readRecordsAs("developer", {
      ...recordsWay,
      directory: accessDirectory,
      workspaceRoot: options.workspaceRoot,
      env,
      guard: proposalReplayGuard(options.workspaceRoot),
    })

  const recordsCache = createCockpitRecordsCache({
    ...(endpoint !== undefined ? { endpoint } : {}),
    workspaceRoot: options.workspaceRoot,
    env,
    readRecords,
    addVersions: async (records, shown) =>
      await addShownVersions(
        () => recordsConnection("developer", { ...recordsWay, directory: accessDirectory }),
        records,
        shown,
      ),
  })

  // The report of the workspace and the proposals of its systems: the two travel
  // together, because the state of a proposal is the comparison of its facts with the
  // text of the workspace today.
  const buildState = async (withRecords = false, evalOptions?: EvaluateWorkspaceOptions) => {
    const rattorney = await loadRattorneyOngoing(options.workspaceRoot)
    const read = withRecords ? await recordsCache.read(false, shownSystemVersions(options.workspaceRoot, evalOptions)) : undefined
    const records = read?.available ? read : undefined
    const report = evaluateWorkspace(
      options.workspaceRoot,
      options.manifestPaths,
      rattorney,
      records,
      evalOptions,
    )
    const proposals = proposalViewsOfWorkspace(report, records, options.workspaceRoot)
    return { report, proposals }
  }

  const buildReport = async (withRecords = false, evalOptions?: EvaluateWorkspaceOptions) =>
    (await buildState(withRecords, evalOptions)).report

  const buildLightweightReport = async (
    withRecords: boolean,
    forceRefresh: boolean,
    evalOptions?: EvaluateWorkspaceOptions,
  ) => {
    const read = withRecords ? await recordsCache.read(forceRefresh, shownSystemVersions(options.workspaceRoot, evalOptions)) : undefined
    const records = read?.available ? read : undefined
    return evaluateWorkspace(options.workspaceRoot, options.manifestPaths, undefined, records, {
      ...evalOptions,
      lightweight: true,
    })
  }

  const server = createRequestServer(async (req, res) => {
    const method = req.method ?? "GET"
    const parsedUrl = new URL(req.url ?? "/", "http://127.0.0.1")
    const urlPath = parsedUrl.pathname
    const versionParam = parsedUrl.searchParams.get("systemVersion")?.trim() || undefined
    const projectParam = parsedUrl.searchParams.get("project")?.trim() || undefined
    const evalOptions: EvaluateWorkspaceOptions | undefined =
      versionParam !== undefined
        ? projectParam !== undefined
          ? { selectedVersions: { [projectParam]: versionParam } }
          : { selectedVersion: versionParam }
        : undefined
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

    if (method === "GET" && urlPath.startsWith("/fonts/")) {
      const fontName = urlPath.slice("/fonts/".length)
      const bytes = readSelfHostedFont(fontName)
      if (bytes) {
        res.writeHead(200, {
          "Content-Type": "font/woff2",
          "Cache-Control": "public, max-age=31536000, immutable",
        })
        res.end(bytes)
        return
      }
      sendJson(res, 404, { ok: false, error: "Font not found" })
      return
    }

    if (method === "GET" && urlPath === "/api/cockpits") {
      const query = new URL(req.url ?? "/api/cockpits", "http://127.0.0.1").searchParams
      const forceRefresh = query.get("refresh") === "1"
      const live = await cockpitDiscovery.discover(forceRefresh)
      sendJson(res, 200, { available: live.available, checkedAt: live.checkedAt })
      return
    }

    const brandLockupMatch =
      method === "GET" ? /^\/brands\/lockup-([a-z0-9-]+)-(dark|light)\.svg$/.exec(urlPath) : null
    if (brandLockupMatch) {
      const svg = buildBrandLockupSvg(brandLockupMatch[1]!, brandLockupMatch[2] as "dark" | "light")
      if (svg) {
        res.writeHead(200, {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store",
        })
        res.end(svg)
        return
      }
      sendJson(res, 404, { ok: false, error: "Brand lockup not found" })
      return
    }

    if (method === "GET" && (urlPath === "/" || urlPath === "/login")) {
      const state = await buildState(Boolean(session), evalOptions)
      const page = renderCockpitHtml(state.report, {
        liveMode: true,
        csrfToken,
        proposals: state.proposals,
        auth: {
          enabled: login.enabled || urlPath === "/login",
          loggedIn: Boolean(session),
          openDialogOnBoot: urlPath === "/login" && !session,
        },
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

    if (method === "GET" && urlPath === "/api/report") {
      sendJson(res, 200, await buildReport(Boolean(session), evalOptions), reqflect.headers(urlPath))
      return
    }

    const mapWithRecords = login.enabled ? Boolean(session) : true
    if (
      handleMapRouteRequest(req, res, parsedUrl, {
        workspaceRoot: options.workspaceRoot,
        ...(options.manifestPaths ? { manifestPaths: options.manifestPaths } : {}),
        env,
        getRequirementsLayer: async (forceRefresh, reqcoonUiUrl) => {
          const rep = await buildLightweightReport(mapWithRecords, forceRefresh, evalOptions)
          return buildRequirementsMapLayer(rep, reqcoonUiUrl ? { reqcoonUiUrl } : {})
        },
        getWorkflowsLayer: async (forceRefresh, reqcoonUiUrl) => {
          const rep = await buildLightweightReport(mapWithRecords, forceRefresh, evalOptions)
          return buildWorkflowMapLayer(rep, reqcoonUiUrl ? { reqcoonUiUrl } : {})
        },
        ...(options.getHealthLayer ? { getHealthLayer: options.getHealthLayer } : {}),
        ...(options.getActivityLayer ? { getActivityLayer: options.getActivityLayer } : {}),
        ...(options.mapLayerFetch ? { fetchImpl: options.mapLayerFetch } : {}),
        ...(options.runTracehoundCli ? { runTracehoundCli: options.runTracehoundCli } : {}),
        ...(options.mapLayerTimeoutMs !== undefined ? { layerTimeoutMs: options.mapLayerTimeoutMs } : {}),
      })
    ) {
      return
    }

    // The report and the proposals together: the page needs both to show a proposal next
    // to the requirement it changes.
    if (method === "GET" && urlPath === "/api/state") {
      sendJson(res, 200, await buildState(Boolean(session), evalOptions))
      return
    }

    if (method === "POST") {
      if (req.headers["x-csrf-token"] !== csrfToken) {
        sendJson(res, 403, { ok: false, error: "Invalid CSRF token." })
        return
      }

      if (urlPath === "/login") {
        await handleCockpitLogin(req, res, login)
        return
      }

      if (urlPath === "/logout") {
        handleCockpitLogout(req, res, login)
        return
      }

      // Only the developer that is logged in may record reviews or proposal decisions.
      if (
        urlPath === "/api/review" ||
        urlPath === "/api/requirement-review" ||
        urlPath === "/api/proposal-decision"
      ) {
        if (!session) {
          sendJson(res, 401, { ok: false, error: "The developer must be logged in at /login." })
          return
        }
        try {
          const body = await readJson(req)
          recordsCache.invalidate()
          const answer =
            urlPath === "/api/review"
              ? await handleAlignmentReview(body, {
                  workspaceRoot: options.workspaceRoot,
                  accessDirectory,
                  records: recordsWay,
                  buildReport,
                })
              : urlPath === "/api/requirement-review"
                ? await handleRequirementReview(body, {
                    workspaceRoot: options.workspaceRoot,
                    records: recordsWay,
                    buildReport,
                  })
                : await handleProposalDecision(body, {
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

  const closed = new Promise<void>((resolve) =>
    server.once("close", () => {
      recordsCache.close()
      resolve()
    }),
  )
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
    close: () =>
      new Promise<void>((resolve) => {
        recordsCache.close()
        server.close(() => resolve())
      }),
  }
}
