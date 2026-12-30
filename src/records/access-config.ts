import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { chmodSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { xdgConfigHome } from "@cmoniq/cmoniq-config"
import { sha256Hex } from "../core/elements.js"
import {
  isBuiltInRecordsClientId,
  isValidCustomScopedClientId,
} from "./access.js"
import type { RecordsAccess, RecordsClientId, RecordsPassword } from "./access.js"

/**
 * The accesses of the clients, in files with limited rights.
 *
 * Every client has its own file, so that one access can be replaced without the others.
 * A file holds the token of the client, the projects it may read and the hash of the
 * password of the developer — never a right: the rights come from the table in the code.
 * The files are read with their mode checked, so a file that others may read is refused
 * instead of used.
 */

/** The environment variable that names the directory of the accesses. */
export const RECORDS_ACCESS_DIRECTORY_ENV = "REQCOON_RECORDS_ACCESS_DIR"

/** The environment variable that names the access file of one client. */
export const RECORDS_ACCESS_FILE_ENV = "REQCOON_RECORDS_ACCESS_FILE"

/** The directory of the accesses, when nothing else is named. */
export const DEFAULT_RECORDS_ACCESS_DIRECTORY = "reqcoon/records/access"

/** The least a token may have, so that a short token is not taken for an access. */
const MIN_TOKEN_LENGTH = 16

/** The access of a client, found by its token or by its name. */
export interface RecordsAccessRegistry {
  /** The client of a token — nothing when the token is unknown. */
  authenticate(token: string): RecordsAccess | undefined
  /** The access of a client — nothing when the client has none. */
  access(clientId: RecordsClientId): RecordsAccess | undefined
  /** The clients that have an access. */
  clientIds(): readonly RecordsClientId[]
}

/** The access of a client cannot be read — the service must not start with it. */
export class RecordsAccessConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RecordsAccessConfigError"
  }
}

/** The directory of the accesses: the one that is named, or the one of the home. */
export function recordsAccessDirectory(): string {
  const named = process.env[RECORDS_ACCESS_DIRECTORY_ENV]
  if (named !== undefined && named.trim() !== "") return named
  return join(xdgConfigHome(process.env), DEFAULT_RECORDS_ACCESS_DIRECTORY)
}

/** Compare two tokens without leaking the time the comparison took. */
function sameToken(given: string, wanted: string): boolean {
  const left = Buffer.from(sha256Hex(given), "hex")
  const right = Buffer.from(sha256Hex(wanted), "hex")
  return left.length === right.length && timingSafeEqual(left, right)
}

/** Read a string that has to be there. */
function readString(source: Record<string, unknown>, field: string, path: string): string {
  const value = source[field]
  if (typeof value !== "string" || value.trim() === "") {
    throw new RecordsAccessConfigError(`the access file ${path} has no ${field}`)
  }
  return value
}

/**
 * The key of the hash of the password in an access file. The file keeps the name it
 * always had; the code calls the value `passwordHash`, because it is a hash.
 */
const PASSWORD_HASH_KEY = "password"

/** Read the hash of a password, when the file holds one. */
function readPassword(source: Record<string, unknown>, path: string): RecordsPassword | undefined {
  const value = source[PASSWORD_HASH_KEY]
  if (value === undefined) return undefined
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new RecordsAccessConfigError(`the access file ${path} has no password hash`)
  }
  const hash = value as Record<string, unknown>
  const salt = readString(hash, "salt", path)
  const digest = readString(hash, "hash", path)
  return { salt, hash: digest }
}

/** Read the projects a client may read, when the file names them. */
function readProjects(source: Record<string, unknown>, path: string): readonly string[] | undefined {
  const value = source.projects
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || entry.trim() === "")) {
    throw new RecordsAccessConfigError(`the access file ${path} has no list of projects`)
  }
  return value as readonly string[]
}

/**
 * Read one access file.
 *
 * A field that is not known is refused: a file that names a right would say that the
 * rights of a client can be widened, and they cannot.
 */
function parseAccessFile(path: string, raw: string): RecordsAccess {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new RecordsAccessConfigError(`the access file ${path} is not JSON`)
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new RecordsAccessConfigError(`the access file ${path} holds no access`)
  }
  const source = parsed as Record<string, unknown>
  const known = ["clientId", "token", "projects", PASSWORD_HASH_KEY]
  const unknown = Object.keys(source).filter((key) => !known.includes(key))
  if (unknown.length > 0) {
    throw new RecordsAccessConfigError(
      `the access file ${path} names what it does not know: ${unknown.join(", ")}`,
    )
  }

  const clientId = readString(source, "clientId", path)
  const accessToken = readString(source, "token", path)
  if (accessToken.length < MIN_TOKEN_LENGTH) {
    throw new RecordsAccessConfigError(`the token of the access file ${path} is too short`)
  }
  const projects = readProjects(source, path)
  const passwordHash = readPassword(source, path)
  if (!isBuiltInRecordsClientId(clientId)) {
    const isCustomScopedReader =
      isValidCustomScopedClientId(clientId) &&
      projects !== undefined &&
      projects.length > 0 &&
      passwordHash === undefined
    if (!isCustomScopedReader) {
      throw new RecordsAccessConfigError(`the access file ${path} names no known client`)
    }
  }

  return {
    clientId: clientId as RecordsClientId,
    token: accessToken,
    ...(projects !== undefined ? { projects } : {}),
    ...(passwordHash !== undefined ? { passwordHash } : {}),
  }
}

/**
 * Build the registry of the accesses.
 *
 * The registry knows the clients by their token and by their name, and compares the
 * tokens without leaking the time the comparison took.
 */
export function recordsAccessRegistry(
  accesses: readonly RecordsAccess[],
): RecordsAccessRegistry {
  return {
    authenticate: (token: string): RecordsAccess | undefined =>
      accesses.find((access) => sameToken(access.token, token)),
    access: (clientId: RecordsClientId): RecordsAccess | undefined =>
      accesses.find((access) => access.clientId === clientId),
    clientIds: () => accesses.map((access) => access.clientId),
  }
}

/**
 * Read the accesses of the clients out of their directory.
 *
 * Without a directory, without a file or with a file that others may read, the service
 * must not start: an access that is not kept to itself is no access.
 */
export function loadRecordsAccessDirectory(directory: string): RecordsAccessRegistry {
  const registry = readAccessDirectory(directory, false)
  if (registry === undefined) {
    throw new RecordsAccessConfigError(`the access directory ${directory} holds no access`)
  }
  return registry
}

/**
 * The accesses of the clients, or nothing when no access was ever set up.
 *
 * Only a directory that is not there (or that holds no file at all) means that no
 * access was set up. Every other problem — a file that is broken, that cannot be read
 * or that others may read — is an error: a login that silently disappears is no login.
 */
export function loadRecordsAccessDirectoryIfAny(directory: string): RecordsAccessRegistry | undefined {
  return readAccessDirectory(directory, true)
}

/**
 * Read one access file and check that it is kept to itself.
 *
 * The mode is checked before the file is read: an access that others may read is no
 * access, and the refusal says which file it is about.
 */
function readAccessFile(path: string): RecordsAccess {
  const mode = statSync(path).mode & 0o777
  if ((mode & 0o077) !== 0) {
    throw new RecordsAccessConfigError(
      `the access file ${path} may be read by others (mode ${mode.toString(8)})`,
    )
  }
  return parseAccessFile(path, readFileSync(path, "utf8"))
}

/**
 * Read the access of one client out of its own file.
 *
 * A client that is given a file of its own — such as a remote read-only bridge that
 * may not see the accesses of the others — reads that file and nothing else: the
 * registry it gets holds that one client.
 */
export function loadRecordsAccessFile(path: string): RecordsAccessRegistry {
  return recordsAccessRegistry([readAccessFile(path)])
}

/**
 * The access file of one client, when one is named.
 *
 * The file is the way of a client that keeps its access to itself; the directory is the
 * way of the clients that share one machine.
 */
export function recordsAccessFile(): string | undefined {
  const named = process.env[RECORDS_ACCESS_FILE_ENV]
  if (named === undefined || named.trim() === "") return undefined
  return named
}

/**
 * Read the accesses of the clients out of their directory.
 *
 * With `allowMissing`, a directory that is not there or that holds no file means that
 * no access was set up and nothing is returned.
 */
function readAccessDirectory(
  directory: string,
  allowMissing: boolean,
): RecordsAccessRegistry | undefined {
  let names: string[]
  try {
    names = readdirSync(directory)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (allowMissing && code === "ENOENT") return undefined
    throw new RecordsAccessConfigError(`the access directory ${directory} cannot be read`)
  }
  const files = names.filter((name) => name.endsWith(".json")).sort()
  if (files.length === 0) {
    if (allowMissing) return undefined
    throw new RecordsAccessConfigError(`the access directory ${directory} holds no access`)
  }

  const accesses: RecordsAccess[] = []
  const clients = new Set<string>()
  for (const name of files) {
    const path = join(directory, name)
    const access = readAccessFile(path)
    if (clients.has(access.clientId)) {
      throw new RecordsAccessConfigError(`the access of ${access.clientId} is configured twice`)
    }
    clients.add(access.clientId)
    accesses.push(access)
  }

  return recordsAccessRegistry(accesses)
}

/**
 * Write the access of a client into its file.
 *
 * The file is written with the rights of the owner alone, so that the token and the
 * hash of the password are not readable by anyone else.
 */
export function writeRecordsAccessFile(directory: string, access: RecordsAccess): string {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const path = join(directory, `${access.clientId}.json`)
  const payload: Record<string, unknown> = {
    clientId: access.clientId,
    token: access.token,
    ...(access.projects !== undefined ? { projects: access.projects } : {}),
    ...(access.passwordHash !== undefined ? { [PASSWORD_HASH_KEY]: access.passwordHash } : {}),
  }
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  chmodSync(path, 0o600)
  return path
}

/** Make the hash of a password, with a salt of its own. */
export function hashRecordsPassword(plain: string): RecordsPassword {
  const salt = randomBytes(16).toString("hex")
  return { salt, hash: scryptSync(plain, salt, 64).toString("hex") }
}

/** Check a password against the hash of it, without leaking the time the check took. */
export function verifyRecordsPassword(plain: string, stored: RecordsPassword): boolean {
  const given = scryptSync(plain, stored.salt, 64)
  const wanted = Buffer.from(stored.hash, "hex")
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}

/** Make the token of a client. */
export function makeRecordsToken(): string {
  return randomBytes(32).toString("hex")
}
