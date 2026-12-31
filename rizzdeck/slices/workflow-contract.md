`reqcoon workflows --check` checks the form of every section:

- **Heading:** `## \`WF-<PREFIX>-NN\` — <Verb phrase>`. `<PREFIX>` is `system.prefix` of the manifest. `NN` has 2-3
  digits, is unique in the project and is never used again.
- **Required bullets:**
  - `- **Kind:**` `ui`, `agent`, `dev`, `ops`, `cli` or an own kebab-case word
  - `- **Traces to:**` at least one `UC-*` or `SRQ-*` of the project or of a project in its `dependencies[]`
  - `- **Actor & surfaces:**` who acts, and where
  - `- **Trigger:**` the route, command, event or state that starts the workflow
  - `- **Interaction budget:**` the most clicks, keys or tool calls
  - `- **Success criterion:**` a result that can be observed
  - `- **Proof:**` test files in backticks, relative to the project, that contain the `WF-<PREFIX>-NN` tag
- **Step table** (no literal `|` in a cell):
  - `ui`: `Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place`. When
    `DESIGN.md` has an `Attention & moment budget` table, each `Moment` is `—` or a name from that table, and
    `DESIGN.md` links back to the workflow file.
  - Every other kind: `Step | Surface | Action | State & Output | Next`, without a `DESIGN.md`.
- **`- **Recovery & edge branches:**`** directly below the table: one indented bullet for each refusal, conflict,
  offline or cancel case, with the step it rejoins or a clean end.
- **Optional `Connections:` and `Map view:`:** edges of `@cmoniq/cmoniq-map` as `` `<from> -> <to> (<type>)` `` with
  `hook`, `mcp`, `http`, `cli`, `file`, `git` or `net`. Never write hosts, ports or `place` values.
- **Optional `Step commands:`:** the commands or MCP tools that start steps, as in
  `` `git commit`, `demo commit` -> steps 1-2; `mcp__demo__close_task` -> step 3 ``. An agent that starts one gets
  these steps and the recovery branches word for word. Write the program and the subcommand, without a path or
  options.
- **Point instead of repeating:** ``Land as in Steps 2-4 of `WF-DEM-07` ``; a recovery branch names the workflow.
- **Optional Mermaid `stateDiagram-v2`:** only for flows with real states, such as a countdown, an undo or an
  approval.
