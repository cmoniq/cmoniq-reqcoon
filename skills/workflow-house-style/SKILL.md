---
name: "workflow-house-style"
description: "House style for WORKFLOWS.md files of every kind (ui, agent, dev, ops, cli, custom): start from the job of a person or an agent, write each step as something the actor does and compare it with the real command, place journeys and tool workflows, show a draft before writing, trace tightly, and prove the steps with tagged tests. Use when a workflow (WF-*) or a WORKFLOWS.md file is written, changed or reviewed."
license: "Apache-2.0"
---

# Workflows House Style

## Intro

House rules for `WORKFLOWS.md` files (`paths.workflows`) of every kind: `ui`, `agent`, `dev`, `ops`, `cli` and
custom.

The requirements in `.specify/` name no interface. A workflow says how a person or an agent uses the UIs, CLIs, MCP
tools and hooks to get one job done, so that the interfaces are built for the job and not the other way round.

## 1. Start from the job

- **Start from the job of a person or an agent**, never from an existing screen, route, subcommand list or
  table. The heading is a verb phrase for that job.
- **Question the friction before you document it:** what does the actor want to achieve, what is the shortest safe
  way (`Interaction budget:`), and what shows the success (`Success criterion:`)?
- **Report an interface that does not fit the job.** Name the gap in the proposal, so that the developer decides
  whether to change the interface or to accept the flow. Never write down an accident as the intended use.
- **Agents, operators and developers are actors too.** Write `agent`, `dev`, `ops` and `cli` workflows where the
  order of the steps, a guardrail or a recovery matters.

## 2. Write steps that are true

- **A step is something the actor does.** What a tool does inside belongs in a step only when the actor has to
  react to it.
- **Compare every step with the real thing:** the source or `--help` of the command that the step names, and the
  skill for the same job. An agent follows a wrong step word for word. When the two disagree, correct the wrong one.
- **Keep a cell under about 150 characters.** Leave out CSS classes, selectors, function names and lists of
  internal checks. A longer cell usually holds two steps, or a detail that belongs in a requirement.

| | Action of a step that starts with `demo prepare` |
|---|---|
| Wrong | Derive the version, prepend the changelog, and verify all release gates |
| Right | Run `demo prepare`, then rewrite the new changelog section for outside readers |

The wrong step retells the inside of the tool and hides what the agent has to do.

## 3. Place and split workflows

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

## 4. Draft, approval, file

Without a review before the code, an agent documents whatever interface it happened to build.

1. **Show the draft first**, marked **Not approved**: the jobs, the budgets, the steps, and every gap in today's
   interfaces. Do this in the reply, before you write `WORKFLOWS.md` or change an interface.
2. **Offer options** where a job needs a missing control, too many commands or a new entry in `dependencies[]`.
3. **Write the file after the approval**, together with its registration (`paths.workflows`, and `paths.design`
   for `ui`) and with real tagged tests. The check refuses `planned`, `TBD` and `TODO` as a proof.
4. **Change the workflow together with the behaviour.** A change to a step, a recovery branch or a surface updates
   the section and its test in the same branch.

> [!IMPORTANT]
>
> **Check actor-job framing, approval, and contract before editing WORKFLOWS.md**: Before editing WORKFLOWS.md: get the approval for a new or reshaped workflow, compare each changed step with the real command and with the skill for the same job, keep Traces to narrow, never write planned/TBD proofs, and run reqcoon workflows --project <id> --check.

## 5. The form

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

## 6. Traces and proof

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
