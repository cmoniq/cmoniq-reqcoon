import { randomBytes } from "node:crypto"
import { verifyRecordsPassword } from "../records/access-config.js"
import type { RecordsPassword } from "../records/access.js"
import { buildBrandFaviconDataUri, buildBrandLockupSvg } from "./page/brand-marks.js"

/**
 * The login of the developer in the Cockpit.
 *
 * The Cockpit is the one client that a human uses, so it has a login of its own: a
 * password that is never kept in the code, a session that lives in the memory of the
 * server and dies with it, and a limit for wrong logins so that a password cannot be
 * guessed one try after another.
 */

/** The name of the only user of the Cockpit. */
const COCKPIT_USER = "developer"

/** The cookie that carries the session of the developer. */
const COCKPIT_SESSION_COOKIE = "reqcoon_session"

/** How many wrong logins are allowed before the login of a source is locked. */
const DEFAULT_MAX_FAILURES = 5

/** How long a locked login stays locked. */
const DEFAULT_LOCKOUT_MS = 15 * 60 * 1000

/** How long a session lives. */
const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000

/** One session of the developer. */
interface CockpitSession {
  /** The id of the session — it is in the cookie and nowhere else. */
  readonly id: string
  /** Which client the session is. */
  readonly clientId: "developer"
  /** When the session ends. */
  readonly expiresAt: number
}

/** What a login answers. */
type CockpitLoginOutcome =
  | { readonly ok: true; readonly session: CockpitSession }
  | {
      readonly ok: false
      /** Why the login did not happen — the same for a wrong name and a wrong password. */
      readonly reason: "no-credential" | "wrong" | "locked"
      /** How long the source has to wait, when it is locked. */
      readonly retryAfterMs?: number
    }

/** The settings of the login. */
interface CockpitLoginOptions {
  /** The hash of the password of the developer — without it there is no login at all. */
  readonly passwordHash?: RecordsPassword
  /** How many wrong logins are allowed before the login of a source is locked. */
  readonly maxFailures?: number
  /** How long a locked login stays locked. */
  readonly lockoutMs?: number
  /** How long a session lives. */
  readonly sessionTtlMs?: number
  /** The clock — the test uses its own. */
  readonly now?: () => number
}

/** The wrong logins of one source. */
interface CockpitFailures {
  /** How many wrong logins there were. */
  failures: number
  /** Until when the source is locked. */
  lockedUntil: number
}

/** The login of the developer in the Cockpit. */
export class CockpitLogin {
  private readonly passwordHash?: RecordsPassword
  private readonly maxFailures: number
  private readonly lockoutMs: number
  /** How long a session lives — the cookie of the session carries it. */
  readonly sessionTtlMs: number
  private readonly now: () => number
  private readonly sessions = new Map<string, CockpitSession>()
  private readonly failures = new Map<string, CockpitFailures>()

  constructor(options: CockpitLoginOptions = {}) {
    this.passwordHash = options.passwordHash
    this.maxFailures = options.maxFailures ?? DEFAULT_MAX_FAILURES
    this.lockoutMs = options.lockoutMs ?? DEFAULT_LOCKOUT_MS
    this.sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS
    this.now = options.now ?? (() => Date.now())
  }

  /** Whether a login is possible: without a password there is none. */
  get enabled(): boolean {
    return this.passwordHash !== undefined
  }

  /**
   * Log a user in.
   *
   * A wrong name and a wrong password are the same answer, so that the login does not
   * tell which of the two was wrong. Too many wrong logins from one source lock it for
   * a while; a correct login clears the count of the source.
   */
  login(user: string, attempt: string, remote: string): CockpitLoginOutcome {
    if (this.passwordHash === undefined) return { ok: false, reason: "no-credential" }
    const now = this.now()
    const failures = this.failures.get(remote)
    if (failures && failures.lockedUntil > now) {
      return { ok: false, reason: "locked", retryAfterMs: failures.lockedUntil - now }
    }
    const name = typeof user === "string" ? user.trim() : ""
    if (name !== COCKPIT_USER || !verifyRecordsPassword(attempt, this.passwordHash)) {
      this.countFailure(remote, now)
      return { ok: false, reason: "wrong" }
    }
    this.failures.delete(remote)
    const session: CockpitSession = {
      id: randomBytes(32).toString("hex"),
      clientId: "developer",
      expiresAt: now + this.sessionTtlMs,
    }
    this.sessions.set(session.id, session)
    return { ok: true, session }
  }

  /** The session of an id, when it is one and it has not ended. */
  session(id: string | undefined): CockpitSession | undefined {
    if (typeof id !== "string" || id === "") return undefined
    const session = this.sessions.get(id)
    if (!session) return undefined
    if (session.expiresAt <= this.now()) {
      this.sessions.delete(id)
      return undefined
    }
    return session
  }

  /** End a session. */
  logout(id: string | undefined): void {
    if (typeof id !== "string" || id === "") return
    this.sessions.delete(id)
  }

  /** Count a wrong login and lock the source when there were too many. */
  private countFailure(remote: string, now: number): void {
    const failures = this.failures.get(remote) ?? { failures: 0, lockedUntil: 0 }
    failures.failures += 1
    if (failures.failures >= this.maxFailures) {
      failures.lockedUntil = now + this.lockoutMs
      failures.failures = 0
    }
    this.failures.set(remote, failures)
  }
}

/**
 * The cookie that carries a session, with the flags that keep it in the browser.
 *
 * The cookie carries HttpOnly, so the scripts of the page cannot read the session, and
 * SameSite=Strict, so it does not travel to another site. The session travels over plain
 * http as well: the Cockpit may be reached that way, and the tunnel that carries it is
 * the trust of the operator.
 */
export function cockpitSessionCookie(session: CockpitSession, maxAgeSeconds: number): string {
  return [
    `${COCKPIT_SESSION_COOKIE}=${session.id}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSeconds}`,
  ].join("; ")
}

/** The cookie that ends a session. */
export function cockpitClearedSessionCookie(): string {
  return `${COCKPIT_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`
}

/** The id of the session of a request, read from the cookie of the caller. */
export function cockpitSessionIdFromCookie(header: string | undefined): string | undefined {
  if (typeof header !== "string") return undefined
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=")
    if (name === COCKPIT_SESSION_COOKIE) return rest.join("=")
  }
  return undefined
}

/**
 * The page of the login.
 *
 * The page carries the token of the server, so that a page of another site cannot make
 * the browser log in here: the token is only readable by a page of this site.
 */
export function renderCockpitLoginPage(options: {
  readonly csrfToken: string
  readonly message?: string
  readonly loggedIn?: boolean
}): string {
  const csrf = JSON.stringify(options.csrfToken)
  const message = options.message ? `<p id="message">${options.message}</p>` : '<p id="message"></p>'
  const body = options.loggedIn
    ? "<p>You are logged in as the developer.</p>"
    : `<form id="login">
      <label for="user">Name</label>
      <input id="user" name="user" value="${COCKPIT_USER}" autocomplete="username" />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" />
      <button type="submit">Log in</button>
    </form>
    ${message}`
  const faviconUri = buildBrandFaviconDataUri("reqcoon", "boxed")
  const lockupSvg = buildBrandLockupSvg("reqcoon")
  const heading = lockupSvg
    ? `<h1 class="login-brand" aria-label="Reqcoon">${lockupSvg}<span class="sr-only">Reqcoon</span></h1>`
    : `<h1 class="login-brand">Reqcoon</h1>`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<link rel="icon" type="image/svg+xml" href="${faviconUri}" />
<title>Reqcoon — Log in</title>
<style>
:root {
  --surface-base: #1C1A18;
  --surface-raised: #2B2823;
  --surface-sunken: #151311;
  --ink-contour: #0B0A09;
  --text-primary: #F4EEE1;
  --text-muted: #B0A899;
  --accent-primary: #6AA9DC;
  --accent-on: #10161C;
  --status-drifted: #F07A6E;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--surface-base);
  color: var(--text-primary);
  font-family: "Lexend", system-ui, -apple-system, sans-serif;
}
.login-card {
  width: min(24rem, 100%);
  padding: 24px;
  background: var(--surface-raised);
  border: 2px solid var(--ink-contour);
  border-radius: 12px;
  box-shadow: 4px 5px 0 var(--ink-contour);
}
.login-brand { margin: 0 0 18px; display: flex; align-items: center; }
.login-brand svg { display: block; height: 48px; width: auto; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
label { display: block; margin-top: 14px; font-size: 13px; font-weight: 700; color: var(--text-muted); }
input {
  width: 100%;
  margin-top: 6px;
  padding: 8px 10px;
  background: var(--surface-sunken);
  color: var(--text-primary);
  border: 2px solid var(--ink-contour);
  border-radius: 8px;
  font: inherit;
}
input:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: 2px; }
button {
  margin-top: 18px;
  padding: 8px 16px;
  background: var(--accent-primary);
  color: var(--accent-on);
  border: 2px solid var(--ink-contour);
  border-radius: 8px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 2px 0 var(--ink-contour);
}
button:hover { transform: translateY(-1px); box-shadow: 0 3px 0 var(--ink-contour); }
button:active { transform: translateY(2px); box-shadow: none; }
#message { margin: 14px 0 0; min-height: 1.2em; color: var(--status-drifted); font-size: 13.5px; }
</style>
</head>
<body>
<main class="login-card">
${heading}
${body}
</main>
<script>
const csrf = ${csrf};
const form = document.getElementById("login");
if (form) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const response = await fetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      // The fields of the form are the body: the name and the password, by their names.
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const answer = await response.json();
    const message = document.getElementById("message");
    message.textContent = answer.ok ? "You are logged in." : answer.error;
    if (answer.ok) window.location.href = "/";
  });
}
</script>
</body>
</html>`
}
