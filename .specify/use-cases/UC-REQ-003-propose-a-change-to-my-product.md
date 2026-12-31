---
title: "UC-REQ-003 — Propose a change to my product"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# UC-REQ-003 — Propose a change to my product

> **Status:** Not built yet.
>
> **Required by:** [PRQ-REQ-002](../intent/PRQ-REQ-002-changes-can-be-proposed.md)
>
> **Realised by:** not built yet
>
> **Needs before it can be realised:** proposals in reqcoon

## The story

the developer wants one of the tools to keep its records for a year. *The proposal in reqcoon shows the old
and the new text, and the developer accepts it.*

## Actors

developer (primary) · agent

## Trigger

The developer or an agent wants to change what a product does.

## Precondition

The product is registered (UC-REQ-005).

## Basic flow

1. The developer or an agent proposes a change.
2. The developer sees it next to the current requirements.
3. The developer accepts or rejects it.

## Alternative flows

- **2a. The developer ignores a proposal by an agent:** It interrupts and blocks nothing. Ends without
  a change.
- **3a. The facts of the proposal have changed before acceptance is stored (online or during offline sync):** reqcoon refuses acceptance and shows it as stale or conflicted. Ends without a change.

## Postcondition

**After success:** It is clear what was decided. The work on an accepted change starts as today, in a chat.

**If it fails:** The existing requirements have not changed.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | The developer and agents can propose changes | test (planned) |
| 2 | A proposal is shown next to the current requirements | test (planned) |
| 3 | Only the developer can accept a proposal | test (planned) |
