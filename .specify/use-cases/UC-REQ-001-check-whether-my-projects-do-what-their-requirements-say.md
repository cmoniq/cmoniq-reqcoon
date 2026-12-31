---
title: "UC-REQ-001 — Check whether my projects do what their requirements say"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# UC-REQ-001 — Check whether my projects do what their requirements say

> **Status:** Partly built. reqcoon shows alignment findings, test results, reviews, and summaries; full chain audits and distinct display of all six state kinds are still in progress.
>
> **Required by:** [PRQ-REQ-001](../intent/PRQ-REQ-001-requirements-and-what-was-built-stay-aligned.md)
>
> **Realised by:** `src/core/report.ts`, `src/bridge/readonly-bridge.ts`, `src/core/functional-test-results.ts`, `src/ui/page.ts`, `src/cli.ts`
>
> **Needs before it can be realised:** audits of the whole chain by reqoncile, with a confidence

## The story

Agents have worked on several projects. The developer wants to know whether each one still does what it
should. *reqcoon shows one requirement whose audit is outdated, and one with a failed test. The developer
looks at the rest only if needed.*

## Actors

developer (primary) · agent (queries and interactive `session-audit` stand-ins) · reqoncile (audits)

## Trigger

The developer wants to know the state of one or more projects.

## Precondition

The projects are registered (UC-REQ-005).

## Basic flow

1. The developer opens reqcoon's web interface or uses the command line.
2. reqcoon reads the requirements, links, test results, reviews, audit reports, and `session-audit` stand-ins of each project.
3. reqcoon shows the six kinds of state, missing linked files, and alignment findings.
4. The developer looks at what interests them.

## Alternative flows

- **1a. An agent asks, not the developer:** It gets the states and alignment findings through the command line. Continues at
  step 2.
- **2a. Something that an audit used has changed:** reqcoon shows the agentic state from that audit as
  outdated. reqcoon does not start an audit. Continues at step 3.
- **2b. A linked test fails or a linked file is missing:** reqcoon shows it on its own. It changes
  neither the agentic state nor the human review. Continues at step 3.
- **2c. There is no audit yet:** reqcoon shows `unaudited`. Continues at step 3.
- **2d. The reqcoon records service cannot be reached:** The command line still shows the requirements of the local
  checkout against the local snapshot, and records stay queued in the outbox (UC-REQ-007).

## Postcondition

**After success:** The developer knows all six kinds of state and alignment findings, and can see which agentic states are outdated.

**If it fails:** reqcoon has not blocked any work or changed the files of a project.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | The agentic state comes from the newest semantic audit across `reqoncile` `audit-report` records and interactive `session-audit` stand-in records, with provenance displayed | test (`test/audit-state.test.ts`, `test/session-audit.test.ts`) |
| 2 | A change to something that an audit used makes its agentic state outdated | test (planned) |
| 3 | The states and alignment findings are available through the command line | test |
