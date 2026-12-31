---
title: "UC-REQ-007 — Persist records durably and keep working offline via the records service"
draft_state: ai-generated
verified: 2026-12-10
ai_reason: "Extracted from cross-tagged records-service SRQs during Wave B2 review (2026-12-10)."
---

# UC-REQ-007 — Persist records durably and keep working offline via the records service

> **Status:** Partly built. The records service, access control, local snapshot, durable outbox, and reconnect auto-sync are implemented; full board deployment and end-to-end proposals sync are still in progress.
>
> **Required by:** [PRQ-REQ-001](../intent/PRQ-REQ-001-requirements-and-what-was-built-stay-aligned.md)
>
> **Realised by:** `src/records/`, `src/store/`, `src/cli-offline.ts`

## The story

The developer reviews requirements or runs `reqoncile` on a workstation while the remote server is unreachable. *Clients keep reading the local snapshot and queueing new reviews, audit reports, or proposal decisions in the durable outbox, syncing automatically once the reqcoon records service returns—while all live access goes exclusively through the records service into one shared database.*

## Actors

developer (primary) · clients (`reqcoon` CLI, web interface, `reqoncile`, `reqflect`, agents)

## Trigger

A client reads or writes records (`audit reports`, `session-audit` stand-ins, `test reports`, `human reviews`, `system versions`, `release notes`, or `proposals`), locally without a configured service, online against the records service, or while the records service is unreachable.

## Precondition

The client is configured to use the reqcoon records service.

## Basic flow

1. A client reads or writes a record through the reqcoon records service.
2. The records service checks client access and stores or returns the record from the single shared database.

## Alternative flows

- **1a. The reqcoon records service cannot be reached:** the client reads against the local snapshot and queues writes (including reviews, audit reports, and proposal decisions) in the durable local outbox.
- **1b. The reqcoon records service becomes reachable again:** queued records sync automatically from the outbox to the service.
- **1c. No records service is configured (`REQCOON_RECORDS_URL` unset):** the client reads and writes records directly in the workspace's local SQLite store (`.reqcoon/records.db`), including `reqcoon session-audit` and `reqcoon record-audit --records-file`, enforcing the same validation and client write rights.

## Postcondition

**After success:** all live records reside in one shared database accessed only through the reqcoon records service, and offline work never loses records or blocks the developer.

## Acceptance criteria

`test/records-service.test.ts`, `test/records-access.test.ts`, `test/records-http.test.ts`, `test/offline-cache.test.ts`, `test/offline-records.test.ts`, `test/offline-shared-autosync.test.ts`, `test/records-local-store.test.ts`, `test/session-audit.test.ts`, and `test/session-audit-cli.test.ts` cover `SRQ-REQ-061`, `SRQ-REQ-064`, `SRQ-REQ-080`, and `SRQ-REQ-095`.
