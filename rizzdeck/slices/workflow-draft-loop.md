Without a review before the code, an agent documents whatever interface it happened to build.

1. **Show the draft first**, marked **Not approved**: the jobs, the budgets, the steps, and every gap in today's
   interfaces. Do this in the reply, before you write `WORKFLOWS.md` or change an interface.
2. **Offer options** where a job needs a missing control, too many commands or a new entry in `dependencies[]`.
3. **Write the file after the approval**, together with its registration (`paths.workflows`, and `paths.design`
   for `ui`) and with real tagged tests. The check refuses `planned`, `TBD` and `TODO` as a proof.
4. **Change the workflow together with the behaviour.** A change to a step, a recovery branch or a surface updates
   the section and its test in the same branch.
