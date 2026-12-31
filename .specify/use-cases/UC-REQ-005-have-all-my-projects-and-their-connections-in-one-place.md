---
title: "UC-REQ-005 — Have all my projects and their connections in one place"
draft_state: ai-generated
verified: 2026-11-30
ai_reason: "Written from the proposal and the wording that the developer approved on 2026-11-29 and 2026-11-30, but not yet reviewed as a page."
---

# UC-REQ-005 — Have all my projects and their connections in one place

> **Status:** Built, but not every requirement has a complete proof.
>
> **Required by:** [PRQ-REQ-001](../intent/PRQ-REQ-001-requirements-and-what-was-built-stay-aligned.md)
>
> **Realised by:** `src/core/manifest.ts`, `src/core/parser.ts`, `src/core/rizzstructions-bridge.ts`, `src/ui/page.ts`, `src/ui/info-gallery.ts`
>
> **Needs before it can be realised:** nothing

## The story

the developer starts a new project. *After it is registered, it stands next to the other projects, with its
requirements, its dependencies, its documentation and its instructions.*

## Actors

developer (primary)

## Trigger

The developer wants to add a project, or to see how the projects are connected.

## Precondition

The project has requirements in Markdown pages.

## Basic flow

1. The developer registers the project in one central place, without changing its repository.
2. reqcoon reads its requirements.
3. reqcoon shows the project with its requirements and its registered connections (dependencies with reasons, documentation links, and connected rizzstructions instructions).
4. The developer looks up a shared term or requirement to see which requirements depend on each other across projects.
5. The developer selects a node in the graph, and reqcoon keeps all visible nodes on the canvas while showing the connected lineage at full opacity, dimming sibling nodes lightly, and dimming other branches more strongly.

## Alternative flows

- **1a. The requirements are not in `./.specify`:** The registration names the other folder. Continues
  at step 2.
- **3a. The developer does not know a part or a symbol:** reqcoon explains it. Continues at
  step 5.

## Postcondition

**After success:** The project and its connections can be seen next to the other projects.

**If it fails:** The repository of the project has not changed.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| 1 | Requirements are read from `./.specify` or the folder that the registration names | test |
| 2 | Registering a project does not change its repository | test (planned) |
| 3 | A term or SRQ resolves offline to its direct connections. The ordinary SRQ view shows both directions within scope. Invalid links produce a diagnostic. | TST-REQ-082 |
| 4 | Searching a full concept name or alias returns its linked requirements within the selected scope. | TST-REQ-082 |
