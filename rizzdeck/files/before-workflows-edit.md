Before editing any `WORKFLOWS.md` file:

- Get the approval of the developer for a new or reshaped workflow before you write it.
- Compare each new or changed step with the source or `--help` of the command it names, and with the skill for the same job. A step says what the actor does, in under about 150 characters per cell and without a literal `|`.
- Keep `Traces to:` to the IDs that govern the steps (own `.specify/`, or projects in `dependencies[]`). Name a `UC-*` only when the workflow covers all of it.
- Point `Proof:` only to test files that exist, tag the tests themselves with the `WF-<PREFIX>-NN` ID, and name the steps that no test covers. Never write `planned`, `TBD` or `TODO`.
- After the edit, run `reqcoon workflows --project <id> --check`, and without `--project` when a trace crosses projects.
