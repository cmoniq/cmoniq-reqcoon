# The records of reqcoon: the service and its own database

This page specifies version 1 of the records, their validation checks, and the service
interface. The implementation lives in `src/records/` and is verified by `test/records-*.test.ts`.

## 1. What this is

One remote service backed by one shared database when configured, with workspace-local SQLite and offline outbox support (`UC-REQ-007`, `SRQ-REQ-061`, `SRQ-REQ-064`, `SRQ-REQ-080`, `SRQ-REQ-095`):

- When a remote records service is configured (`REQCOON_RECORDS_URL`), the **service** of reqcoon is the only process that speaks to the shared **database** of reqcoon (`reqcoon_records`, in a CouchDB of its own, with a login of its own). No client receives the database login, and it shares nothing with the database of `rattorney` — not the database, not the login, not the code.
- Live shared reads and writes from clients — the Cockpit, the command line, the agents, `reqoncile`, and scoped readers — go through the HTTP service. While the configured service cannot be reached, clients continue working against the local snapshot and durable offline outbox (`docs/offline-mode.md`, `SRQ-REQ-064`) and replay queued records automatically once the service returns.
- When no remote records service is configured (`REQCOON_RECORDS_URL` unset), clients read and write records directly in the workspace's local SQLite store (`.reqcoon/records.db`, `SRQ-REQ-080`), enforcing the same record validation and client write rights.

The records that live there are the ones the plan names: **system versions, release notes,
audit reports, parallel `session-audit` stand-ins, test reports, human requirement reviews and human alignment reviews**, the
**proposals of new requirement text with the decisions of the developer about them**
(§2.7, §2.8), the **benchmark records** of the v1 contract of `benchhound` (§2.9), and
immutable **prompt versions** (§2.10). What
is *not* in the database: requirements,
use cases, links, code, tests and documentation (they stay in Git), and the tasks, requests
and incidents (they stay in `rattorney`).

## 2. The records

Every record carries:

| Field | Meaning |
|---|---|
| `schemaVersion` | the version of the shape of the record (1) |
| `kind` | which kind of record it is |
| `id` | the identity of the record — see §2.12 |

The thirteen kinds:

### 2.1 System version (`system-version`)

A named configuration of versions that belong together: the exact commit of each repository,
and optionally a **snapshot** of these commits.

| Field | Meaning |
|---|---|
| `system` | the system the version belongs to (`reqcoon`, `board`, …) |
| `commits` | the exact commit of each repository: `{ repository, commit }` |
| `snapshot?` | the snapshot of these commits: nodes with their text, their links and their hashes |
| `name?` | canonical released version name (for example `0.5.0`, added once, unique per `system`) |
| `packageName?` | committed package name from `<project>/package.json` (non-identity metadata) |
| `packageVersion?` | committed package version from `<project>/package.json` (non-identity metadata) |
| `releaseTag?` | canonical release tag (for example `release/reqcoon-v0.5.0`, added once) |

- `HEAD` is stored as the commits that it points to — a branch name is never stored.
- The snapshot holds **no code and no file content**: the nodes, their text, their links and
  their hashes. The machine that has the exact, clean commit creates it.
- **No code and no file content** also means that no material of the workspace travels into the database.

**What may change:** the commits and the snapshot **never**. The name **may be added once**,
and a name that is there never changes and is never removed.

The snapshot is fixed with the **first** write of the system version: a delivery that
brings a snapshot for a system version that has none is refused, because the record would
change. A machine that cannot create the snapshot stores the system version without one,
and the snapshot stays missing — which is shown as missing and not as good.

A snapshot that does not match the one already stored for the same commits is **refused and
shown** — the same commits with two different snapshots is a contradiction, and it is not
resolved silently.

### 2.2 Release notes (`release-notes`)

The text for one system version.

| Field | Meaning |
|---|---|
| `systemVersionId` | the system version the text belongs to |
| `text` | the text itself |
| `author` | who wrote it |
| `writtenAt` | when it was written |
| `supersedes?` | the id of the entry it corrects |

**What may change:** nothing. **A correction is a new entry** that names the old one in
`supersedes`, and the old entry stays.

How the release notes are generated comes later (the syntax of the commit messages). This
chain stores them and shows them.

### 2.3 Audit report (`audit-report`)

The result of one audit. It carries the **two reviews of the agent**: the alignment review
of the nodes and the requirement review of the requirements.

| Field | Meaning |
|---|---|
| `systemVersionId` | the system version the audit ran against |
| `startNode` | the node the audit started from |
| `nodes` | the connected nodes with their hashes: `{ id, kind, hash }` |
| `result` | `aligned` or `drifted` — never anything else: the alignment review of the agent |
| `confidence` | how sure the auditor is, from 0% to 100% |
| `evidence` | the evidence for the result |
| `differences` | each difference with its own evidence and the nodes that may have to change: `{ evidence, nodes }` |
| `requirementReview?` | the requirement review of the agent: `{ verdict, findings, confidence, evidence }` |
| `codeQuality?` | agentic code-quality reviews per linked implementation file: `[{ file, verdict, confidence, evidence, findings, fileHash, conventionsHash }]` (`SRQ-RCL-027`) |
| `auditPhases?` | declarative audit-phase reviews: `[{ auditType, auditPhase, verdict, confidence, evidence, deterministicFindings, findings, model?, promptHash? }]` (`SRQ-RCL-042`) |
| `reqoncileVersion?` | version of `reqoncile` that produced the report |
| `promptHash?` | SHA-256 hash of the prompt sent to the model |
| `model?` | model identifier that answered the audit |
| `auditor` | who audited |
| `auditedAt` | when |

**What may change:** nothing. An audit report is a record of what happened.

The two reviews of the agent are **separate results** of the same act, and each of them has
its own verdict, its own confidence and its own evidence (SRQ-RCL-023). The requirement
review is **optional**: a report without it has not reviewed the requirements, and that is
the *unaudited* of the terms — not a third verdict. Its `verdict` is `sound` or `flawed`,
its `findings` are the findings of the agent and its `confidence` is its own.

Two rules from the plan are part of the shape:

- There is **no `uncertain`**. A failed, stopped or incomplete audit has no report at all.
- The hashes of the connected nodes travel with the report. *Outdated* is **calculated** from
  them and never stored: the same report can be current for one version and outdated for
  another.

**The id of the report is the business of the service.** A client leaves it out; the service
derives it from the content, so a client never has to repeat the rule of the identity. A
client that sends an id anyway has to send the right one.

A report of a *drifted* result names at least one difference — a difference without a
difference is refused.

### 2.3a Interactive `session-audit` stand-in (`session-audit`)

The parallel result of an interactive post-implementation audit recorded by an authorized
agent or developer (`agents`, `cli`, or `developer`), keeping `audit-report` exclusive to
`reqoncile` (`SRQ-REQ-095`).

| Field | Meaning |
|---|---|
| `system` | the system the audit belongs to (required — known both pre-land and post-land) |
| `systemVersionId?` | optional system version the audit ran against (auto-bound post-land when checkout matches a stored snapshot; omitted pre-land) |
| `startNode` | the node the audit started from (requirement ID or project-relative file path) |
| `nodes` | the connected nodes with their deterministic disk hashes: `{ id, kind, hash }` |
| `result` | `aligned` or `drifted` — never anything else |
| `confidence` | how sure the auditor is, from 0% to 100% |
| `evidence` | the evidence for the result |
| `differences` | each difference with its own evidence and the nodes that may have to change (`>= 1` required when `drifted`) |
| `requirementReview?` | optional requirement review (`{ verdict, findings, confidence, evidence }`) |
| `codeQuality?` | optional code-quality reviews per linked implementation file (disk-computed `fileHash`, line-verified findings) |
| `auditPhases?` | optional declarative audit-phase reviews (line-verified `quotes`) |
| `auditor` | who audited |
| `auditedAt` | ISO 8601 timestamp when audited |
| `model?` | optional answering model identifier |
| `sessionId?` | optional interactive session identifier |
| `requestId?` | optional authorizing `rattorney` request identifier |

**What may change:** nothing. Like `audit-report`, a `session-audit` is immutable and
content-addressed. Across `reqcoon report`, `reqcoon show`, the read-only MCP bridge,
system-version views, the Topology Cockpit, and `reqoncile` (`plan-audits`, `audit-changed`,
`status`), a `session-audit` serves as the Layer 2 semantic audit stand-in whenever no
current automated `audit-report` exists for the requirement, while the newest current
`audit-report` takes precedence over any `session-audit` stand-in covering unchanged
artefacts (always preserving audit provenance).

### 2.4 Test report (`test-report`)

The results of one run of the tests.

| Field | Meaning |
|---|---|
| `systemVersionId` | the system version the run was made against |
| `kindOfTest` | `unit` or `deployment` |
| `results` | **all** the results of that one run: `{ name, status, detail? }` |
| `ranAt` | when the run happened |
| `command?` | the command the run made |

**What may change:** nothing.

### 2.5 Human requirement review (`human-requirement-review`)

What the developer decided about the wording and the content of a requirement.

| Field | Meaning |
|---|---|
| `system` | the system the reviewed requirement belongs to |
| `srq` | the requirement that was reviewed — a product requirement, an epic, a use case or a system requirement |
| `status` | `accepted` or `disputed` |
| `reason?` | why the requirement was disputed — **required for a dispute** (SRQ-REQ-068) |
| `reviewedAt` | when |
| `reviewer` | who |
| `srqHash` | the hash of the text the human looked at |

**What may change:** nothing. **A new review is a new entry**, and the old one stays.

The review is **outdated** when the text of the requirement changes — the hash of the text
is compared with the hash of today, and nothing is stored for it (SRQ-REQ-069).

### 2.6 Human alignment review (`human-alignment-review`)

What the developer decided about whether the product fulfils a system requirement, with the
hashes the human looked at.

| Field | Meaning |
|---|---|
| `system` | the system the reviewed requirement belongs to |
| `srq` | the requirement that was reviewed |
| `status` | `fulfilled` or `violated` |
| `reviewedAt` | when |
| `reviewer` | who |
| `note?` | the note of the human |
| `srqHash`, `implHash`, `testHash`, `docHash` | the four hashes the human looked at |

**What may change:** nothing. **A new review is a new entry**, and the old one stays. The
review stays separate from the agentic state: a review is what a human decided, an audit
report is what an agent found.

The review is **outdated** when the text of the requirement changes or when an audit finds
that a change touches it — the hashes are compared with the state of today, and nothing is
stored for it (SRQ-REQ-045).

The two human reviews stay apart: the requirement review and the alignment review never
change each other (SRQ-REQ-070).

### 2.7 Proposal (`proposal`)

A proposal of new requirement text: what an agent or the command line wants to change, and
the text it wants instead.

| Field | Meaning |
|---|---|
| `system` | the system the artefact belongs to |
| `target` | the artefact the proposal changes — a product requirement, an epic, a use case or a system requirement |
| `targetKind` | `PRQ`, `EPI`, `UC` or `SRQ` |
| `newText` | the **exact** new text — the whole text, not a description of it |
| `facts` | the hash of the text the proposal was made on |
| `newHash` | the hash the new text will have when the change lands |
| `proposer` | who proposed it |
| `reason` | why it was proposed |
| `proposedAt` | when it was proposed |

**What may change:** nothing. A proposal is a record of what was proposed, and it never
changes (SRQ-REQ-076).

The **facts** of a proposal are the hash of the text that was there when it was made — they
are never a state of the proposal, and nothing is stored for the staleness. The staleness
is **calculated**: the facts are compared with the hash of the text of the target today,
and a proposal whose facts do not hold any more is stale and cannot be accepted
(SRQ-REQ-074).

The moment of the proposal is not part of its identity: the same proposal made twice is
one proposal, and a repeated delivery changes nothing instead of making a second one.

### 2.8 Proposal decision (`proposal-decision`)

What the developer decided about one proposal.

| Field | Meaning |
|---|---|
| `system` | the system the artefact belongs to |
| `proposalId` | the proposal the decision is about |
| `target` | the artefact the decision is about — the target of the proposal |
| `status` | `accepted` or `rejected` |
| `reason?` | why the proposal was rejected — **required for a rejection** (SRQ-REQ-073) |
| `facts` | the hash of the text the decision was made against |
| `decidedAt` | when |
| `decider` | who decided |

**What may change:** nothing. A decision is a record of what was decided, and it never
changes (SRQ-REQ-076).

The **id of a decision is the proposal**. Two decisions about one proposal therefore carry
the same id with other content, and the second one is refused as a conflict: a decision
applies to one proposal only and is not used again (SRQ-REQ-075).

The service checks a decision against the proposal it is about: the proposal must be
there, the target must be the target of the proposal, and the facts of the decision must be
the facts of the proposal. A decision whose facts are the facts of another text is refused
— the change no longer fits (SRQ-REQ-079).

An **accepted** proposal leaves a human requirement review of the **new** text behind: the
review carries the hash of the new text (`newHash` of the proposal), so it becomes the
current review of the requirement when the change lands (SRQ-REQ-077). A rejection leaves
no review: the decision is the fact, and its reason says why.

### 2.9 The benchmark records (`benchmark-setup`, `benchmark-run`, `benchmark-event`)

The three kinds of the v1 contract of `benchhound`: the **setup** of a benchmark, the **run**
of a setup and the **events** of a run.

The contract itself is not copied here: the fields, the shape and the rules of the lifecycle
are in [benchmark-records.md](benchmark-records.md) and in the bundle of `benchhound` it
points to. What the service adds is the way the records are stored:

- The **id of a benchmark record is the hash of its whole body** — the kind, the version of
  the shape and the moment are part of it (§2.11).
- The service checks the **rules of the lifecycle** before it stores a record: the parent is
  there, the version the record names is one the writer may use, the events of a run come in
  the order of the run, a key of the run is claimed once, and a run that is sealed takes no
  more events (SRQ-REQ-083).
- A **delivery of the same record changes nothing** and keeps one record. A delivery that
  contradicts one that is stored is refused as a **conflict**: the two records claim the same
  key of the run.
- Only the client **`benchhound`** may write them: it is the evaluator of a benchmark
  ([records-access.md](records-access.md)).
- A benchmark record may be **larger than the other records** (`MAX_BENCHMARK_RECORD_BYTES`,
  8 MiB). The large content itself stays outside: an artefact is named by its hash.

The answer of the service **names the capability `benchmarkRecordsV1`**: the reads of the
benchmark records work, so a client may be told that they exist. A client that needs them
asks for the capability first, and a peer that does not name it is an older peer — an
incompatibility, never an outage (§6).

### 2.10 Prompt version (`prompt-version`)

An immutable, versioned prompt definition belonging to a system (SRQ-REQ-090).

| Field | Meaning |
|---|---|
| `system` | the system the prompt belongs to (for example `cmoniq-site` or `benchhound`) |
| `promptId` | logical prompt identifier (for example `discover-cmoniq`) |
| `promptClass` | prompt category (for example `discover`, `install-single`, `functional-trial`) |
| `version` | SemVer version of the prompt (for example `1.0.0`) |
| `profile` | prompt profile/variant (for example `default`, `strict`) |
| `ide` | target IDE/runtime (for example `auto`, `claude-code`, `opencode`, `codex`) |
| `turns` | ordered non-empty list of prompt turns |
| `contentHash` | SHA-256 hex digest of `canonicalJson(turns)` — verified on ingest |
| `expectedPromises?` | optional expected promise IDs asserted by functional trials |
| `toolVersions?` | optional map of tool versions rendered into the prompt |
| `previous` | predecessor `prompt-version:<sha256>` ID (must exist) or `null` |
| `createdAt` | ISO-8601 UTC timestamp (excluded from identity so lockfile syncs are deterministic) |

**What may change:** nothing. Reusing `(system, promptId, profile, ide, version)` for different
content is refused with `409 conflict`; identical redelivery returns `unchanged`. Every prompt is
scanned by `checkRecordsSecrets` before storage. The service advertises `promptVersionsV1` in
`POST /records/version`, and clients requiring prompt versions fail closed with `schema_version`
when talking to an older peer.

### 2.11 The kinds at a glance

| Kind | Identity | What may change |
|---|---|---|
| `system-version` | the commits of the repositories | `name` and `releaseTag` may be added once (unique `(system, name)`) |
| `release-notes` | the whole entry | nothing (a correction is a new entry) |
| `audit-report` | the whole report | nothing |
| `session-audit` | the whole record | nothing |
| `test-report` | the whole report | nothing |
| `human-requirement-review` | the whole entry | nothing (a new review is a new entry) |
| `human-alignment-review` | the whole entry | nothing (a new review is a new entry) |
| `proposal` | the whole proposal without the moment it was made | nothing |
| `proposal-decision` | the proposal it is about | nothing (a second decision is refused) |
| `benchmark-setup` | the whole body | nothing |
| `benchmark-run` | the whole body | nothing |
| `benchmark-event` | the whole body | nothing (a sealed run takes no more events) |
| `prompt-version` | semantic content without `id` and `createdAt` | nothing (unique `(system, promptId, profile, ide, version)`) |

### 2.12 The identity of a record

The id of a record **identifies its content**, so that a repeated delivery is safe by
itself:

```
system-version:<sha256 of the canonical form of { system, commits }>
release-notes:<sha256 of the canonical form of the entry without its id>
audit-report:<sha256 of the canonical form of the report without its id>
session-audit:<sha256 of the canonical form of the record without its id>
test-report:<sha256 of the canonical form of the report without its id>
human-requirement-review:<sha256 of the canonical form of the entry without its id>
human-alignment-review:<sha256 of the canonical form of the entry without its id>
proposal:<sha256 of the canonical form of the proposal without its id and without its moment>
proposal-decision:<sha256 of the canonical form of { system, proposalId }>
benchmark-setup:<sha256 of the canonical form of the body without its id>
benchmark-run:<sha256 of the canonical form of the body without its id>
benchmark-event:<sha256 of the canonical form of the body without its id>
prompt-version:<sha256 of the canonical form of the semantic body without id and createdAt>
```

The canonical form is the JSON with sorted keys and no whitespace — the same rule the
export of `rattorney` uses, so that two stores of the same records produce the same hash.
The commits of a system version are sorted by repository before the hash is taken, so that
two deliveries that list the repositories in another order are the same version.

The service **checks** the id: a record whose id is not the hash of its content is refused.
The rule lives in the service, not in the discipline of whoever writes.

The system version is the one kind whose id does not cover the whole record: its identity is
the commits, because the name and the snapshot may be added later. The id of a system
version never changes when they arrive.

## 3. The checks

The service refuses a record that does not answer these questions. The refusal names the
field, so that the sender can correct its own record.

| Check | Rule |
|---|---|
| the shape | every field of §2 is present and has the type of §2 |
| the kind | `kind` is one of the thirteen kinds of §2 |
| the schema | `schemaVersion` is not newer than this package supports (1) |
| the id | the id is the hash of the content (§2.12) |
| the size | the canonical form of the record is not larger than `MAX_RECORD_BYTES` (1 MiB); a benchmark record may be as large as `MAX_BENCHMARK_RECORD_BYTES` (8 MiB) |
| the enums | `result` is `aligned` or `drifted`; `confidence` is from 0 to 100; `status` of a requirement review is `accepted` or `disputed` and a dispute names its reason; `status` of an alignment review is `fulfilled` or `violated`; `verdict` of an agentic requirement review is `sound` or `flawed`; `kindOfTest` is `unit` or `deployment`; `targetKind` of a proposal is `PRQ`, `EPI`, `UC` or `SRQ`; `status` of a proposal decision is `accepted` or `rejected` and a rejection names its reason |
| the times | every time is an ISO 8601 timestamp |
| the hashes | a hash is a non-empty string; the ids are non-empty strings |
| the repositories | every repository of a system version is named **once** — two commits of one repository are a contradiction |
| the proposal of a decision | a decision names a proposal that is stored, the target of the proposal is the target of the decision, and the facts of the decision are the facts of the proposal (§2.8) |
| the rules of a benchmark | a benchmark record names a parent that is stored, a version that is stored and that the writer may use, and it keeps the order of its run (§2.9) |

A refused record is **not stored**. The answer names the field and says what was expected —
never the whole record, and never anything of the content.

A refused decision is a **conflict**: the decision is about a proposal that is not there, or
about a text that is not the text of the proposal any more. The conflict is shown, and the
decision waits where it was made — in the local outbox, parked as a conflict, when the
service was not there (§2.8, `docs/offline-mode.md`).

## 4. The service interface (version 1)

The interface is versioned, because the service and its clients are released apart:
`RECORDS_PROTOCOL_VERSION = 1`. A call carries its version, and the service refuses a
version it does not know with `schema_version` (422) instead of answering in a way the
client would misread.

### 4.1 The operations

| Operation | What it does |
|---|---|
| `health` | the health of the service and of its store |
| `version` | the version of the interface, the operations this service knows and the capabilities it offers |
| `putRecord` | store one record (§5) |
| `getRecord` | read one record by its id |
| `listRecords` | list records, one page at a time (§6) |

The list of the operations lives in **one** place (`src/records/protocol.ts`), so that the
client and the service cannot drift apart: an operation that exists on one side only is a
call that fails at runtime, and the failure would look like an outage.

The **capabilities** of the service are what it can do beyond the operations of the
interface. The answer of `version` names `benchmarkRecordsV1` (benchmark records read/write)
and `promptVersionsV1` (immutable `prompt-version` records and filtered prompt queries). A
client that needs either capability checks for it before reading: a peer that does not
name it is an **older peer**, and that is an incompatibility (`schema_version`), not an
outage (`unavailable`). The two are never the same answer.

### 4.2 The transport

```
GET  /health         →  the liveness of the service (no access needed)
GET  /health/store   →  the health of the store (access needed)
POST /records/<op>   →  one operation, with the access of the caller
```

Every call but the liveness probe carries the access of the caller. The access says *who*
the caller is; what it may do comes from the table in the code, and every client has an
access of its own (`docs/records-access.md`). Every call but the liveness probe carries
also the version of the interface it speaks, in the header
`x-records-protocol-version`; a call without that header is refused.

A request body larger than `MAX_REQUEST_BYTES` (1 MiB) is refused (`invalid_request`) while
it is read — the body is never read whole into the memory of the service.

### 4.3 The failures

| Kind | Status | What it means |
|---|---|---|
| `invalid_request` | 400 | the request is not understood, or a check refused the record |
| `unauthorized` | 401 | the access of the caller is missing or wrong — the client is not known at all |
| `not_found` | 404 | the record does not exist |
| `forbidden` | 403 | the caller may not do this: the right is missing, or the record belongs to a project the caller may not read |
| `conflict` | 409 | other content under the same id, or a change that lost the race |
| `schema_version` | 422 | the record or the protocol is newer than this package supports |
| `unavailable` | 503 | the database cannot be reached |
| `internal` | 500 | something else went wrong |

The kind decides how the client reads the answer: a conflict is a refusal the caller can
act on, an outage is not. The HTTP status alone would not carry that distinction.

**A record of a project the caller may not read is answered as `not_found`,** not as
`forbidden`: the answer must show nothing of the project — not in the message, not in the
id, not in a count. The message is the same as for a record that was never stored
("the record does not exist"), so that the answer says nothing about the record that is
there and may not be read.

**A failure never contains an access.** The logs and the errors name the record, the field
and the reason — never the token of the caller.

## 5. Writing a record

The service applies the rules of §2 in this order:

1. The **checks** of §3. A refused record is not stored.
2. The **id** of §2.12.
3. The **rules of the kind**:
   - the stored record does not exist → the record is written;
   - the stored record exists and its content is **equal** → the write is **accepted and
     changes nothing**: a repeated delivery stores no second record and is not an error;
   - the stored record exists and its content is **other** → the write is **refused**
     (`conflict`) and the refusal names the record;
   - the **system version** is the one kind whose id does not cover the whole record: its
     commits and its snapshot may not change, and its name may be added once (§2.1).
   - the **decision** about a proposal is the other kind whose id does not cover the whole
     record: its id is the proposal, and a second decision about the same proposal is
     refused (`conflict`) (§2.8).
   - a **benchmark record** is judged by the rules of its lifecycle before it is written:
     the parent has to be there, the version has to be one the writer may use, the events
     have to keep the order of their run, and a key of the run may be claimed once (§2.9).
   - For the other kinds the id **is** the hash of the content. A change of the
     content therefore has another id and is a **new record**: the old one stays, and a
     correction or a new review is a new entry (§2.2, §2.5, §2.6).
4. The **race**: two writers at the same time. The second one finds the record changed and
   is refused (`conflict`). It is never written over the other writer's change.

**An interrupted write stores nothing.** The database writes a document completely or not at
all; a delivery that breaks off after the document was written is answered by the retry as
the repeated delivery of §5.3 — one record, complete, no second one.

## 6. Reading a list

A list is read one page at a time.

| Limit | Value |
|---|---|
| `MAX_LIST_LIMIT` | 200 records per page |
| `DEFAULT_LIST_LIMIT` | 50 records per page |

A request for more than the maximum is **refused** (`invalid_request`) — the limit is
named, not silently applied.

The answer of one page carries:

| Field | Meaning |
|---|---|
| `records` | the records of this page |
| `hasMore` | whether more records may follow |
| `nextCursor?` | the cursor of the next page |

The order is the order of the ids, and the cursor is the last id of the page. A client walks
the pages while `hasMore` is true.

**A list with several pages never leaves a record out unnoticed.** `hasMore` is true whenever
the service cannot prove that the page was the last one — it is never false while records
remain. The service fills a page from as many batches of the database as it takes, so a
filter that matches little does not shorten the page. A client that walks the pages
therefore gets every record, and a client that reads only the first page sees that the
list is not complete.

An **empty page** and a **page that could not be read** are different answers: an empty
page is `records: []` with `hasMore: false`, an outage is the error `unavailable`.

**The system versions without their snapshots.** Every landing stores the whole snapshot of a
project again, so a reading of all system versions gets slower with every landing. A list of
the kind `system-version` with `withoutSnapshots: true` leaves the snapshots out; for any other
kind the flag is refused (`invalid_request`). The client reads the few snapshots it needs with
`getRecord` ([records-clients.md](records-clients.md) §4.1).

The service answers this list from its memory (`src/records/system-version-list.ts`). It reads
the system versions once after its start and takes in every one that it writes afterwards. The
service is the only writer of its database; **after a restore of the database the service needs
a new start**. The rights, the filters, the order and the pages are the ones of every other list.

A service of an older version ignores the flag and lists the system versions whole. The client
gets the same answers then, only slower.

### 6.1 The filters of the benchmark records

A list of the benchmark records is read by the parent it names:

| Filter | What it selects |
|---|---|
| `setupId` | the runs of the setup — only a run carries the setup it belongs to |
| `runId` | the events of the run — only an event carries the run it belongs to |
| `systemVersionId` | the records of the version |
| `name` | `system-version` records matching a canonical release name (combined with `system`) |
| `promptId`, `version`, `profile`, `ide` | `prompt-version` records matching the requested prompt coordinates |

The filters are the same in the **local SQLite store** of a workspace and in the **service**
over http: the pages, the order and the cursor are the same.

**A parent that is not there is refused** (`not_found`), and not answered with a page of
nothing: a page of nothing would say that the setup has no runs, and it has none only
because nobody read them. A parent of a project the caller may not read is refused the
same way, with the same message — the answer says nothing of the project (§4.3).

### 6.2 The delivery of a record

The **client** attaches to every record of a page the way it reached the store
(`src/records/benchmark-reads.ts`):

| Delivery | What it means |
|---|---|
| `stored` | the store holds the record — the service confirmed it |
| `queued` | the record waits in the durable outbox of the checkout — nobody confirmed it yet |

A record that waits is **provisional**: it is there, and it is not final. A result of a
benchmark is never shown as a final one before the service confirmed it.

The cursor walks the **store**: a record that waits does not move the cursor, so the walk
never leaves a confirmed record behind. A record that waits may be named on more than one
page, and the reader takes it out by its id.

## 7. When the database cannot be reached

For the HTTP records service process, CouchDB is the sole backing store. When that database cannot be reached:

- every call to the HTTP service **fails** with `unavailable` (503);
- the service **never** answers with an empty list, and never with "there is nothing";
- the HTTP service process **never** falls back to local files on its own — client-side offline resilience (local snapshot plus durable outbox replay) lives explicitly in the client layer (`docs/offline-mode.md`, `SRQ-REQ-064`), while unconfigured workspaces use `.reqcoon/records.db` (`SRQ-REQ-080`).

The command line shows the records as **unavailable** — never as missing, unaudited or
unreviewed. That is the difference between "the service cannot be reached" and "there is
nothing to show", and the difference matters.

## 8. The comparison with the store and the service of `rattorney`

The patterns of `rattorney` are the ones of this codebase, and they are used here on
purpose:

| Pattern of `rattorney` | Here |
|---|---|
| a `Store` interface with a CouchDB implementation over HTTP+JSON | the same, for the database of reqcoon |
| `init()` and `health()` on the store | the same |
| guarded writes with the revision of the document (`putXIfMatch`) | the same, for every record |
| `ConflictError` for a write that lost the race | `RecordsConflictError` |
| `StoreUnavailableError` for a store that cannot be reached | `RecordsUnavailableError` |
| `SchemaVersionError` for a document that is newer than the package | `RecordsSchemaVersionError` |
| the operation list of the remote service in one file | `src/records/protocol.ts` |
| the error kinds and their HTTP statuses in one file | the same |
| the client that translates the answer of the service back into the interface | the same |

What is **different**, on purpose:

- the **database is its own** (`reqcoon_records`), with its own login — the database of
  `rattorney` is not reachable from here;
- the **code is not shared**: `alignment-cockpit` does not import `request-contract-attorney`
  and does not use its store at runtime. The two services are released apart;
- the records are **immutable by kind** — `rattorney` updates its tasks in place, the
  records of reqcoon never change (except the name of a system version);
- the **service is the only writer**: a client of `rattorney` may hold a database
  credential in a test; a client of reqcoon never does.

## 9. The code and the tests

The code of this page lives in `src/records/` and is written to it:

| File | What it holds |
|---|---|
| `protocol.ts` | the version of the interface, the operations, the failure kinds and their statuses, the limits |
| `record-kinds.ts` | the kinds of record and the content the id of a record is taken over |
| `model.ts` | the canonical form, the identity of a record, the rules of §5 |
| `session-audit-model.ts` | the shape and content-addressed identity of interactive `session-audit` stand-in records (§2.3a) |
| `session-audit-nodes.ts` | deterministic chain-node resolution and disk hashing for `session-audit` records |
| `session-audit.ts` | disk line-citation verification, committed-version binding checks, and `session-audit` record assembly |
| `review-model.ts` | the shapes of the four reviews: the two of the humans as records, the two of the agent as the results of an audit |
| `proposal-model.ts` | the shapes of the proposal and of the decision about it, and the rules of their identity (§2.7, §2.8) |
| `shapes.ts` | the fields of every kind and their checks |
| `review-shapes.ts` | the checks of the four reviews |
| `proposal-shapes.ts` | the checks of the proposal and of the decision |
| `proposal-rules.ts` | the rules of the service about a decision: the proposal it is about, and the review of the new text an acceptance leaves behind |
| `benchmark-model.ts` | the three kinds of a benchmark and the rule of their identity (§2.9) |
| `benchmark-event-model.ts` | the six events of a run and their fields (§2.9) |
| `benchmark-fields.ts` | the checks of the fields of the benchmark records (§2.9) |
| `benchmark-settings.ts` | the checks of the settings of a run (§2.9) |
| `benchmark-parts.ts` | the checks of the parts of a benchmark record: the task, the expectation, the artefact, the price, the timings (§2.9) |
| `benchmark-shapes.ts` | the checks of the setup and of the run (§2.9) |
| `benchmark-attempt-shapes.ts` | the checks of the events of an attempt (§2.9) |
| `benchmark-finish-shape.ts` | the check of the seal of a run (§2.9) |
| `benchmark-rules.ts` | the rules of the lifecycle of a benchmark: the parent, the version and the uniqueness of a key (§2.9) |
| `benchmark-event-rules.ts` | the rules of the events of a run: their order and the seal of the run (§2.9) |
| `benchmark-verdict.ts` | the verdict the rules answer with and the check of the version a record names (§2.9) |
| `benchmark-reads.ts` | the read side of the benchmark records: the filters, the delivery of a record and the provisional ones (§6.1, §6.2) |
| `legacy-record.ts` | the record of the old name of the review, mapped to the name the service knows now |
| `validation.ts` | the checks of §3 in the order of the rules |
| `errors.ts` | the failures of the service, one class per kind |
| `store.ts` | the store of the records, the interface and its types |
| `list-request.ts` | what a client asks for when it wants a list, and the checks of it (§6) |
| `list-filter.ts` | the filter of a list, the same for the database and for the memory of the service (§6) |
| `system-version-list.ts` | the system versions without their snapshots, in the memory of the service (§6) |
| `couchdb-store.ts` | the store on the CouchDB of reqcoon, with its own database and login |
| `sqlite-store.ts` | the workspace-local SQLite records store (`.reqcoon/records.db`) when no remote service is configured (`SRQ-REQ-080`) |
| `offline-cache.ts` | client-side local snapshot and durable offline outbox while a configured service is unreachable (`SRQ-REQ-064`) |
| `records-sync.ts` | client-side outbox replay and conflict parking when the remote service returns (`SRQ-REQ-064`) |
| `service.ts` | the rules of §5 and §6, and nothing else |
| `http-service.ts` | the transport of §4.2 |
| `needed-records.ts` | the reading of the clients: the records with only the snapshots that the answers need ([records-clients.md](records-clients.md) §4.1) |
| `client.ts` | the client that the Cockpit, the command line and the agents will use |
| `serve.ts` | the service as a process: it holds the login of the database and gives nothing of it away |
| `switch.ts` | the switch from the old reviews to the service, its steps and the way back |
| `switch-world.ts` | the world of the real switch: the old reviews, the service and the queued records |
| `switch-rehearsal.ts` | the rehearsal of the switch with invented data |

The tests are in `test/records-*.test.ts`:

| Test | What it proves |
|---|---|
| `records-model.test.ts` | the identity of a record, the rules of every kind, the checks that refuse a record |
| `records-review-kinds.test.ts` | the four reviews: the two of the humans are written by the developer, the two of the agent ride on the audit report of reqoncile |
| `session-audit.test.ts` | `session-audit` validation, role access, SQLite/HTTP/outbox persistence, strict programmatic `systemVersionId` checks, current `audit-report` precedence, and Layer 2 stand-in semantics (`SRQ-REQ-095`) |
| `session-audit-cli.test.ts` | `reqcoon session-audit` CLI dry-run, local SQLite recording, post-land auto-binding with uncommitted `UC`/`EPI` guard, line-citation verification, and fail-loud refusals (`SRQ-REQ-095`) |
| `records-service.test.ts` | every kind of record against a **real CouchDB** in a container: the immutability, the repeated delivery, the race, the interrupted write, the pages of a list, the limits |
| `records-outage.test.ts` | an unreachable database is an error and never an empty result |
| `records-http.test.ts` | the transport, the version of the interface, the access, and the client that speaks them |
| `records-serve.test.ts` | the service as a process: it refuses to start without the login of the database and without the access directory, and it answers its health |
| `records-switch.test.ts` | the switch: the fault of every step, the rollback that keeps the records, the one-writer rule |
| `proposal-records.test.ts` | the proposal and the decision in the service: the rights, the immutability, the stale proposal, the one decision per proposal, the review of the new text an acceptance leaves behind |
| `records-benchmark.test.ts` | the benchmark records in the service: the identity of the contract, the shape and the storage of the fixture (§2.9) |
| `records-benchmark-rules.test.ts` | the rules of the lifecycle of a benchmark: the parent, the version, the order of the events, the uniqueness of a key and the seal of the run (§2.9) |
| `records-benchmark-store.test.ts` | the benchmark records through the local store and through the service: a repeated delivery keeps one record (§2.9) |
| `records-benchmark-schema.test.ts` | the schema of the contract of the benchmark records: the variables of a setup are named once, a limit of time is at least one millisecond and a record of another version is refused (§2.9) |
| `records-benchmark-read.test.ts` | the read side of the benchmark records: the pages by setup and by run, the right of the caller, the missing parent, the capability, the outage and the replay of an outage (§6) |
| `proposal-cockpit.test.ts` | the proposal in the Cockpit: it stands next to the text of today, the decision of the developer, and the decision that waits in the outbox and is parked as a conflict |

The container of the tests belongs to this chain: it carries the name `reqcoon-records-`,
it has its own network, its own port on the loopback and its own credentials, and it is
removed again when the tests end. The test never touches the database of the machine.

## 10. The service as a process

The service runs as a process of its own, next to the database it owns:

```
reqcoon-records serve [--host <address>] [--port <port>] [--endpoint <url>] [--access-dir <dir>]
```

The login of the database is read from the environment and never from the command line,
so that it never shows in the process list of the server:

| Name | What it holds |
|---|---|
| `REQCOON_RECORDS_COUCHDB_USER` | the user of the database of the records |
| `REQCOON_RECORDS_COUCHDB_PASSWORD` | the password of the database of the records |
| `REQCOON_RECORDS_COUCHDB_ENDPOINT` | where the database lives, for example `http://couchdb:5984` |
| `REQCOON_RECORDS_DATABASE` | the database of the records (`reqcoon_records`) |
| `REQCOON_RECORDS_PORT` | the port the service listens on |
| `REQCOON_RECORDS_HOST` | the address the service listens on |
| `REQCOON_RECORDS_ACCESS_DIR` | the directory the accesses of the clients live in |

The service refuses to start without the login of the database and without the access
directory: a service that starts without them would answer everybody the same, and a
login that disappears silently is no login.

The stack of the service — its own database, its own network, no port of the database on
the host — lives in the deployment repository of the server
(`configs/reqcoon-records-stack/compose.yaml`).

## 11. Live deployment & cutover verification

Verified on 2026-12-27 against a live deployed `reqcoon-records` + CouchDB 3.5.3 service:

- **Shared records service cutover (`SRQ-REQ-061`):** `reqcoon-records` and CouchDB 3.5.3 run
  healthy as the sole records writer across `system-version`, `audit-report`, `test-report`,
  `release-notes`, `human-requirement-review`, `human-alignment-review`, and `prompt-version`.
  Read-only `reqcoon` Cockpit containers query `reqcoon-records` over HTTP, and
  `reqcoon-records switch compare` confirmed `0` unmigrated legacy reviews and `0` conflicts
  against legacy file-backed review state.
- **Live human requirement reviews (`SRQ-REQ-067`):** verified end-to-end storage, read-back,
  and idempotent redelivery of `accepted` and `disputed` (with recorded `reason`)
  `human-requirement-review` records, plus live `invalid_request` refusal of `disputed`
  without a `reason` (synthetic smoke-test records purged cleanly afterward).
