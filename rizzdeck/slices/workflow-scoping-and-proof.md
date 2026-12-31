- **Trace to a `UC-*` only when the workflow covers all of it**; otherwise name the `SRQ-*` that govern the steps.
  Every trace too many sends a hint about this workflow to agents who work on something else.
- **Declare a trace to another project** as `{ "target": "<project>" }` in `dependencies[]`. On
  `undeclared-workflow-dependency`, add the entry, or remove a trace that was an accident.
- **Tag the test, not the file.** Put the `WF-<PREFIX>-NN` tag into the title or the docstring of each test that
  walks a step or a recovery branch. Test what the actor observes: roles and keyboard for `ui`; exit codes, JSON,
  refusals and saved state for the others. Policy math stays in unit tests.
- **Name what no test covers**, at the end of `Proof:`, as in "No test covers Steps 2-4."
- **Check before you commit:** `reqcoon workflows --project <id> --check`, and without `--project` when a trace
  crosses projects. It has to report 0 findings. It checks the form and never whether a step is true.
