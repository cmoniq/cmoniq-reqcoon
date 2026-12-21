import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readdirSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { xdgCacheHome } from "@cmoniq/cmoniq-config"

/** The name of the cache directory under the XDG cache home. */
const CACHE_DIR_NAME = "reqcoon"

/** Environment variable that overrides the cache directory. */
export const REQCOON_CACHE_DIR_ENV = "REQCOON_CACHE_DIR"

/** Environment variable that names the remote Reqcoon record service URL. */
export const REQCOON_SERVICE_URL_ENV = "REQCOON_SERVICE_URL"

/** Environment variable that carries the optional bearer token for the Reqcoon service. */
export const REQCOON_SERVICE_TOKEN_ENV = "REQCOON_SERVICE_TOKEN"

/**
 * The root of the offline cache.
 *
 * Mirrors rattorney's cache layout: the cache lives outside the repository under
 * `$XDG_CACHE_HOME/reqcoon/` so worktrees stay disposable and no cache file ever enters git.
 */
export function defaultCacheRoot(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env[REQCOON_CACHE_DIR_ENV]?.trim()
  if (explicit) return resolve(explicit)
  return join(xdgCacheHome(env), CACHE_DIR_NAME)
}

/** A short, stable fingerprint for a service URL or checkout path. */
export function fingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16)
}

/** The directories of one Reqcoon offline cache: shared snapshot + shared outbox + legacy checkout dir. */
export interface CacheLayout {
  readonly root: string
  readonly snapshotDir: string
  readonly sharedOutboxDir: string
  readonly checkoutDir: string
  readonly outboxDir: string
}

/** Canonicalize a path so symlinked aliases resolve to the same checkout key. */
function canonicalPath(value: string): string {
  try {
    return realpathSync(value)
  } catch {
    return value
  }
}

/**
 * Resolve the canonical identity of the checkout so two subdirectories of the same worktree
 * share one outbox while two separate worktrees keep separate outboxes.
 */
export function resolveCheckoutKey(cwd: string = process.cwd()): string {
  const resolved = canonicalPath(resolve(cwd))
  const env = { ...process.env }
  delete env.GIT_DIR
  delete env.GIT_WORK_TREE
  delete env.GIT_INDEX_FILE
  delete env.GIT_COMMON_DIR
  try {
    const dir = execFileSync("git", ["rev-parse", "--absolute-git-dir"], {
      cwd: resolved,
      encoding: "utf8",
      env,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
    if (dir) return fingerprint(canonicalPath(dir))
  } catch {
    // Outside a git repository, the resolved path itself is the scope.
  }
  return fingerprint(resolved)
}

/**
 * List every checkout key present under `<root>/checkouts/`.
 *
 * Offline landing removes a worktree once its branch lands locally, leaving queued writes
 * under that worktree's checkout key. Listing all keys lets sync drain deleted worktrees too.
 */
export function listCheckoutKeys(root: string): string[] {
  let entries
  try {
    entries = readdirSync(join(root, "checkouts"), { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/** Resolve the service key from a configured URL, or a stable local key when offline/unconfigured. */
export function resolveServiceKey(serviceUrl?: string): string {
  const normalized = serviceUrl?.trim().replace(/\/+$/, "")
  return normalized ? fingerprint(normalized) : "local-board"
}

/** Resolve the snapshot and per-checkout outbox directories. */
export function resolveLayout(options: {
  root: string
  serviceKey: string
  checkoutKey: string
}): CacheLayout {
  const snapshotDir = join(options.root, "snapshots", options.serviceKey)
  const checkoutDir = join(options.root, "checkouts", options.checkoutKey)
  return {
    root: options.root,
    snapshotDir,
    sharedOutboxDir: join(options.root, "outbox"),
    checkoutDir,
    outboxDir: join(checkoutDir, "outbox"),
  }
}
