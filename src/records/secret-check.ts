/**
 * The check that runs before something is sent.
 *
 * No credential leaves this machine: a secret in a record would be a secret in the
 * database of the records and in every backup of it. The check says what it found — the
 * category of the hit — and never the content that it found: a report that carried the
 * secret would carry it into the log of the machine.
 *
 * What else may be written into a record is not decided here. That rule belongs to the
 * board, and the remote server keeps it in one place: this project does not carry a second
 * copy of it.
 */

/** What a hit is: a credential. */
export type RecordsSecretCategory = "credential"

/** The answer of the check. */
export type RecordsSecretCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly category: RecordsSecretCategory }

/** The shapes of a credential. */
const CREDENTIAL_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\b(?:password|passwd|secret|token|api[_-]?key)\b\s*[:=]\s*["']?[^\s"'`]{8,}/i,
]

/**
 * Check a text that is about to be sent.
 *
 * The check names the category of the hit and nothing else. A caller that wants to know
 * what was found has to look at the text itself — and the text never leaves the machine
 * that holds it.
 */
export function checkRecordsSecret(text: string): RecordsSecretCheck {
  for (const pattern of CREDENTIAL_PATTERNS) {
    if (pattern.test(text)) return { ok: false, category: "credential" }
  }
  return { ok: true }
}

/**
 * Check many texts at once and name the first hit.
 *
 * The texts are checked in the order they are given, so that the report is the same for
 * the same input.
 */
export function checkRecordsSecrets(texts: readonly { readonly text: string }[]): RecordsSecretCheck {
  for (const entry of texts) {
    const check = checkRecordsSecret(entry.text)
    if (!check.ok) return check
  }
  return { ok: true }
}
