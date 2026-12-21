---
name: "req-house-style"
description: "How Simon wants his requirements written and brought to approval - few rows, no rows for principles or the obvious, combined rows, no decision and no other row named in a row, outcome-level VIS, PRQs and epics, rows that name a capability and not its caller, the simplest mechanism, a proposed adjustment when a detail makes the code disproportionately hard, his wording kept, and the draft-and-approve loop. Use whenever a VIS, PRQ, epic, use case or SRQ is written or reviewed for Simon; where it differs from general requirement practice, it wins."
license: "FSL-1.1-ALv2"
---

# Simon's House Style for Requirements

## Intro

Simon's own rules for requirements (PRQ, epic, use case and SRQ). Where they differ from general
requirement practice (INCOSE, EARS, ISO 29148), these rules win. Each rule carries Simon's words.

## 1. Fewer rows

A row costs upkeep: a state in reqcoon, a test, an audit, a line in every review. Write a row only when
it says something that a developer would otherwise get wrong.

- **No row for a development principle.** A behaviour that every tool must have anyway is a principle, not a
  requirement. Simon: *"if a model call fails, each tool shall handle that gracefully - that is a development
  principle and does not need to be a PRQ"*. Do not move such a principle to a shared intent just to give it a
  home, and do not write it into the conventions unless Simon asks.
- **No row for the obvious.** Simon on "reqoncile shall show a node as not audited until an audit of that node
  succeeds": *"this is also clear and does not need a srq"*.
- **No row for a feature that is taken away.** "WHERE no price is configured, reqoncile shall start audits"
  only states that the price check is gone. Simon: *"definitly no SRQ needed for that"*. The code change still
  belongs in the plan; it just has no row.
- **No row for a tool's general failure case.** "IF quotapus gives no answer, THEN reqoncile shall report the
  node as not audited" is the graceful handling of the principle above. Simon: *"this is also a general
  failure case of reqconcile"*.
- **But keep a failure row that names a specific, non-obvious behaviour.** "IF quotapus gives no answer for the
  identification, THEN rizzstructions shall identify the work with the deterministic signals alone" says
  *what* the fallback is. Simon kept it: *"these 2 are fine"*. The test: would a developer who knows the
  principle still build something else? If yes, keep the row.

## 2. Combine rows

Simon: *"in general, please check if SRQs can be combined logically to reduce the total number of SRQs"*.
The quotapus draft went from 21 rows to 10.

- **All error cases of one component in one row.** Simon: *"all the error cases of quotapus can be combined to
  a single SRQ"*. → "IF a call to the provider fails, THEN quotapus shall answer the tool with one of the
  errors, with the time of the reset when the provider names it."
- **All refusals of unknown input in one row.** Simon: *"all the cases where quotapus is called for something it
  does not know can be combined to a single SRQ"*. → "IF a request names a purpose or a tool that quotapus does
  not know, THEN quotapus shall refuse the request without calling a model."
- **Event pairs become one state row.** "starts with the session" + "restarts after a crash" → "WHILE the user
  session of the developer runs, quotapus shall run." The test enters and leaves the state (EARS
  state-driven).
- **Values shown together are one row.** The share left, the reset time, the read time and "unknown, with the
  reason" are one answer, so they are one row.

- **One rule across multiple areas belongs in one requirement.** Simon: *"when a required rule
  affects multiple areas of a project, there is a high chance that this shall be stated in a single requirement
  instead of multiple, to mitigate risk that when a change request is done for the rule, it is only done for
  one of the requirments and not all"*. Examples: one staleness rule for all human reviews (instead of separate
  rows for alignment vs requirement review staleness), one offline-outbox rule for all records (instead of
  repeating it per feature), or one stale-proposal refusal rule covering both online and offline sync. When
  only part of a shared rule is implemented today, keep the single requirement and mark it `partial` (`Partly
  built: ... Missing: ...`) rather than splitting the rule across rows that can drift apart.

**Name the class for all members; name specific items only for a subset.** Simon: *"in general, if
all items of a class are contained, just the class shall be named (as this will include other items of this
class automatically in the future, and is simpler, and is shorter) - only if just a subset of a class of items
is relevant for a SRQ, then the specific items shall be named explicitly."*

- **Subset of a class → name the specific items explicitly.** Simon on "a behaviour change": *"list the kinds
  that are a "behaviour change" instead of using inprecise language"*. Write `"with the kind FEAT, CHANGE,
  CLEAN or FIX"` (a subset of commit kinds, excluding `DOC`, `REQ`, `CHORE`), or `"at level INFO, SUCCESS, WARN
  or ERROR"` (a subset of log levels, excluding `DEBUG`). Paths are members too: write the specific folders and
  file names when only a subset of documentation pages applies, not `"the documentation pages"`.
- **Whole class → name just the class.** When a requirement applies to every item of a defined class, write the
  class name rather than enumerating current members — e.g. `"pass the error to the caller"` (all provider
  errors, not listing `limit_reached`, `upstream_unreachable`, `upstream_refused` or `bad_upstream_answer`),
  `"every set correlation key"` (all correlation keys), or `"every supported language"`. A term in the Terms
  table may still explain the current members of the class, while the row stays short and automatically covers
  new members added later.

**Exception: a class whose members will not change → name every member.** Simon, on "every
file" for the skill files and the rizzplay of a tool: *"name in this case skills and rizzplays both. I know it
is 2 items of the same class, but for this case we make an exception, so that also for 001 and all other
requirements. update the relevant requirements in-house rule that for a class where the complete item set of
the class is not expected to ever change with high confidence, all items of the class shall be named instead
of naming the class (individual decisions on that might be taken from case to case)"*.

- When you are highly confident that the members of a class will never change, name every member instead of
  the class: `"every skill file and the rizzplay"`, not `"every file of the tool"`. The reader sees at once what
  the row covers, and a new member would change the meaning of the rule anyway.
- When new members are expected (commit kinds, IDEs, languages, error codes), name the class as above.
- Apply the choice to every row of the set that names the class, not only the row under review.
- Simon may decide otherwise case by case; follow his decision for that class.

**How this fits INCOSE R18/R19 (singularity):** one subject, one main verb and one response; the list or
cross-area scope is the object of that one verb. The test of the row covers each member or area. Where strict
R19 splitting would duplicate one underlying rule across multiple rows, this house rule wins: keep the single
rule in one row to prevent drift when the rule changes.

Still avoid combining *unrelated* obligations that do not share one underlying rule.

## 2a. No decision in a requirement

Simon: *"decisions shall never be referenced in requirements texts. the full context of the decision has to be
moved over to the requirement always"*. A row never says "the header of D63" or "as D57 defines": it states
everything the decision fixes that the row needs — the syntax, the list, the limit — in its own words. A
requirement has to be readable, testable and auditable without the page of the process decisions, and it
must not change meaning when a decision is reworded. The same holds for another document: write what it
says into the row, or into a term of the same page.

## 2b. One requirement stands alone

Simon: *"requirements should be atomic"* — a row does not cross-reference another
requirement. Its text names no other row (`VIS-…`, `SRQ-…`, `UC-…`, `EPI-…`, `PRQ-…`) and does not say "as in" or
"the file of" another row: it states in its own words every term and limit it needs, so that it can be
read, tested and changed alone. A term that several rows need goes into the terms of the page, not into
one row that the others point at. The links that the page keeps on purpose (the column that names the
use case a row serves, the reasons and limits below the table) are not part of the text and stay.

## 3. VIS, PRQs and epics at the level of the outcome

- **A vision statement (`VIS-<PREFIX>-NNN` in `.specify/vision/`) states why the project exists** and the lasting direction its product requirements serve. Keep it short and timeless; product requirements link upward to their `VIS`, and epics/use cases/SRQs trace through those PRQs.
- **A PRQ says what governs the product, not what one screen shows.** Simon rewrote "It shall be possible for
  the developer to see the room left in each subscription" as *"model usage shall be governed by the available
  room in the developer's subscriptions"*. Write the lasting rule; let the scope say what this version builds
  of it ("in this version: the room left can be asked for; the scheduling comes with its task").
- **A PRQ draws the boundary of its subject.** *"models for direct calls outside of agents shall be configured
  in one place"* — not "the developer chooses the models", which also reaches the agents' own sessions.
- **Exclusivity is said with "only".** *"The subscription keys stay only with quotapus"*.
- **An epic title names the end state for all of it.** *"All tools reach the language models through
  quotapus"*, *"All work using language models is scheduled in accordance with the room left in the
  subscriptions"*. "All" is deliberate: the epic is done when there is no exception left. The first slice
  of an epic is a use case under it, not its title.
- **A use case title carries the decision it supports.** *"Choose the model for a purpose and by their
  availability"*, not only "Choose the model for a purpose".

## 4. A row names a capability, not its caller

Simon on "WHEN the developer asks for the room left, quotapus shall show ...": *"tools ask quotapus, not the
developer. (but please don't add a requirement that the developer cant use quotapus, it is required that
quotapus can provide this answer, not th whom it answers)"*.

- Write "WHEN quotapus is asked for X, quotapus shall answer with Y". The system and its answer are the
  subject; who asks is not part of the obligation.
- Do not add the opposite restriction either ("only tools may ask"). A restriction is a row of its own and needs
  a reason that Simon gave.
- Say who uses it in the reasons ("quotapus gives this answer to whoever asks — a tool, or the developer through
  the command"), not in the row.

## 5. The simplest mechanism that holds today

- Simon on per-tool access tokens: *"so quotapus issues it's own tokens? I am not sure if this is maybe too
  complicated for now..."*. A request now names its tool as a label; no secret is issued. Before you put a
  mechanism into a row (tokens, prices, budgets, a second process), ask what it protects today and what the
  simpler form loses.
- When Simon defers a concern, record it as a deferred task (chain `deferred`, status `blocked`) and as a
  "Deferred" line in the scope of the PRQ. Do not keep a weaker row "for later".
- An option that costs effort is offered as a row marked *(optional)* with a short estimate of the effort.
  Simon decides in or out (hot reload: *"how hard would it be to make it hot reload?"* → offered → *"in!"*).
- **When a detail of a requirement makes the implementation disproportionately hard, propose an
  adjustment to the requirement instead of forging ahead with complex code.** This applies when the
  difficulty comes from an arbitrary constraint (a naming convention, a format, a timing) and not from
  the problem itself, and a simpler alternative fulfils the intent of the requirement. Explain why the
  adjustment (1) significantly simplifies the implementation - less code, no special cases or
  workarounds - and (2) only insignificantly alters the requirement - the intent is kept, the outcome is
  equivalent or better, any trade-off is stated. Example: the trace id "must use hyphens", but a shell
  cannot export a variable named `cmon-trace`; propose `cmon_trace` for the environment variable - no
  shell workaround, and the trace id itself is unchanged. When in doubt, ask Simon before investing in
  the complex solution.

## 6. Wording

- **VERY IMPORTANT — Repeat the exact name; never use pronouns or substitute nouns for the system or actors.**
  Simon: *"never say 'the service', just say 'rizzstructions' repeat yourself instead of using
  pronouns or other referencing words. put that as very important in the in-house rules"*. Always repeat the
  explicit system or subject name (`rizzstructions`, `reqcoon`, `rattorney`, `quotapus`, `the developer`) rather
  than writing `"the service"`, `"the system"`, `"the tool"`, `"it"`, `"its"`, `"they"`, `"this"`, or `"that"`
  to refer back to a system or noun. Repetition is a feature in requirements: every clause stays unambiguous
  even when read in isolation.
  The rule covers every subject and object a requirement names, not only systems and actors. Simon, on *"WHILE reqcoon is not registered or not enabled there"*: *"don't use reference words like
  there, repeat 'registry of Cmoniq tools'"*. Never write `"there"`, `"here"`, `"itself"`, `"the former"`,
  `"the latter"`, or `"that clause"`; repeat the full noun phrase instead:
  ❌ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered there"*
  ✅ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered in the
  registry of Cmoniq tools"*.
- **Tool names are lowercase** — quotapus, reqcoon, reqoncile, rizzstructions, preferret — also at the start of
  a sentence.
- **Simon's own words stay verbatim** in quotes and rationale, his spelling included. When his proposed wording
  becomes the text of a requirement, correct only the spelling and say that you did ("scheduled",
  "availability", "in accordance with").
- **Neutral pronouns.** The developer is "the developer", never "he" or "his".
- **Plain words and shared ontology.** Prefer "the room left" to "quota headroom", "subscription key" to "API credential". Record every shared domain term or ambiguous word in `.reqcoon/ontology.json` (`reqcoon ontology --check`) by default instead of separate glossary files; keep page-local terms in the page's terms table only when they are local to one document.
- **The rows say what Simon wants, also when it is not built.** A new row is `open`; its verification says
  "Test — still to be written" and what happens today.

## 7. The draft-and-approve loop

1. Write the draft in `06_agents_working_directory/process-review/drafts/<topic>-requirements-v<N>.md`,
   marked **Not approved**. Nothing goes into `.specify/` before approval.
2. Check every row before Simon sees it: one obligation, verifiable, the actor named, no vague
   word, no escape clause, no pronoun - and every rule of this skill.
3. Show **the full set in the reply**, not a summary — Simon reads and approves in the terminal: *"give me the
   full set of new or changed requirements here in this TUI, so I can read and approve them here"*. Number
   every row; after a rework add a column *Was* that maps each new row to the old ones.
4. Put the open questions last, numbered, each with your recommendation, so Simon can answer
   "1. in! 2. leave it unwritten 3. approve!".
5. Apply his answers in a new version (v<N+1>). Quote his answer at the top of the version for each change.
6. After his approval, write the rows exactly as approved, through a worktree, with the page marked
   `draft_state: ai-generated` until he has reviewed the page itself. A correction he makes in the approval
   ("with the small correction I made") is applied before writing; the rest is not reworded.
