---
title: "UC-REQ-008 — Install, integrate into Cmoniq, and manage optional telemetry for reqcoon"
draft_state: ai-generated
verified: 2026-12-27
ai_reason: "Approved by the developer (1A, 2026-12-27) from 06_agents_working_directory/process-review/drafts/2026-12-27-spec-reconciliation-cluster-requirements-v2.md."
---

# UC-REQ-008 — Install, integrate into Cmoniq, and manage optional telemetry for reqcoon

> **Status:** Built.
>
> **Required by:** [PRQ-REQ-001](../intent/PRQ-REQ-001-requirements-and-what-was-built-stay-aligned.md)
>
> **Realised by:** `src/cli.ts`, `src/lifecycle/`, `src/rizzplay.ts`, `src/telemetry/`

## The story

A developer installs or updates `reqcoon` so `rizzstructions` can refresh and adopt the `reqcoon` rizzplay automatically via `cmoniq-tools.json`, optionally manages default-off telemetry or voluntary feedback, and can cleanly remove `reqcoon` with `uninstall [--purge]`.

## Actors

developer (primary) · coding agent · `rizzstructions` · Cmoniq tools registry

## Trigger

The developer or an agent runs `reqcoon init`, `update`, `doctor`, `uninstall`, `telemetry`, or `feedback`.

## Basic flow

1. On `reqcoon init --yes` or `reqcoon update`, reqcoon exports a rizzplay push function compiling and writing the `reqcoon` rizzplay into the rizzplay store through `@cmoniq/cmoniq-rizzler` and records `pushFunction` in `tools.reqcoon` of `cmoniq-tools.json`, so rizzstructions can invoke the registered push function of reqcoon to refresh and adopt reqcoon without failing `rizzstructions doctor` (`SRQ-REQ-092`).
2. On `telemetry` and `feedback`, `reqcoon` keeps network pulses off by default, reports telemetry status in `doctor --json`, sends opt-in daily/uninstall pulses only when enabled, records local usage counts, and clears `installId` when `reqcoon uninstall --purge` removes the last registered Cmoniq tool (`SRQ-REQ-093`).

## Postcondition

**After success:** `reqcoon` is registered for `rizzstructions` adoption without failing `rizzstructions doctor`, and optional telemetry stays off unless explicitly enabled.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | reqcoon exports a rizzplay push function compiling and writing the reqcoon rizzplay through `@cmoniq/cmoniq-rizzler` and records `pushFunction` in `tools.reqcoon` on `reqcoon init --yes` and `reqcoon update` | `test/telemetry-cli.test.ts` |
| 2 | `reqcoon telemetry`/`feedback`, `doctor --json`, opt-in daily/uninstall pulses, `--purge` cleanup, and local usage counts work with zero network while off | `test/telemetry-cli.test.ts` |

Covered by `SRQ-REQ-092` and `SRQ-REQ-093` in [the system requirements](../system-requirements/reqcoon.md).
