import type { IncomingMessage, ServerResponse } from "node:http"
import {
  type CockpitLogin,
  cockpitClearedSessionCookie,
  cockpitSessionCookie,
  cockpitSessionIdFromCookie,
} from "./login.js"
import { readJson, sendJson } from "./http-json.js"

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

/** Handle `POST /login` and issue the `SameSite=Strict` developer session cookie. */
export async function handleCockpitLogin(
  req: IncomingMessage,
  res: ServerResponse,
  login: CockpitLogin,
): Promise<void> {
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
}

/** Handle `POST /logout` and clear the developer session cookie. */
export function handleCockpitLogout(
  req: IncomingMessage,
  res: ServerResponse,
  login: CockpitLogin,
): void {
  login.logout(cockpitSessionIdFromCookie(req.headers.cookie))
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Set-Cookie": cockpitClearedSessionCookie(),
  })
  res.end(JSON.stringify({ ok: true }))
}
