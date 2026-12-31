---
title: "PRQ-REQ-001 — Requirements and what was built stay aligned"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# PRQ-REQ-001 — Requirements and what was built stay aligned

> **Pillars:** 3 — Requirements ↔ Features, and 4 — Specification ↔ Implementation
>
> **Vision:** [VIS-REQ-001](../vision/VIS-REQ-001-living-alignment-from-vision-to-verification.md)

## Statement

The requirements, implementation, tests, and documentation of each project shall stay aligned.

## Rationale

Agents change code quickly. If the requirements, tests and documentation do not change with it,
nobody can tell any more what a project should do, or whether it does it. The developer wants to work on the
projects through their requirements, so they have to be reliable.

## Scope

**In scope:** connecting requirements with code, tests and documentation; showing their states, for
the current work and for a chosen system version; differences and missing links; finding the requirements
of a change; the optional review by the developer.

**Not in scope:** blocking commits or work; changing the files of a project; judging whether
everything in the chain really fits together (reqoncile); requests and tasks (`rattorney`); the time
at which an agent gets an instruction (rizzstructions). Proposing changes is covered by
[PRQ-REQ-002](PRQ-REQ-002-changes-can-be-proposed.md), and monitoring by
[PRQ-REQ-003](PRQ-REQ-003-tests-and-work-can-be-monitored.md).

## Success evidence

reqcoon shows no missing files, no code without a requirement and no outdated agentic state. Every
alignment gap that the developer finds before reqcoon does is a sign that this does not hold.
