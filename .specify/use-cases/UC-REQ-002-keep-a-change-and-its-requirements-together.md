---
title: "UC-REQ-002 — Keep a change and its requirements together"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# UC-REQ-002 — Keep a change and its requirements together

> **Status:** Partly built. Agents can look up the requirements of a change, but they are not provided when it starts.
>
> **Required by:** [PRQ-REQ-001](../intent/PRQ-REQ-001-requirements-and-what-was-built-stay-aligned.md)
>
> **Realised by:** `src/core/query.ts`, `src/core/report.ts`, `src/core/elements.ts`, `src/bridge/`, `src/cli.ts`
>
> **Needs before it can be realised:** providing the requirements when a change starts

## The story

the developer asks for a change to a tool, and does not want to look up which requirements, tests and pages
it affects. *The agent gets them first, and updates them together with the code.*

## Actors

developer (primary) · agent · rizzstructions (shows the chain to the agent) · reqoncile (audits)

## Trigger

The developer asks for a change in a registered project.

## Precondition

The project has requirements that are linked to its files.

## Basic flow

1. The agent starts the change.
2. reqcoon provides the requirements that it affects, with their whole chain and their linked code, tests and documentation.
3. The agent makes the change.
4. reqcoon provides everything that is connected to a changed file, and rizzstructions shows it to the agent.
5. The agent updates the requirements, tests, links and documentation that the change affects.
6. reqcoon reports any missing linked files, orphan code, or undocumented config parts, and shows the new state.

## Alternative flows

- **2a. No requirement matches:** The agent tells the developer. A new requirement needs the
  developer's decision. Continues at step 3, or ends without a change.
- **4a. No requirement covers the changed file:** rizzstructions warns the agent, and reqcoon shows the
  file. Continues at step 5.
- **5a. Code and requirement contradict each other:** The agent reports it. It does not change the
  requirement only to make it match the code. The developer decides. Continues at step 5, or ends
  with an alignment finding.
- **6a. An audit finds that something else may have to change:** reqcoon shows it in the result of
  the audit. It does not block the work. Ends with an alignment finding.

## Postcondition

**After success:** The change and the affected requirements, tests and documentation match, as far as it is known.

**If it fails:** The alignment findings that reqcoon and reqoncile found are shown. The work is not blocked.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | An agent gets the affected requirements, with their chain and their linked files, when a change starts | test (planned) |
| 2 | Code files that no requirement covers are shown | test |
| 3 | Parts of a configuration that no use case covers are shown | test |
