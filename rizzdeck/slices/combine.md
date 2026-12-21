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
