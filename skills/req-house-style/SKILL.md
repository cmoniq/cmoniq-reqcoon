---
name: "req-house-style"
description: "House style for writing requirements and bringing them to approval - few rows, no rows for principles or the obvious, combined rows, no decision and no other row named in a row, outcome-level VIS, PRQs and epics, rows that name a capability and not its caller, the simplest mechanism, a proposed adjustment when a detail makes the code disproportionately hard, the developer's wording kept, and the draft-and-approve loop. Use whenever a VIS, PRQ, epic, use case or SRQ is written or reviewed; where it differs from general requirement practice, it wins."
license: "Apache-2.0"
---

# Requirements House Style

## Intro

House rules for requirements (PRQ, epic, use case and SRQ). Where they differ from general
requirement practice (INCOSE, EARS, ISO 29148), these rules win.

## 1. Fewer rows

A row costs upkeep: a state in reqcoon, a test, an audit, a line in every review. Write a row only when
it says something that a developer would otherwise get wrong. There is no row for:

- **A development principle**, a behaviour that every tool must have anyway, such as handling a failed model
  call gracefully. Do not move it to a shared intent or into the conventions either, unless the developer asks.
- **The obvious**: "reqoncile shall show a node as not audited until an audit of that node succeeds".
- **A feature that is taken away**: the code change belongs in the plan.
- **A general failure case of a tool**: "IF quotapus gives no answer, THEN reqoncile shall report the node as
  not audited".

Keep a failure row that names a specific, non-obvious behaviour: "IF quotapus gives no answer for the
identification, THEN rizzstructions shall identify the work with the deterministic signals alone". The test:
would a developer who knows the principle still build something else? If yes, keep the row.

## 2. Combine rows

Combine rows that share one underlying rule:

- **Error cases & invalid input of one component:** one row per error family (e.g. *"IF a call to the provider fails, THEN quotapus shall answer the tool with one of the errors, with the time of the reset when the provider names it"*).
- **Event pairs → one state row:** *"starts with the session"* + *"restarts after a crash"* become *"WHILE the user session of the developer runs, quotapus shall run."*
- **Values shown together:** share left, reset time, read time, and *"unknown, with the reason"* are one answer.
- **One rule across areas:** one staleness rule for all human reviews, one offline-outbox rule for all records. If only part is built, keep one row marked `partial` (`Partly built: ... Missing: ...`).

Name classes consistently across a set:

- **Open class (new members may come):** name the class (*"every supported language"*) and explain members in the Terms table.
- **Subset of a class:** name the exact items (*"FEAT, CHANGE, CLEAN or FIX"*, exact folders/files).
- **Closed class (high confidence members won't change):** name every member (*"every skill file and the rizzplay"*). The developer may decide otherwise.

A combined row still keeps one subject, one main verb, and one response; never combine obligations that lack a shared rule.

## 2a. One requirement stands alone

A row names no other row (`VIS-…`, `PRQ-…`, `EPI-…`, `UC-…`, `SRQ-…`), no decision ("the header of D63", "as D57
defines") and no other document, and it does not say "as in" or "the file of" another row. It states in its own
words everything it needs from there: the syntax, the list, the limit. A term that several rows need goes into
the terms of the page. So the row can be read, tested, audited and changed alone, and it keeps its meaning when
the decision is reworded. The links around the text (the column that names the use case, the reasons and limits
below the table) stay.

## 3. VIS, PRQs and epics at the level of the outcome

- **Vision (`VIS-<PREFIX>-NNN` in `.specify/vision/`):** short, timeless statement of why the project exists. PRQs link upward to `VIS`; epics, UCs, and SRQs trace through PRQs.
- **PRQ — governing rule, not one screen:** *"model usage shall be governed by the available room in the developer's subscriptions"*, not *"the developer can see the room left"*. State what this version builds in scope, draw subject boundaries (*"configured in one place"*), and express exclusivity with *"only"* (*"The subscription keys stay only with quotapus"*).
- **Epic title — complete end state:** *"All tools reach the language models through quotapus"* (done when zero exceptions remain; first slice is a UC beneath it).
- **Use case title — decision supported:** *"Choose the model for a purpose and by their availability"*, not just *"Choose the model for a purpose"*.

## 4. A row names a capability, not its caller

- Write "WHEN quotapus is asked for X, quotapus shall answer with Y": the system and its answer are the subject.
  Who asks belongs in the reasons, not in the row.
- Do not add the opposite restriction either ("only tools may ask"). A restriction is a row of its own and needs
  a reason that the developer gave.

## 5. The simplest mechanism that holds today

- Before you put a mechanism into a row (tokens, prices, budgets, a second process), ask what it protects today
  and what the simpler form loses.
- When the developer defers a concern, record it as a deferred task (chain `deferred`, status `blocked`) and as a
  "Deferred" line in the scope of the PRQ. Do not keep a weaker row "for later".
- Offer an option that costs effort as a row marked *(optional)* with a short estimate of the effort. The developer
  decides in or out.
- **When a detail of a requirement makes the implementation disproportionately hard, propose an adjustment to
  the requirement instead of forging ahead with complex code.** This applies when the difficulty comes from an
  arbitrary constraint (a naming convention, a format, a timing), not from the problem itself. Explain why the
  adjustment clearly simplifies the implementation and hardly alters the requirement, and state any
  trade-off. Example: a shell cannot export a variable named
  `cmon-trace`, so propose `cmon_trace` for the environment variable. When in doubt, ask the developer first.

## 6. Wording

- **VERY IMPORTANT: repeat the exact name, never a pronoun or a substitute.** This holds for every subject and
  object a requirement names, not only for systems and actors. To refer back, never write "the service", "the system", "the tool", "it", "its", "they", "this",
  "that", "there", "here", "itself", "the former", "the latter" or "that clause". Every clause stays unambiguous
  when it is read alone:
  ❌ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered there"*
  ✅ *"… and WHILE reqcoon is not registered in the registry of Cmoniq tools"*
- **Tool names are lowercase** (quotapus, reqcoon), also at the start of a
  sentence.
- **The developer's own words stay verbatim** in quotes and rationale, spelling included. When the developer's wording becomes the
  text of a requirement, correct only the spelling and say that you did.
- **Neutral pronouns.** The developer is "the developer", never "he" or "his".
- **Plain words and shared ontology.** Prefer "the room left" to "quota headroom". Record every shared domain term or ambiguous word in `.reqcoon/ontology.json` (`reqcoon ontology
  --check`) instead of a separate glossary; a term that is local to one document stays in the terms table of
  its page.
- **The rows say what the developer wants, also when it is not built.** A new row is `open`; its verification says
  "Test — still to be written" and what happens today.

## 7. The draft-and-approve loop

1. Write the draft in a scratch or review draft path (e.g. `process-review/drafts/<topic>-requirements-v<N>.md`),
   marked **Not approved**. Nothing goes into `.specify/` before approval.
2. Check every row before the developer sees it: one obligation, verifiable, the actor named, no vague
   word, no escape clause, no pronoun, and every rule of this skill.
3. Show **the full set in the reply**, not a summary: the developer reads and approves in the terminal. Number every
   row; after a rework add a column *Was* that maps each new row to the old ones.
4. Put the open questions last, numbered, each with your recommendation, so that the developer can answer
   "1. in! 2. leave it unwritten 3. approve!".
5. Apply the developer's answers in a new version (v<N+1>) and quote the answer at the top of it for each change.
6. After the approval, write the rows exactly as approved, through a worktree, with the page marked
   `draft_state: ai-generated` until the developer has reviewed the page itself. Apply a correction from the approval
   before writing; the rest is not reworded.

> [!WARNING]
>
> **Confirm approval and dry-run before mutating reqcoon requirements or records**: Before reqcoon propose, config migrate --apply, or reqcoon-records snapshot/version set: preview without --apply first, follow the draft-and-approve loop for .specify/, and verify target project/version.
