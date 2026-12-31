---
title: "UC-REQ-004 — Monitor the tests and the work on my products"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# UC-REQ-004 — Monitor the tests and the work on my products

> **Status:** Partly built. No system version can be chosen for the test results.
>
> **Required by:** [PRQ-REQ-003](../intent/PRQ-REQ-003-tests-and-work-can-be-monitored.md)
>
> **Realised by:** `src/core/rattorney-bridge.ts`, `src/core/functional-test-results.ts`, `src/core/release.ts`, `src/ui/page.ts`
>
> **Needs before it can be realised:** the test results of a chosen system version, and both kinds of test for one system version

## The story

Two agents work on the tools. *reqcoon shows which requirements they are working on, and that one
test failed. The developer does not have to ask them.*

## Actors

developer (primary)

## Trigger

The developer wants to know what is happening on a product.

## Precondition

The product is registered (UC-REQ-005), and its work and test results are on record.

## Basic flow

1. The developer opens the product in reqcoon, and chooses a system version.
2. reqcoon shows the ongoing work and the requirements that it belongs to.
3. reqcoon shows the latest unit and deployment test results, the audit reports and the release notes
   of this system version.
4. The developer sees what is being worked on, and which tests failed.

## Alternative flows

- **2a. The work names no requirement:** reqcoon shows it only for its project, if the project is
  known. Continues at step 3.
- **3a. Something is missing for this system version:** reqcoon says so, and does not use
  that of another one. Continues at step 4.

## Postcondition

**After success:** The developer knows the recorded state of the work and the tests.

**If it fails:** Monitoring has not changed or stopped any work.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | Ongoing work is shown with its requirements | test |
| 2 | The latest results of both kinds of test are shown for a chosen system version | test (planned) |
