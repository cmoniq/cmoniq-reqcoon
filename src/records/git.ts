import { spawnSync } from "node:child_process"

/**
 * The git reader of the records.
 *
 * The reader asks git for the content of an exact commit and never looks at the working
 * folder. That is the whole point: a snapshot belongs to the commits it was made from,
 * so an uncommitted, untracked or ignored file can never get into it.
 */

/** The error of a read that git could not answer. */
export class GitReadError extends Error {
  constructor(
    /** What was read, without the content of it. */
    readonly what: string,
    message: string,
  ) {
    super(message)
    this.name = "GitReadError"
  }
}

/** The result of a git command. */
interface GitOutcome {
  readonly ok: boolean
  readonly stdout: string
  readonly stderr: string
}

/** Run a git command in a repository and hand back what it said. */
function runGit(repoPath: string, args: readonly string[]): GitOutcome {
  const result = spawnSync("git", ["-C", repoPath, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error) {
    throw new GitReadError(
      "git",
      `git could not be executed for ${repoPath}: ${result.error.message}`,
    )
  }
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  }
}

/**
 * The exact commit of a reference.
 *
 * The head of a branch is stored as the commit it points to, so the answer is always
 * the full hash and never the name of a branch.
 */
export function resolveCommitSha(repoPath: string, ref: string): string {
  const outcome = runGit(repoPath, ["rev-parse", "--verify", `${ref}^{commit}`])
  const sha = outcome.stdout.trim()
  if (!outcome.ok || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new GitReadError(
      `the commit ${ref}`,
      `the commit ${ref} does not exist in the repository ${repoPath}`,
    )
  }
  return sha
}

/** The root of the repository a path belongs to. */
export function resolveRepositoryRoot(repoPath: string): string {
  const outcome = runGit(repoPath, ["rev-parse", "--show-toplevel"])
  const root = outcome.stdout.trim()
  if (!outcome.ok || root === "") {
    const detail = outcome.stderr.trim()
    if (detail !== "" && !/not a git repository/i.test(detail)) {
      throw new GitReadError("the repository", `git failed for ${repoPath}: ${detail}`)
    }
    throw new GitReadError(
      "the repository",
      `${repoPath} is not inside a git repository`,
    )
  }
  return root
}

/** The paths under a directory at a commit — the files of the commit, not of the working folder. */
export function listPathsAtCommit(repoPath: string, sha: string, path: string): string[] {
  const outcome = runGit(repoPath, ["ls-tree", "-r", "--name-only", sha, "--", path])
  if (!outcome.ok) {
    throw new GitReadError(`the files of ${path}`, `the path ${path} is not in the commit ${sha}`)
  }
  return outcome.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
}

/** Whether a path is a file at a commit. */
export function pathExistsAtCommit(repoPath: string, sha: string, path: string): boolean {
  const outcome = runGit(repoPath, ["cat-file", "-e", `${sha}:${path}`])
  return outcome.ok
}

/** What a path is at a commit: a file, a directory, or nothing. */
export function pathTypeAtCommit(
  repoPath: string,
  sha: string,
  path: string,
): "file" | "directory" | undefined {
  const outcome = runGit(repoPath, ["cat-file", "-t", `${sha}:${path}`])
  const type = outcome.stdout.trim()
  if (!outcome.ok) return undefined
  if (type === "blob") return "file"
  if (type === "tree") return "directory"
  return undefined
}

/** The content of a file at a commit — the content of the commit, not of the working folder. */
export function readFileAtCommit(repoPath: string, sha: string, path: string): Buffer {
  const result = spawnSync("git", ["-C", repoPath, "show", `${sha}:${path}`], {
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error) {
    throw new GitReadError(
      "git",
      `git could not be executed for ${repoPath}: ${result.error.message}`,
    )
  }
  if (result.status !== 0) {
    throw new GitReadError(
      `the file ${path}`,
      `the file ${path} is not in the commit ${sha}`,
    )
  }
  return result.stdout ?? Buffer.alloc(0)
}

/** The text of a file at a commit. */
export function readTextAtCommit(repoPath: string, sha: string, path: string): string {
  return readFileAtCommit(repoPath, sha, path).toString("utf8")
}

/** The committer timestamp of a commit in canonical ISO-8601 UTC format. */
export function commitTimestamp(repoPath: string, sha: string): string {
  const outcome = runGit(repoPath, ["show", "-s", "--format=%cI", sha])
  const raw = outcome.stdout.trim()
  const millis = Date.parse(raw)
  if (!outcome.ok || !raw || Number.isNaN(millis)) {
    throw new GitReadError(
      `the commit time of ${sha}`,
      `the commit time of ${sha} could not be read in ${repoPath}`,
    )
  }
  return new Date(millis).toISOString()
}

/**
 * The repository-relative paths changed between two commits.
 *
 * Returns `undefined` when `base` and `commit` are the same commit or when `base`
 * cannot be resolved in the repository (so callers fall back cleanly).
 */
export function changedPathsBetween(
  repoPath: string,
  base: string,
  commit: string,
): readonly string[] | undefined {
  if (!base || base === commit) return undefined
  const outcome = runGit(repoPath, ["diff", "--name-only", base, commit])
  if (!outcome.ok) return undefined
  return outcome.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
}
