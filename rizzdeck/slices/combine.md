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
