- **A journey across several tools** belongs in the `WORKFLOWS.md` of the workspace project. It may trace to
  projects that the manifest lists in `dependencies[]`; its `Proof:` paths stay inside its own `rootDir`.
- **A workflow of one tool** belongs in `<tool>/WORKFLOWS.md` and works without the workspace: own traces or
  declared `dependencies[]`, own proofs, public `@cmoniq/cmoniq-map` connections. Do not copy the journeys of the
  workspace into the tools.
- **Generalize before you split.** One workflow serves every entity, channel or payload with the same interaction;
  put the differences into a short **Variants** table.
- **Split only for a real boundary:** another kind, surface or trust boundary; the opposite action or urgency
  (approve by hand, or stop a countdown); another job or another recovery.
- **Never add a workflow tier to `.specify/`**, and never list `WORKFLOWS.md` in `links[].docs`. Register the file
  once under `paths.workflows`.
