# reqcoon & reqoncile Offline Mode: Snapshot, Outbox, and Auto-Sync

**Status:** Adopted on 2026-12-03 (mirrors `08_devOps_projects/rattorney/docs/offline-mode.md`); extended on 2026-12-04 with the records of the service (`records`).
**Scope:** Local offline cache and automatic reconnect sync for reqcoon's records (`records`, `audits`, `tasks`, `test-results`, `reviews`).

## 1. The Offline Promise

- **The remote reqcoon service (when configured) is the single authority.** The local cache is never a second store of record: it holds a **disposable snapshot** (what to read) and a **durable outbox** (what to write on reconnect). When no remote service is configured (`REQCOON_RECORDS_URL` unset), records live locally in `.reqcoon/records.db`.
- **Work continues seamlessly while the remote service is offline.** `reqoncile` registers its audit reports and reconciliation tasks through `reqcoon`; when the remote service is unreachable, `reqcoon` writes them atomically to the local outbox and overlays them immediately in `reqcoon report` and `reqcoon ui`.
- **Automatic sync on reconnect.** Whenever `reqcoon` contacts a configured service (`REQCOON_SERVICE_URL`) — during a write, on `reqcoon sync`, or on a best-effort check — it drains the pending outbox in creation order (`seq`) and refreshes the snapshot.

## 2. Cache Layout

Stored outside the repository under `$XDG_CACHE_HOME/reqcoon/` (or `$REQCOON_CACHE_DIR`), with `0700` directories and `0600` files:

```text
~/.cache/reqcoon/
  snapshots/<service-fingerprint>/
    .sync.lock
    records.json
    audits.json
    tasks.json
    test-results.json
    reviews.json
  outbox/
    seq.json
    records/<encoded-id>.json
    audits/<encoded-id>.json
    tasks/<encoded-id>.json
    test-results/<encoded-id>.json
    reviews/<encoded-id>.json
```

- **Snapshot** is shared across checkouts pointing at the same service URL (`snapshots/<service-fingerprint>/`).
- **System versions in the snapshot** are kept the way the last reading brought them: every one with its project, commits, name and date, and the content only of the ones that the answers need ([records-clients.md](records-clients.md) §4.1). An older system version that is selected offline is therefore shown without its content, and the view names that as missing.
- **Shared outbox** lives at `~/.cache/reqcoon/outbox/` (100% parity with `rattorney`'s shared work-item outbox, and works seamlessly even when `REQCOON_SERVICE_URL` is unset while offline and set later on reconnect): a new offline session in another worktree immediately sees audits, tasks, reviews, and records queued offline by earlier sessions, with one file per record written atomically.
- **Automatic lockfile-guarded sync:** `tryAutoSync()` uses single-flight + `.sync.lock` (matching `rattorney`) so concurrent processes never double-replay. `reqcoon sync`, `reqcoon cache-status`, and `replayQueuedRecords()` also scan any legacy `checkouts/*/outbox/` directories so nothing queued before this layout is ever stranded.
- **Atomic temp-file cleanup:** `writeJsonAtomic()` unlinks its `.tmp-<pid>-*` staging file on error and sweeps dead-PID `.tmp-*` siblings on write while sparing live writers so crashed processes never leave orphaned multi-hundred-megabyte snapshot files behind.

## 3. Replay & Conflict Rules

| Collection | Mutability | Replay Rule |
|---|---|---|
| `records` | Immutable — the id of a record is the hash of its content (`SRQ-REQ-063`) | Idempotent `putRecord` into the service of the records. A record that is already there changes nothing. |
| `audits` | Immutable (`SRQ-REQ-063`) | Idempotent `PUT`. Never conflicts; already-present records count as applied. |
| `tasks` | Derived per system/id | Idempotent `PUT`. |
| `test-results` | Immutable (`SRQ-REQ-063`) | Idempotent `PUT`. |
| `reviews` | Mutable (human verdict) | Guarded by `If-Match` revision precondition. If the remote server returns `409 Conflict`, the entry is **parked** (`state: "parked"`) with both versions (`boardValue` and `refusedValue`) — never silently overwritten. |

## 4. Remote Service HTTP Contract

The client (`src/store/remote.ts`) speaks a minimal JSON HTTP protocol to `$REQCOON_SERVICE_URL` (optional bearer token via `$REQCOON_SERVICE_TOKEN`):

- `GET /healthz` → `200 OK`
- `GET /api/records/:collection` → `{ records: Array<{ id: string; rev?: string; value: unknown }> }`
- `PUT /api/records/:collection/:id` (with optional `If-Match: <rev>`) → `{ id: string; rev?: string; value: unknown }` (or `409 Conflict` with `{ boardRev?, boardValue?, reason? }`)

## 5. The Records of the Service (D61)

The clients of the records — the Cockpit, the command line, the agents — reach the service
of the records at `$REQCOON_RECORDS_URL` ([records-clients.md](records-clients.md)). The
local cache serves them while that service is not there:

| Situation | What the client does |
|---|---|
| the service answers | it reads the records from the service, keeps a copy in the snapshot of the local cache, and replays the records that waited before it reads; the MCP server keeps its records in its own memory and writes no copy |
| the service is not there or cannot be reached | it reads the snapshot of the local cache with the records of the outbox on top of it; the records are `available` and the reason says that they come from the cache |
| no service is named at all | the records live in the local store of the workspace — `.reqcoon/records.db` — and the client reads and writes them there (SRQ-REQ-080) |
| a service is configured, cannot be reached, and no local cache exists yet | the records are **unavailable** — never missing, never an empty list |
| a record cannot be delivered | it waits in the outbox of the checkout (`records`), and it is delivered as soon as the service answers — or when `reqcoon sync` is run |

The records of the `records` collection are the records of the service, unchanged: the id of
a record is the hash of its content, so a delivery that is repeated changes nothing.

## 6. CLI Commands

- `reqcoon record-audit --root <dir> --system <id> [--audits-file <path>] [--tasks-file <path>] [--records-file <path>] [--json]` — registers `reqoncile` outputs into the reqcoon store (writes online + drains outbox if reachable, or queues in outbox when offline). The `--records-file` names a file with the records of the service of the records (`{"records": [...]}` or a plain list): each record is checked against the rules of the service first, persisted directly into the workspace's local SQLite store (`.reqcoon/records.db`) when `REQCOON_RECORDS_URL` is unset (`SRQ-REQ-080`), or queued in the durable outbox when a remote service is configured and unreachable (`SRQ-REQ-064`).
- `reqcoon cache-status [--root <dir>] [--json]` — reports configured service URL, snapshot age, pending outbox count, and parked conflicts across all checkouts under the cache root.
- `reqcoon sync [--root <dir>] [--dry-run] [--json]` — pulls the latest snapshot from the remote service and replays pending outbox entries across every checkout (including deleted worktrees). The queued records of the service of the records — the human reviews of the requirements among them — are delivered to that service as well: they speak another protocol, so the client of the records delivers them, not the legacy sync client (SRQ-REQ-064). The JSON carries them under `records`: `written`, `pending` and `parked`, with the `reason` when no service of the records is configured — the records keep waiting until it is.

The records of the service have their own tool:

- `reqcoon-records switch rehearse [--json]` — rehearses the switch from the old reviews to the service against invented data: the fault of every step, the way back that keeps the records, the one-writer rule.
- `reqcoon-records switch compare --reviews <dir> [--reviews <dir>] [--json]` — compares the old reviews with the records of the service and prints counts and ids; it writes nothing.

## 7. The handover into the service

When handing queued outbox records over to the records service:

- a queued record is delivered to the service one at a time;
- the id of a record is the hash of its content, so a record that is delivered twice
  changes nothing the second time — the handover happens **exactly once**;
- a record the service refuses is parked with its reason and stays in the outbox until
  someone decides what happens to it;
- after the handover the record lives in the service, and the outbox is not a store of
  record: the backup of the service carries it.

## 8. Live deployment verification

Verified on 2026-12-27 against a live deployed remote `reqcoon-records` service (`SRQ-REQ-064`)
using an isolated `REQCOON_CACHE_DIR`: writing a `human-requirement-review` against an
unreachable endpoint queued it durably in the outbox (`outcome: "queued"`),
`reqcoon cache-status --json` reported `pending: 1`, offline fallback read overlaid the queued
record with `available: true`, and `reqcoon sync --json` against the reachable remote records
service delivered it cleanly (`written: 1, pending: 0, parked: 0`) with verified live read-back
(synthetic smoke-test record purged afterward).
