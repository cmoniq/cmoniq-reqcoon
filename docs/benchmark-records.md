# Benchmark records protocol (`SRQ-REQ-083`, `SRQ-REQ-084`)

This page connects `reqcoon`'s benchmark record requirements (`SRQ-REQ-083` and `SRQ-REQ-084`)
to the canonical `benchhound` contract bundle without duplicating schemas.

## Canonical contract bundle

- [Storage, identity and lifecycle](../../benchhound/docs/contracts/v1/storage.md)
- [Interfaces, comparisons and reports](../../benchhound/docs/contracts/v1/interfaces.md)
- [JSON Schema for stored records](../../benchhound/docs/contracts/v1/records.schema.json)
- [Synthetic example](../../benchhound/docs/contracts/v1/example.json)

## Reqcoon-side notes

- **Record kinds:** `benchmark-setup`, `benchmark-run`, and `benchmark-event`. The
  `benchmarkRecordsV1` capability of `POST /records/version` names them — **the capability is
  on**, because the reads work (see below).
- **Record size limit:** The default 1 MiB reqcoon records protocol limit is lifted for the
  `benchhound` records: a benchmark record may be as large as `MAX_BENCHMARK_RECORD_BYTES`
  (8 MiB), and the limit of a request body follows it, because a body carries one record.
  The large binary artifacts stay external and are named by their hash.
- **Query filters:** `listRecords` adds `setupId` (selecting runs) and `runId` (selecting
  events) across both remote and local SQLite stores, preserving pagination and explicit
  delivery status — with the read side of the records (`SRQ-REQ-084`). `BenchmarkRecordsBoundary`
  also accepts `system` + `name` (for resolving canonical tool releases, `SRQ-REQ-089`) and
  `promptId` / `version` / `profile` / `ide` (for `prompt-version` lookups, failing closed on
  peers without `promptVersionsV1`, `SRQ-REQ-090`).
- **Optional version bindings on `benchmark-setup`:** Each task may carry an optional
  `promptVersionId` (`prompt-version:<sha256>`) and each component in `settings.components[]`
  (plus `runner` / `ide`) may carry an optional `systemVersionId` (`system-version:<sha256>`).
  When present, `reqcoon` validates that each referenced record exists, has the right kind, and
  belongs to an authorized system (`SRQ-REQ-090`).
- **Vision prerequisite:** Native versioned vision entities above PRQs are tracked separately
  in rattorney task `t-a22d46`.

## What the service does with them (`SRQ-REQ-083`)

The service stores the three kinds of the contract and keeps the rules of their lifecycle:

- The **shape** of a record is checked against the contract: every field is there, has the
  type of the contract and a field the contract does not know is refused
  (`src/records/benchmark-shapes.ts`).
- The **id of a record is the hash of its whole body** — the kind, the version of the shape
  and the moment are part of it, exactly as the contract names it. The identity of the
  synthetic example of the contract is proved by `test/records-benchmark.test.ts`.
- The **rules of the lifecycle** are checked before the record is stored
  (`src/records/benchmark-rules.ts`): the parent is there, the version the record names is
  one the writer may use, the events of a run keep the order of the run, a key of the run is
  claimed once, and a run that is sealed takes no more events.
- A **delivery of the same record changes nothing** and keeps one record; a delivery that
  contradicts one that is stored is refused as a conflict.
- Only the client **`benchhound`** may write them: it is the evaluator of a benchmark
  ([records-access.md](records-access.md)).

### The capability is on

The answer of `POST /records/version` **names the `benchmarkRecordsV1` capability**: the
reads of the benchmark records work, so a client may be told that they exist.

A client that needs them asks for the capability before it reads. A peer that does not
name it is an **older peer**: the reader fails closed and says that the peer cannot serve
the benchmark records. That is an incompatibility (`schema_version`), and it is never an
outage (`unavailable`) — a peer that cannot be reached is an outage, and the two answers
are never the same.

### The read side

A reader of a benchmark asks for the **runs of a setup**, for the **events of a run** or
for the **records of a system version**, and it walks the pages while there are more
([records-service.md](records-service.md) §6.1, §6.2):

- the filters are the same in the local SQLite store of a workspace and in the service
  over http, and the pages, the order and the cursor are the same;
- a parent that is not there is refused instead of answered with a page of nothing, and a
  parent of a project the caller may not read is refused the same way;
- every record of a page carries the way it reached the store: `stored` when the service
  confirmed it, `queued` when it still waits in the durable outbox of the checkout — and a
  record that waits is **provisional**;
- a store that cannot be reached is an outage and never zero trials.

### The boundary of a client

`openBenchmarkRecords` is the boundary a client of the records reaches the benchmark records
through: it opens the local store of the workspace when no service is configured and the client
of the service when one is, and it answers the same way in both cases. The capability comes
first: a peer that does not name `benchmarkRecordsV1` fails the boundary closed with a
`schema_version`, never with an outage. The boundary writes through `writeRecordsRecord`, so
the client of reqcoon owns the credentials, the access checks and the queuing of a write that
waits in the outbox.

### The replay of an outage

The records that wait in the durable outbox are replayed in the order of their **parents**:
the version a benchmark names, then the setup, then the run, then the events of the run.
The events keep the order they were queued in, because the service refuses an event that
comes before the event it needs. A replayed run is whole.

### The seal of a run

The seal (`finish`) counts the events of the run and hashes their ids: the ids are sorted,
joined with a line feed and hashed with SHA-256, without a trailing line feed. The service
recomputes the seal and refuses a seal that does not match the events it holds. The hash is
computed over the **code units** of the ids, so that the evaluator of a benchmark and the
service agree on it.
