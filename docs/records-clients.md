# The clients of the records: the Cockpit, the command line and the agents

**Status:** the behaviour of the clients after the switch to the service of the records.
Written on 2026-11-30 for the chain `reqcoon-records` (task 4: *the Cockpit, the command
line and agents use the service*).

The service itself is described in [records-service.md](records-service.md), the rights of
the clients in [records-access.md](records-access.md) and the versions of a system in
[records-versions.md](records-versions.md). This page names what the clients do with the
records, and what they do when the service is not there.

## 1. The one place of the records

The service of the records is the only place of the records. Every client reads them from
there — and, while it is not there, from the local cache of the machine
([offline-mode.md](offline-mode.md)):

Without a service at all the place of the records is the **local store of the workspace**:
`.reqcoon/records.db`, a file of SQLite beside the records of the workspace. It is the
default, so that a workstation runs its first command without CouchDB, without Docker and
without a homeserver (Vision 2). The same service writes to it — the same rules, the same
rights, the same ids — and a service that is named keeps the records where they are.

| Client | How it reaches the service | What it does with the records |
|---|---|---|
| **The Cockpit** (`reqcoon ui`) | the access of the developer, the endpoint of `REQCOON_RECORDS_URL` | shows them to the developer that is logged in, and writes the human reviews |
| **The command line** (`reqcoon report`, `reqcoon bridge`, `reqcoon mcp`) | the access of the client (`cli`, `agents`), the endpoint of `REQCOON_RECORDS_URL` | shows them, read-only |
| **The agents** (the bridge and the MCP server) | the access of `agents` | shows them, read-only |

The local cache is not a second place of the records: it holds what the service gave last
and what waits to be delivered. A client that reads from it says so in the reason of the
records.

The old files are gone:

| Old place | What was there | What reads it now |
|---|---|---|
| `.reqcoon/reviews/<id>.json` | the human reviews | only the import of the old reviews |
| `.alignment/reviews/<id>.json` | the human reviews | only the import of the old reviews |
| `.alignment/attestations.json`, `.reqcoon/attestations/<id>.json` | the baseline attestations | nothing — they are never imported |
| `.reqoncile/audits/<system>.json` | the semantic audits | nothing — the audits are records now |

The import is the only reader of the old files, and it reads **only the human reviews**:
a file of attestations and a file of audits hold no review and are left alone.

## 2. The Cockpit

The Cockpit shows the records to the developer that is logged in — and to nobody else:

- `/` and `/api/report` carry the records **only** with a session. Without a session they
  show the requirements and the links of the workspace, and the records as
  **unavailable**.
- `/api/review` writes the human review into the service, with the access of the
  developer. Without a session it answers `401`; without a service the review goes into
  the local store of the workspace, and a service that is away takes it into the local
  outbox — the answer names the count of the reviews that wait.
- `/api/requirement-review` writes the human **requirement review** into the service: the
  decision about the requirement itself — `accepted`, or `disputed` with a reason. It is a
  door of its own: it never records the alignment review, and the alignment review never
  records the requirement review.
- `/api/attest` is gone. The alias is not a second way into the same door — it is a door
  that no longer exists.

The Cockpit refuses to record `fulfilled` for a requirement whose functional test fails,
whose linked file is missing or whose semantic audit reports drift. The refusals are
named: a human cannot record what the machine knows to be untrue.

## 3. The command line

`reqcoon attest` and `reqcoon review` are gone. The command line refuses them and names
the place where a review is recorded now:

```
Refused: "reqcoon review" is gone. The reviews of the humans live in the service of the
records; the Cockpit writes them, after the login of the developer.
```

The rest of the command line reads the records of the service and shows them in the
report, in the summary of the bridge and in the drift. `reqcoon import-reviews` is the one
command that writes: it brings the old reviews into the service (§5).

## 4. The agents

The read-only bridge (`reqcoon bridge`, `reqcoon mcp --readonly`) reads the records of the
service through the access of `agents` and shows them next to the state of the
requirements. The tools are unchanged — `reqcoon_project_summary`, `reqcoon_list_gaps`,
`reqcoon_check_drift`, `reqcoon_search`, `reqcoon_show` — and every one of them is
read-only.

The answers come from the records and from nowhere else: every answer names the version of
the system, its time, what is outdated and what is missing, and it says *unavailable* when
the records could not be read. See [reference.md](reference.md) for the MCP bridge tools.

`reqcoon mcp --readonly` reads the records for the first tool call, not at its start. The
agentic IDE therefore connects at once, also when the service is slow or away, and the first
tool call takes as long as the reading.

### 4.1 The snapshots that a reading brings

Every system version of a project is there with its project, its commits, its name and its
date. Its snapshot — the content — comes only when an answer looks into it, because the
snapshots are nearly everything that the records weigh:

| System version | Why its snapshot is needed |
|---|---|
| the newest one of each project | the answers show its requirements and its gaps |
| every one that an audit names | an audit stays current as long as the wording of its requirement does |
| the one of the checkout and the selected one | the report and the Cockpit show what it misses, and `reqcoon session-audit` binds an audit to it |

The rule is the same for the command line, the Cockpit and the agents. The MCP server keeps the
snapshots between its readings, because a snapshot never changes. The Cockpit reads the snapshot
of a selected system version when it is selected. A view without the snapshot names it as missing
and does not count its requirements.

## 5. The import of the old reviews

```bash
reqcoon import-reviews                        # the comparison — it writes nothing
reqcoon import-reviews --from <dir> --apply   # the import
```

Without `--from` the import takes the files of the three old places: the manifests of the
workspace know where the reviews of their system lived.

| Rule | What it means |
|---|---|
| the comparison comes first | the command names every review, the counts and every conflict; without `--apply` nothing is written |
| the review keeps its truth | the date, the four hashes and the reviewer of the old review are kept |
| the import may be repeated | a review that is already in the service is not written again |
| the import stops at a conflict | two different reviews of the same requirement are a decision of the developer, not of the tool |
| the import reads the reviews only | the old attestations and the old audits are never read and never imported |

A conflict is one of three: the service holds another review of the same requirement, the
old files disagree about one requirement, or the records could not be read at all.

## 6. Without the service

The requirements, the links and the state of the machine come from the checkout. They
work without the service. The records then come from the local cache — the snapshot of the
last answer of the service with the records that wait on top of it — and they are
**unavailable** only when the cache holds nothing either: never missing, never
unreviewed, never unaudited:

| What | Without the service |
|---|---|
| the requirements, the links, the prqs | there |
| the state of the machine (`aligned`, `stale`, …) | there |
| the human review | from the local store of the workspace — `unavailable` when it holds nothing |
| the semantic audits | from the local store of the workspace — none when it holds nothing |
| the version of the system | from the local store of the workspace — unknown when it holds nothing |
| the writing of a review | the review goes into the local store of the workspace; a service that is away takes it into the local outbox until the service is back |
| the writing of an audit report | without `REQCOON_RECORDS_URL`, `reqcoon record-audit --records-file` writes the report directly into `.reqcoon/records.db` (`SRQ-REQ-080`); when a remote service is configured and away, it waits in the local outbox until the service is back (`SRQ-REQ-064`), and the report of the workspace shows it either way |

`unavailable` is counted apart from `unreviewed` in the rollup: "nobody reviewed it" and
"nobody could read the answers" are two different truths, and the report keeps them apart.

## 7. The code and the tests

| File | What it holds |
|---|---|
| `src/records/workspace-records.ts` | the records of the service, read once and grouped by kind |
| `src/records/needed-records.ts` | the reading of the clients: the records with only the snapshots that the answers need |
| `src/core/shown-versions.ts` | the system versions that a report shows: the selected one, the one of the checkout or the newest one |
| `src/records/records-connection.ts` | the endpoint of the service and the access of a client |
| `src/records/local-records.ts` | the local store of the records: the file of SQLite of the workspace |
| `src/records/offline-cache.ts` | the local cache of the records: the snapshot, the outbox and the replay |
| `src/records/review-import.ts` | the comparison of the old reviews and the import |
| `src/core/records-state.ts` | the review and the audit state out of the records |
| `src/core/review-states.ts` | the four kinds of review: the requirement review and the alignment review, each of them once by the human and once by the agent |
| `src/ui/requirement-review-endpoint.ts` | the door that records the requirement review of the human |
| `src/core/system-version.ts` | the version of a system out of the records |

| Test | What it proves |
|---|---|
| `test/records-clients.test.ts` | the Cockpit, the command line and an agent show the same records and the same version; without the service and without a cache the requirements and the links work and the records are unavailable; the users of reqcoon keep working; no code reads or writes the old files except the import |
| `test/needed-records.test.ts` | the reading with only the needed snapshots gives the answers of a full reading, also with an older service |
| `test/shown-versions.test.ts` | the checked out and the selected system version come with their snapshot in the command line and the Cockpit; the local cache holds what the last reading brought |
| `test/offline-records.test.ts` | the clients read the local cache while the service is away, a record waits in the durable outbox and is delivered when the service answers |
| `test/records-local-store.test.ts` | without a service the records live in the local store of the workspace, the rights of the client hold, and a service that is named keeps the records where they are |
| `test/review-import.test.ts` | the import keeps every review, may be repeated, and stops at a conflict |
| `test/audit-state.test.ts` | the audit state comes from the service: a drift is an incident, an alignment settles the requirement, an outdated audit says nothing |
| `test/review-kinds.test.ts` | the two human reviews are recorded apart, `unreviewed` says what SRQ-REQ-071 says, and the rollup and `reqcoon show` name the kinds separately |
| `test/review-kinds-panel.test.ts` | the detail window shows the verdict of the human beside the verdict of the agent, and the filters name the kinds separately |
