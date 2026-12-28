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
