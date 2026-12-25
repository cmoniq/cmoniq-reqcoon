---
name: "req-house-style"
description: "How Simon wants his requirements written and brought to approval - few rows, no rows for principles or the obvious, combined rows, no decision and no other row named in a row, outcome-level VIS, PRQs and epics, rows that name a capability and not its caller, the simplest mechanism, a proposed adjustment when a detail makes the code disproportionately hard, his wording kept, and the draft-and-approve loop. Use whenever a VIS, PRQ, epic, use case or SRQ is written or reviewed for Simon; where it differs from general requirement practice, it wins."
license: "Apache-2.0"
---

# Simon's House Style for Requirements

## Intro

Simon's own rules for requirements (PRQ, epic, use case and SRQ). Where they differ from general
requirement practice (INCOSE, EARS, ISO 29148), these rules win.

## 1. Fewer rows

A row costs upkeep: a state in reqcoon, a test, an audit, a line in every review. Write a row only when
it says something that a developer would otherwise get wrong. There is no row for:

- **A development principle**, a behaviour that every tool must have anyway, such as handling a failed model
  call gracefully. Do not move it to a shared intent or into the conventions either, unless Simon asks.
- **The obvious**: "reqoncile shall show a node as not audited until an audit of that node succeeds".
- **A feature that is taken away**: the code change belongs in the plan.
- **A general failure case of a tool**: "IF quotapus gives no answer, THEN reqoncile shall report the node as
  not audited".

Keep a failure row that names a specific, non-obvious behaviour: "IF quotapus gives no answer for the
identification, THEN rizzstructions shall identify the work with the deterministic signals alone". The test:
would a developer who knows the principle still build something else? If yes, keep the row.

## 2. Combine rows

Combine rows that share one underlying rule:

- **All error cases of one component**: "IF a call to the provider fails, THEN quotapus shall answer the tool
  with one of the errors, with the time of the reset when the provider names it."
- **All refusals of unknown input**, in the same way.
- **Event pairs become one state row**: "starts with the session" and "restarts after a crash" become "WHILE the
  user session of the developer runs, quotapus shall run." The test enters and leaves the state.
- **Values shown together**: the share left, the reset time, the read time and "unknown, with the reason" are
  one answer.
- **One rule across several areas**: one staleness rule for all human reviews, one offline-outbox rule for all
  records. Otherwise a change of the rule reaches only one of its rows. When only a part of the rule is built,
  keep the one row and mark it `partial` (`Partly built: ... Missing: ...`).

Name the class or its members, and do it the same way in every row of the set:

- **The whole class, and new members may come** (commit kinds, IDEs, languages, error codes): name the class,
  "every supported language", not its members of today. A term in the Terms table may explain the members.
- **Only a subset of the class**: name the items, "with the kind FEAT, CHANGE, CLEAN or FIX", not "a behaviour
  change"; the specific folders and file names, not "the documentation pages".
- **The whole class, and its members will not change**, with high confidence: name every member, "every skill
  file and the rizzplay", not "every file of the tool". Simon may decide otherwise for a class.

A combined row still has one subject, one main verb and one response: the list or the areas are the object of
that verb, and the test covers each of them. Where strict splitting would repeat one rule in several rows,
this house rule wins. Never combine obligations that do not share one underlying rule.

## 2a. One requirement stands alone

A row names no other row (`VIS-…`, `PRQ-…`, `EPI-…`, `UC-…`, `SRQ-…`), no decision ("the header of D63", "as D57
defines") and no other document, and it does not say "as in" or "the file of" another row. It states in its own
words everything it needs from there: the syntax, the list, the limit. A term that several rows need goes into
the terms of the page. So the row can be read, tested, audited and changed alone, and it keeps its meaning when
the decision is reworded. The links around the text (the column that names the use case, the reasons and limits
below the table) stay.

## 3. VIS, PRQs and epics at the level of the outcome

- **A vision statement** (`VIS-<PREFIX>-NNN` in `.specify/vision/`) states why the project exists and the lasting
  direction its product requirements serve. Keep it short and timeless. Product requirements link upward to
  their `VIS`; epics, use cases and SRQs trace through those PRQs.
- **A PRQ says what governs the product, not what one screen shows**: "model usage shall be governed by the
  available room in the developer's subscriptions", not "the developer can see the room left". The scope says
  what this version builds of it.
- **A PRQ draws the boundary of its subject**: "models for direct calls outside of agents shall be configured in
  one place", not "the developer chooses the models".
- **Exclusivity is said with "only"**: "The subscription keys stay only with quotapus".
- **An epic title names the end state for all of it**: "All tools reach the language models through quotapus". The
  epic is done when no exception is left. Its first slice is a use case under it, not its title.
- **A use case title carries the decision it supports**: "Choose the model for a purpose and by their
  availability", not only "Choose the model for a purpose".

## 4. A row names a capability, not its caller

- Write "WHEN quotapus is asked for X, quotapus shall answer with Y": the system and its answer are the subject.
  Who asks belongs in the reasons, not in the row.
- Do not add the opposite restriction either ("only tools may ask"). A restriction is a row of its own and needs
  a reason that Simon gave.

## 5. The simplest mechanism that holds today

- Before you put a mechanism into a row (tokens, prices, budgets, a second process), ask what it protects today
  and what the simpler form loses.
- When Simon defers a concern, record it as a deferred task (chain `deferred`, status `blocked`) and as a
  "Deferred" line in the scope of the PRQ. Do not keep a weaker row "for later".
- Offer an option that costs effort as a row marked *(optional)* with a short estimate of the effort. Simon
  decides in or out.
- **When a detail of a requirement makes the implementation disproportionately hard, propose an adjustment to
  the requirement instead of forging ahead with complex code.** This applies when the difficulty comes from an
  arbitrary constraint (a naming convention, a format, a timing), not from the problem itself. Explain why the
  adjustment clearly simplifies the implementation and hardly alters the requirement, and state any
  trade-off. Example: a shell cannot export a variable named
  `cmon-trace`, so propose `cmon_trace` for the environment variable. When in doubt, ask Simon first.

## 6. Wording

- **VERY IMPORTANT: repeat the exact name, never a pronoun or a substitute.** This holds for every subject and
  object a requirement names, not only for systems and actors. To refer back, never write "the service", "the system", "the tool", "it", "its", "they", "this",
  "that", "there", "here", "itself", "the former", "the latter" or "that clause". Every clause stays unambiguous
  when it is read alone:
  ❌ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered there"*
  ✅ *"… and WHILE reqcoon is not registered in the registry of Cmoniq tools"*
- **Tool names are lowercase** (quotapus, reqcoon), also at the start of a
  sentence.
- **Simon's own words stay verbatim** in quotes and rationale, spelling included. When Simon's wording becomes the
  text of a requirement, correct only the spelling and say that you did.
- **Neutral pronouns.** The developer is "the developer", never "he" or "his".
- **Plain words and shared ontology.** Prefer "the room left" to "quota headroom". Record every shared domain term or ambiguous word in `.reqcoon/ontology.json` (`reqcoon ontology
  --check`) instead of a separate glossary; a term that is local to one document stays in the terms table of
  its page.
- **The rows say what Simon wants, also when it is not built.** A new row is `open`; its verification says
  "Test — still to be written" and what happens today.

## 7. The draft-and-approve loop

1. Write the draft in `06_agents_working_directory/process-review/drafts/<topic>-requirements-v<N>.md`,
   marked **Not approved**. Nothing goes into `.specify/` before approval.
2. Check every row before Simon sees it: one obligation, verifiable, the actor named, no vague
   word, no escape clause, no pronoun, and every rule of this skill.
3. Show **the full set in the reply**, not a summary: Simon reads and approves in the terminal. Number every
   row; after a rework add a column *Was* that maps each new row to the old ones.
4. Put the open questions last, numbered, each with your recommendation, so that Simon can answer
   "1. in! 2. leave it unwritten 3. approve!".
5. Apply Simon's answers in a new version (v<N+1>) and quote the answer at the top of it for each change.
6. After the approval, write the rows exactly as approved, through a worktree, with the page marked
   `draft_state: ai-generated` until Simon has reviewed the page itself. Apply a correction from the approval
   before writing; the rest is not reworded.
