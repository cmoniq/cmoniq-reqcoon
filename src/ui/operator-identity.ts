import { userInfo } from "node:os"

/**
 * The identity of the operator that decides a review.
 *
 * A record of the Cockpit names the person that decided it, and that name must not be
 * the name of the developer of the workspace: the published package carries it to every
 * installation. The operator therefore names itself: the environment variable
 * `REQCOON_REVIEWER` wins, the account of the operating system comes next, and the
 * neutral word "operator" closes the row when neither of the two names anybody.
 */

/** The environment variable in which the operator names itself. */
export const OPERATOR_IDENTITY_ENV = "REQCOON_REVIEWER"

/** The identity of the operator when neither the environment nor the account names one. */
export const DEFAULT_OPERATOR_IDENTITY = "operator"

/** The places from which the identity of the operator is read. */
export interface OperatorIdentitySources {
  /** The environment of the process; `undefined` reads the environment of the process. */
  readonly env?: NodeJS.ProcessEnv
  /**
   * The account of the operating system; `undefined` reads the account of the process
   * and `null` stands for a platform that names no account.
   */
  readonly account?: string | null
}

/**
 * The account of the operating system, or `null` when the platform names none.
 *
 * The lookup fails on a platform that has no user database; the operator then stays
 * unnamed instead of stopping the Cockpit.
 */
function systemAccountName(): string | null {
  try {
    return userInfo().username
  } catch {
    return null
  }
}

/**
 * The identity of the operator that decides a review.
 *
 * The environment variable `REQCOON_REVIEWER` names the operator when it is set and not
 * blank; the account of the operating system names it next; the neutral word "operator"
 * is the last name, so that a record always carries someone.
 */
export function resolveOperatorIdentity(sources: OperatorIdentitySources = {}): string {
  const env = sources.env ?? process.env
  const configured = env[OPERATOR_IDENTITY_ENV]?.trim()
  if (configured) return configured
  const account = sources.account === undefined ? systemAccountName() : sources.account
  const named = account?.trim()
  if (named) return named
  return DEFAULT_OPERATOR_IDENTITY
}
