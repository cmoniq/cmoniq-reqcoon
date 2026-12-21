import { loadRecordsAccessDirectoryIfAny } from "../records/access-config.js"
import type { RecordsAccess } from "../records/access.js"

/**
 * The accesses of the Cockpit.
 *
 * The Cockpit needs the login of the developer, and it may open without one: then it
 * shows the requirements and the links of the workspace — no records and no reviews. A
 * login that is not there is no error. An access file that is broken, that cannot be
 * read or that others may read is an error and never a missing login: the Cockpit
 * refuses to start.
 */

/**
 * The access of the developer, with the hash of the password — or nothing when there is
 * no login to use.
 *
 * Nothing to log in with is not an error: the Cockpit opens reduced and shows the
 * requirements and the links of the workspace. A missing access file never turns that
 * off — the records stay away from a Cockpit without a login. A file that is broken,
 * that cannot be read or that others may read is an error: the Cockpit refuses to
 * start, because a login that silently disappears is no login.
 */
export function loadCockpitDeveloperAccess(directory: string): RecordsAccess | undefined {
  const registry = loadRecordsAccessDirectoryIfAny(directory)
  if (registry === undefined) return undefined
  const access = registry.access("developer")
  if (!access) return undefined
  if (access.passwordHash === undefined) return undefined
  return access
}
