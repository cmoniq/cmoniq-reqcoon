# The records of a system version

A system version is the exact state of a system at a moment: the commit of each repository it
is made of, a snapshot of what those commits contain, the test reports of the runs against it,
the audit reports of the audits of it and the release notes the developer wrote for it.

## 1. The system version

| Field | Meaning |
|---|---|
| `system` | The id of the system (the prefix of its requirements). |
| `commits` | One entry per repository: the name of the repository and the full commit it points at. |
| `snapshot` | The nodes of the commits and the links between them (optional). |
| `name` | Canonical released version name (for example `0.5.0`, optional, added once, unique per `system`). |
| `packageName` | Committed package name from `<project>/package.json` (optional, non-identity metadata). |
| `packageVersion` | Committed package version from `<project>/package.json` (optional, non-identity metadata). |
| `releaseTag` | Canonical release tag (for example `release/reqcoon-v0.5.0`, optional, added once). |

**The identity of a version is its system and its commits.** The name, package metadata, release
tag, and snapshot are not part of it: `name` and `releaseTag` may be added once (and `(system,
name)` must be unique across commits of the same system — reusing a version name on another
commit is refused with `409 conflict`), and the snapshot is fixed with the first write. A second
write with the same commits and a different content is refused — the service compares the
snapshot with the one that is stored and shows the difference.

**The head of a branch is stored as the commit it points at**, never as the name of the branch:
a branch moves, a commit does not.

## 2. The snapshot

The snapshot holds the **nodes** of the commits and the **links** between them:

| Kind of node | What it holds | What it does not hold |
|---|---|---|
| `requirement` | The id of the requirement, its definition hash (`hash`), the text of the requirement and of its verification (`text`, joined with a newline), and its optional `termsHash` | — |
| `implementation` | The path of the file, its hash | The content of the file |
| `test` | The path of the file, its hash | The content of the file |
| `document` | The path of the file, its hash | The content of the file |

**No code, no file content and no secret is ever in a snapshot.**
The hashes are the sha256 of the content, cut to 16 characters — the same hash the Cockpit
computes, so that "outdated" can be calculated from the hashes and never stored.

### Requirement wording and `termsHash`

For every `requirement` node, `text` holds the Requirement cell followed by a newline and the
Verification cell, so the requirement wording is the part before the first line break.
`termsHash` (optional on the schema for backward compatibility with older snapshots) holds the
16-character sha256 of the defining file's normalized `## Terms` section (hashing `""` when the
file has no `## Terms` section).

When judging audit freshness, a requirement node counts as unchanged if its stored definition
hash equals the current hash, **or** if the wording in the audit's system-version snapshot
equals the current wording and `termsHash` matches (skipping the `## Terms` comparison when an
older snapshot node carries no `termsHash`). Changing only `State`, `Verification`, `Serves`,
or the hash formula therefore keeps the audit current, while changing wording, `## Terms`, or
any linked file marks the audit outdated.

Re-sending an already stored `system-version` whose snapshot lacked `termsHash` with a freshly
built snapshot carrying `termsHash` (or an older client re-sending without `termsHash`) is
treated as compatible and leaves the stored snapshot unchanged instead of conflicting; two
differing `termsHash` values on the same commit are still refused as a conflict.

### The snapshot comes from the commits, not from the working folder

The command reads the files **at the commit** (`git show`, `git ls-tree`), never from the disk.
So uncommitted changes, untracked files and ignored files cannot get into a snapshot, and the
same commits always give the same snapshot. A missing repository or a missing commit is an
error — the command does not build a version out of a guess.

### The check before sending

Before a snapshot is sent, every text of it is checked: the ids, the texts of the requirements
and the links. The check knows the shapes of a credential (a private key, an AWS key, a forge
token, an OpenAI key, an assignment of a password, a secret, a token or an API key).

A hit stops the command **without showing the content**: the answer names the category
(`credential`), never the text that was found.

## 3. The test report

| Field | Meaning |
|---|---|
| `systemVersionId` | The version the run was made against. |
| `kindOfTest` | `unit` or `deployment`. |
| `results` | Every result of the run: the run of the whole system first, then one result per test of a requirement. |
| `ranAt` | When the run happened. |
| `command` | The command that ran the tests of the system. |

A report holds **one run** and never changes. A run that was stopped is an `error` and never a
pass; a test that did not run is not in the report — the view of the version names the
requirement that no test covers.

A test report is sent **only for an exact, clean version**: the version has to be stored before
the report, so that a report can never hang in the air.

## 4. The release notes

The release notes are the text of the developer for one version. A correction is a **new entry**
and the old one stays — the notes of a version grow, they do not change.

The changelogs of the tools stay in Git and are only linked. The tool **never generates release
notes**: it writes what the developer wrote.

## 5. The view of a version

The view of a version (`RecordsVersionView` / `SystemVersionBindings`) shows **everything it
has and everything it does not have**:

- the human-readable configuration name (`configurationName`, e.g. `reqcoon@0.8.0 (reqcoon@1a2b3c4)`),
- the audit reports and any `session-audit` stand-ins bound to the version (immutable; a current automated `audit-report` takes precedence over a `session-audit` stand-in while preserving provenance),
- the test reports bound to the version, plus `latestTests: { unit?, deployment? }` separating the latest `unit` and latest `deployment` results (`SRQ-REQ-057`),
- the release notes bound to the version (every correction is a new entry via `--supersedes`),
- and what is missing: no name, no release notes, no test report, no audit report for a
  requirement, no test result for a requirement.

**What is missing is never shown as good.** A version without an audit of one of its
requirements is not complete, and the view says so.

The view reads only the records of the service (or local `.reqcoon/records.db`) that belong to
the chosen version, so it cannot show a record of another version by accident. In the main CLI
and Topology Cockpit, `reqcoon report [--project <id>] [--system-version <id|name>]` and the
Cockpit version picker (`?systemVersion=...` / `data-version-select`) display the active
version configuration name, both `unit` and `deployment` latest test results, and all bound
audit reports, test reports, and release notes (`SRQ-REQ-038`, `SRQ-REQ-057`, `SRQ-REQ-065`).

## 6. The commands

The tool is `reqcoon-records` (the bin of the package). The service is named with `--url` or
`REQCOON_RECORDS_URL`; the accesses come from the access directory (see
`docs/records-access.md`). Commands that accept `--workspace <dir>` also operate directly on
the local `.reqcoon/records.db` when no remote URL is given. No access is ever printed.

| Command | What it does | Which access it uses |
|---|---|---|
| `snapshot --system <id> --workspace <dir> [--repository name=path] [--commit <ref>] [--dry-run]` | Builds the snapshot of the version from the commits and sends it. | `recorder` |
| `test --system <id> --workspace <dir> [--commit <ref>] [--dry-run]` | Runs the tests of the system and sends the report of the run. | `recorder` |
| `release-notes --system-version <id> --file <path> [--name <text>] [--author <name>] [--supersedes <id>] [--workspace <dir>] [--json]` | Optionally names the version and stores immutable release notes bound to it (or a correction superseding a prior entry). | `developer` |
| `version set --system <id> --name <semver> [--release-tag <tag>] [--system-version <id>] [--commit <ref>] [--workspace <dir>] [--json]` | Stamps a canonical version name and optional release tag onto a `system-version` (works with `--url` or local `.reqcoon/records.db`). | `developer` / `recorder` |
| `version resolve --system <id> --name <semver> [--workspace <dir>] [--json]` | Resolves `(system, name)` directly to its stored `system-version` record. | `cli` |
| `version list [--system <id>] [--named-only] [--workspace <dir>] [--json]` | Lists stored `system-version` records (optionally only named releases). | `cli` |
| `show (<version-id> \| --system-version <id> \| --system <id> --name <semver>) [--workspace <dir>] [--json]` | Shows the chosen system version with its configuration name, latest unit/deployment test results, bound audit reports, test reports, release notes, and missing items. | `cli` |

`--dry-run` builds and prints the record without sending it.

## 7. The code and the tests

| File | What it holds |
|---|---|
| `src/core/system-version.ts` | Version selection and configuration naming (`configurationName`) for CLI & Cockpit. |
| `src/core/system-version-records.ts` | Per-kind test summaries (`unit`/`deployment`) and `SystemVersionBindings` projection for CLI & Cockpit. |
| `src/records/git.ts` | The reader of the commits: the sha of a ref, the paths at a commit, the content of a file at a commit. It never reads the working folder. |
| `src/records/secret-check.ts` | The check that runs before something is sent: it knows the shapes of a credential. |
| `src/records/snapshot.ts` | The builder of the snapshot of a version. |
| `src/records/snapshot-package.ts` | Committed `packageName`/`packageVersion` extraction from `<project>/package.json`. |
| `src/records/system-version-merge.ts` | Immutability and one-time release-metadata merge rules for `system-version`. |
| `src/records/version-rules.ts` | Uniqueness enforcement for `(system, name)` across commits. |
| `src/records/version-cli.ts` | `reqcoon-records version set\|resolve\|list` command handlers. |
| `src/records/version-test-report.ts` | The builder of the report of a run. |
| `src/records/version-view.ts` | The view of a version, its configuration name, latest unit/deployment test summaries, and full-page record retrieval. |
| `src/records/records-cli.ts` | The command line dispatcher and `snapshot`/`test`/`serve` handlers. |
| `src/records/records-version-commands.ts` | The `release-notes` and `show` command handlers with remote/local records handle resolution. |

| Test | What it shows |
|---|---|
| `test/records-snapshot.test.ts` | The same commits give the same snapshot; uncommitted, untracked and ignored files never get in; the snapshot holds the text of a requirement and never the content of a file; a missing repository or commit is an error; the head is stored as the commit it points to; a snapshot with a credential is not built. |
| `test/records-secret-check.test.ts` | The check finds the credentials and never carries the content it found. |
| `test/records-test-report.test.ts` | The report holds the run of the system and of every test; a failing test and a stopped run are never a pass; the same run has the same id. |
| `test/records-version-view.test.ts` | The view shows what the version has; what is missing is named and never shown as good; a record of another version is not shown. |
| `test/records-tool-versions.test.ts` | Committed package metadata capture, immutable `name`/`releaseTag` stamping, unique `(system, name)` enforcement, SQLite migration backfill, direct `(system, name)` lookup, and `version set\|resolve\|list`. |
| `test/version-bound-views.test.ts` | End-to-end version configuration naming in CLI text, CLI JSON, and Cockpit UI (`SRQ-REQ-038`), choosing a system version to view both latest unit and deployment test results (`SRQ-REQ-057`), and storing/retrieving version-bound audit reports, test reports, and release notes over HTTP and CLI (`SRQ-REQ-065`). |
