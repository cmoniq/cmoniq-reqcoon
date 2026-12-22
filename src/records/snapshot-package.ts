import { pathTypeAtCommit, readTextAtCommit } from "./git.js"
import { checkRecordsSecrets } from "./secret-check.js"
import { RecordsSnapshotError } from "./snapshot.js"

/** Committed package metadata captured from a project's `package.json`. */
export interface SnapshotPackageMetadata {
  /** Package name from committed `package.json` (for example `@cmoniq/cmoniq-reqcoon`). */
  readonly packageName?: string
  /** Package version from committed `package.json` (for example `0.5.0`). */
  readonly packageVersion?: string
}

/** Normalize a path relative to the project root inside the git repository. */
function packageJsonPathInRepo(projectRoot: string): string {
  const joined = projectRoot === "." ? "package.json" : `${projectRoot}/package.json`
  return joined.replace(/^\.\//, "").replace(/\/+/g, "/")
}

/**
 * Read committed `name` and `version` from `<projectRoot>/package.json` at `sha`.
 *
 * Returns an empty object when the project has no committed `package.json` or when it
 * does not parse as a JSON object; refuses package metadata carrying a credential.
 */
export function readPackageMetadataAtCommit(
  repositoryPath: string,
  sha: string,
  projectRoot: string,
): SnapshotPackageMetadata {
  const path = packageJsonPathInRepo(projectRoot)
  if (pathTypeAtCommit(repositoryPath, sha, path) !== "file") return {}
  const text = readTextAtCommit(repositoryPath, sha, path)
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {}
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
  const pkg = parsed as Record<string, unknown>
  const packageName =
    typeof pkg.name === "string" && pkg.name.trim().length > 0 ? pkg.name.trim() : undefined
  const packageVersion =
    typeof pkg.version === "string" && pkg.version.trim().length > 0
      ? pkg.version.trim()
      : undefined
  const secretTexts = [
    ...(packageName ? [{ text: packageName }] : []),
    ...(packageVersion ? [{ text: packageVersion }] : []),
  ]
  const check = checkRecordsSecrets(secretTexts)
  if (!check.ok) {
    throw new RecordsSnapshotError(
      path,
      `the package metadata carries a ${check.category} and is not sent`,
    )
  }
  return {
    ...(packageName !== undefined ? { packageName } : {}),
    ...(packageVersion !== undefined ? { packageVersion } : {}),
  }
}
