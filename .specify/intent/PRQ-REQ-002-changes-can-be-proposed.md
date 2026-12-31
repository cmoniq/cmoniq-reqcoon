---
title: "PRQ-REQ-002 — Changes can be proposed"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# PRQ-REQ-002 — Changes can be proposed

> **Vision:** [VIS-REQ-001](../vision/VIS-REQ-001-living-alignment-from-vision-to-verification.md)

## Statement

It shall be possible to propose changes to a product.

## Rationale

the developer wants to work on projects through reqcoon: change what a product should do, and let an agent
work it out. Today, each change has to be explained to an agent in a chat.

## Scope

**In scope:** proposing a change, seeing it next to what is there today, and deciding about it. The
developer and agents can propose changes. **Only the developer can accept them.** A proposal by
an agent does not interrupt the developer, can be ignored, and blocks nothing.

**Not in scope:** the work on an accepted change (`rattorney`); bringing it to `main` and publishing
it (the workspace release pipeline).

## Success evidence

A change can go from the proposal to the decision in reqcoon. **Not built yet.**
