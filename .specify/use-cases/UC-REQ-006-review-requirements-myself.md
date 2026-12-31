---
title: "UC-REQ-006 — Review requirements myself"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# UC-REQ-006 — Review requirements myself

> **Status:** Implemented (`SRQ-REQ-045` human requirement-review and audit-gated alignment-review staleness built).
>
> **Required by:** [PRQ-REQ-001](../intent/PRQ-REQ-001-requirements-and-what-was-built-stay-aligned.md)
>
> **Realised by:** `src/core/report.ts`, `src/core/hash.ts`, `src/core/records-state.ts`, `src/ui/review-rules.ts`, `src/ui/server.ts`, `src/cli.ts`
>
> **Needs before it can be realised:** nothing

## The story

An agent wrote a requirement. *The developer sees why it was written, reads the code and records the
requirement as fulfilled. The agentic state stays what it was.*

## Actors

developer (primary)

## Trigger

The developer wants to review a requirement. This is always optional.

## Precondition

The project is registered (UC-REQ-005).

## Basic flow

1. The developer opens a requirement.
2. reqcoon shows whether it comes from an AI, why it was written, and the agentic requirement review.
3. The developer records a human requirement review: accepted, or disputed with a reason.
4. The developer records a human alignment review: fulfilled or violated.
5. reqcoon shows all four review kinds separately and independently.

## Alternative flows

- **4a. A linked test fails or a linked file is missing:** reqcoon shows it next to the review, and
  still records the review. Continues at step 5.
- **5a. The requirement text changes (or, for a human alignment review, an audit finds an affecting change):** reqcoon shows the affected human review as outdated. Ends with an outdated review.

## Postcondition

**After success:** The review of the developer is recorded.

**If it fails:** The earlier review has not changed.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | A review does not change the agentic state | test |
| 2 | A requirement can be reviewed as fulfilled even when a linked test fails | test |
