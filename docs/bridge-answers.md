# What the read-only bridge answers

**The bridge of the agents: the five tools, and what every answer names.**

Written on 2026-11-30 for the chain `reqcoon-records` (task 8: *Marvin reads records and
starts audits, without access to anything else*).

The service of the records is described in [records-service.md](records-service.md), the
rights of the clients in [records-access.md](records-access.md) and the versions of a
system in [records-versions.md](records-versions.md). This page is about the answers of
the bridge: where they come from, and what they must always say.

## 1. The bridge answers from the records

The read-only bridge (`reqcoon bridge`, `reqcoon mcp --readonly`) reads the records of the
service — the system versions with their snapshots, the audit reports, the test reports,
the release notes and the human reviews — and answers from them.

It does **not** calculate anything from a checkout. The calculation it used to do (the
link graph, the hashes, the staleness of the local files) belongs to the version of the
system that the service holds. **There is no fallback to the old export**: an answer that
cannot come from the records is *unavailable*, never a guess from a file.

The consequence for the agents: an answer is about a **version** of a project, not about
the directory that happens to be on the disk.

## 2. What every answer names

| What | Where it stands |
|---|---|
| **the system version** | `state.systemVersion` — the id, the name, the commits and the time of the version |
| **the time of the version** | the newest moment of the version's commit (`committedAt`) and the records that belong to the version: the last audit, the last test run, the last release note, the last review |
| **what is outdated** | `state.outdated` — the requirements whose audit is about hashes that the version no longer has |
| **what is missing** | `state.missing` — the name of the version, its release notes, its test report, the audit report of a requirement, the test result of a requirement |
| **whether the records were there at all** | `state.available` — false with `state.reason` when the service could not be read |

Three cases are kept apart, because they are three different truths:

| Case | The answer |
|---|---|
| the records are there, the project has a version | the version, its time, what is outdated, what is missing |
| the records are there, the project has **no version** | `versionUnknown: true` — the latest version is unknown. The answer says so; it does not name an empty version |
| the records **could not be read** | `available: false` with the reason. Never an empty list, never "nothing is wrong" |

## 3. The state of a requirement

Every requirement of the version carries one state — the state of the machine:

| State | What it means |
|---|---|
| `aligned` | an audit says that the nodes fit together, and it is still about the hashes of this version |
| `drifted` | an audit says that they do not fit together |
| `not-audited` | nobody compared them yet |
| `outdated` | an audit exists, but it is about hashes that this version no longer has — it says nothing about the state now |

The counts of the summary follow the states: an outdated requirement is **not**
counted as aligned. A requirement that nobody audited is not counted as anything but
`not-audited`.

The review of a human is not a state: it is answered beside the state, and it never
moves a requirement out of the count of the aligned. `review-outdated` names the
requirements whose review does not fit the snapshot of the version any more — they
need a new look from the human, not a repair of the code.

## 4. The five tools

| Tool | What it answers |
|---|---|
| `reqcoon_project_summary` | one project: its version, its time, how many requirements it has, and how many are aligned, drifted, not audited, outdated or in need of a new review |
| `reqcoon_list_gaps` | the requirements that need attention: `all`, `drifted`, `not-audited`, `outdated` or `review-outdated` — each with its evidence, its time and its state |
| `reqcoon_check_drift` | the differences of the allowed projects, each with its evidence, the nodes that may have to change and the moment of the audit, plus `overallState` (`unknown` when records are unavailable or a version is unknown, `drifted`, `outdated`, `not-audited`, or `aligned` only when every checked requirement is audited and aligned) |
| `reqcoon_search` | the requirements of the allowed projects that match a text — with the state, whether the audit is outdated, and the text hash |
| `reqcoon_show` | one requirement (or a list of them): its text, its text hash, its files, its state, its review and its differences — and in `notFound` every id that no allowed project holds |

The **text hash** is the hash of the id and the wording of the requirement alone: the
Requirement cell, without the verification. It is the same hash that `reqcoon search` and
`reqcoon show` answer from the checkout for the same wording, so a reader can compare the
two. The bridge answers it from the snapshot of the latest version of the project: a
requirement that no version holds yet is in `notFound`.

## 5. What is refused

| Refusal | What it means |
|---|---|
| a project that is not on the allowlist | refused with the code `PROJECT_NOT_ALLOWED` — the answer names no file and no requirement of it |
| a requirement of another project | never shown: the search and the show answer only with what the allowed projects hold |
| every write | refused with the code `WRITE_REFUSED` — the bridge has no tool that changes anything |

The refusals hold on every path: a summary, a gap list, a drift check, a search, a show —
and in the errors themselves. An error of the bridge never carries a requirement of a
project that is not allowed.

## 6. The code and the tests

| File | What it holds |
|---|---|
| `src/bridge/records-project.ts` | the state of one project out of the records: the version, the time, the requirements, the missing, the outdated |
| `src/bridge/readonly-bridge.ts` | the five tools and the refusals |
| `src/bridge/mcp-server.ts` | the MCP server: the five read-only tools, the JSON-RPC over stdio, and optional per-call local records refresh |
| `src/cli-mcp.ts` | CLI wiring for `reqcoon mcp --readonly`, including stat-based refresh of local `.reqcoon/records.db` when no records service URL is configured |
| `src/bridge/bridge-access.ts` | the allowlist of the personal projects (narrow default for `--client marvin`; workstation `--client agents` reads `.reqcoon/workspace.json` when `--allow` and `REQCOON_BRIDGE_ALLOW_PROJECTS` are unset) |

| Test | What it proves |
|---|---|
| `test/bridge-answers.test.ts` | the answers name the version, the time, the outdated and the missing; a project without a version is named unknown; records that cannot be read leave the answer unavailable; the gaps name the states; the differences carry their evidence; every other project is refused through every tool |
| `test/mcp-records-refresh.test.ts` | a long-lived `reqcoon mcp --readonly` process reloads local `.reqcoon/records.db` automatically when the file is created or updated between tool calls |
| `test/records-clients.test.ts` | the Cockpit, the command line and an agent show the same records and the same version |
| `test/records-marvin.test.ts` | the service hides the other projects from Marvin (it needs docker — it skips without it) |
