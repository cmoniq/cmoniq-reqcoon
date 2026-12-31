# Requirement Identification and Chain Propagation Guidance (Native Decision Record)

This document records the native integration design and provenance of reqcoon's two live
guidance contributions (`reqcoon/requirement-identification` and
`reqcoon/chain-propagation-instruction`), migrated out of `rizzstructions` onto the generic
contribution contract (`contributionContract: 1`).

## Underlying Need

Agents editing code in a Reqcoon-tracked workspace face two recurring failure modes:

1. **Missing or stale requirement citations before starting work:** Without knowing which
   system requirements govern a claimed task—or whether previously cited requirements changed
   since the task was planned—agents either skip requirement inspection, cite irrelevant search
   hits, or violate domain vocabulary rules (`avoid` terms) recorded in `.reqcoon/ontology.json`.
2. **Broken traceability chains during edits:** When an agent reads or edits an implementation
   file, requirement document, or ancestor use-case/epic/PRQ, linked tests, linked docs,
   affected `WF-*` workflows, and unlinked orphan files in `internal` projects are invisible
   from ordinary file inspection alone.

## Ownership Boundary and Generic Runtime Separation

- **reqcoon owns all requirement-specific and chain-specific policy, report interpretation,
  ontology rendering, and prompt wording:**
  - Compiled templates and adherence matchers live in `rizzdeck/rizzdeck.json` and
    `rizzplay/reqcoon.json` (`reqcoon/requirement-identification` with
    `wireId: "requirement-identification"` and `followUpChecks`;
    `reqcoon/chain-propagation-instruction` with `wireId: "chain-propagation-instruction"` and
    `pace: { perRevision: true }`).
  - Runtime policy lives in `src/guidance/requirement-identification-policy.ts`,
    `src/guidance/chain-report.ts`, `src/guidance/chain-index.ts`,
    `src/guidance/workflow-hints.ts`, `src/guidance/chain-propagation-policy.ts`,
    `src/guidance/chain-propagation-state.ts`, `src/guidance/chain-batch-publish.ts`,
    `src/guidance/reqcoon-contributions.ts`, and `src/guidance/reqcoon-session-tool.ts`.
- **`rizzstructions` stays generic:** It stores, paces, delivers, withdraws, and evaluates
  adherence for compiled contributions without spawning `reqcoon report`, reading
  `.reqcoon/ontology.json`, interpreting `ChainReport`, or knowing `reqcoon search`/`show`
  commands.

## Evidence, Interventions, and Silence Rules

### 1. `reqcoon/requirement-identification` (`prompt`, `priority: critical`, `cadence: per-turn`)

- **Inputs:** `contract` state snapshot (`phase`, `isChatOnly`, `requirements`), local
  `.reqcoon/ontology.json`, and machine toggle state (`cmoniq-tools.json` + rattorney's
  `features.requests` and `features.reqcoonLookup`).
- **Interventions:**
  - **Fresh requirement context (`context.fresh === true`):** Replaces search instructions with
    the exact previously matched governing requirement IDs plus each ontology concept's label,
    definition, and `Words to avoid` list.
  - **Stale requirement context (`context.fresh === false`):** Names every governing requirement
    whose `textHash` changed since the context was recorded and instructs `reqcoon show <ID> --chain --tests`.
  - **Claimed task without context:** Scopes `reqcoon search --project <id>` to the claimed
    task's project (or notes when a lookup already ran in the current turn).
- **Silence rules (must not emit / must withdraw):**
  - reqcoon is absent or `enabled: false` in `cmoniq-tools.json`.
  - rattorney is absent, `enabled: false`, `features.requests === false`, or
    `features.reqcoonLookup === false`.
  - `snapshot.isChatOnly === true`, `snapshot.phase !== "reading"`, `!facts.registered`, or the
    session has no claimed task and no requirement context (untasked turn).
  - Unreadable rattorney config or broken `.reqcoon/ontology.json` fails open without crashing
    the session.

### 2. `reqcoon/chain-propagation-instruction` (`tool.after`, `prompt`, `priority: high`, `pace: { perRevision: true }`)

- **Inputs:** In-process `evaluateWorkspace(..., { lightweight: true })` (automatically
  refreshed when `.reqcoon/projects/*` or `.reqcoon/ontology.json` mtime/size changes),
  file read/edit tool events (`read`, `read_file`, `view_file`, and `@cmoniq/cmoniq-ide-adapter`
  `isWritingTool`), linked Git worktree primary-checkout canonicalization, and persisted
  per-`(program, session)` delivery state in `xdgStateHome/reqcoon/chain-propagation/<hash>.json`.
- **Interventions:**
  - Surfaces `PRQ -> EPI -> UC -> SRQ`, linked tests/docs, and affected `WF-*` workflows once
    per canonical file and once per workflow per session.
  - Reconciles in-flight batches strictly against confirmed `deliveredRevision` from
    `rizzstructions` so failed handoffs retain pending files and flush cleanly on the next
    speakable `prompt`.
  - Warns once per canonical file on unlinked/orphan implementation files edited inside
    `internal` projects' tracked surfaces, naming the project manifest path.
- **Silence rules:**
  - Test-only (`test`) and doc-only (`doc`) evidence files stay silent on both read and edit.
  - Read-only inspection stays silent on unlinked/orphan files.
  - `external` projects stay silent on unlinked files; paths outside tracked surfaces stay
    silent.
  - Enclosing projects stay silent on unlinked/orphan files that fall inside a more specific
    nested registered project root.
  - Missing workspaces or broken manifests fail open to silence.
  - Real `session.end` deletes persisted per-session state (`turn-complete` and `subagent-stop`
    preserve it).

### 3. `reqcoon/workflow-steps` (`tool.before`, `tool.after`, `prompt`, `priority: high`, `pace: { perRevision: true }`)

- **Evidence:** The agent starts a command, or a tool of an MCP server, that a workflow names under
  `Step commands:`. The comparison reads the program and the subcommand, so `git -C <path> commit` counts as
  `git commit`.
- **Intervention:** The title of the workflow, the named steps, the steps of other workflows to which they
  point, and every recovery branch, word for word from the workflow files. When two started workflows describe
  the same work, only the one that points to the other speaks.
- **Silence:** A session gets the same steps once. They come again when rizzstructions did not confirm the
  delivery, and after a summary.
- **Size:** At most 32 lines and 7000 bytes; a longer text ends with the file and the line of the workflow.

## Concrete Case Requiring Information Absent from Ordinary Source Inspection

Consider a developer session working on a claimed task touching `src/core.ts` in an `internal`
project:

1. **Ontology vocabulary prohibition & requirement-text freshness:** Ordinary source inspection
   of `src/core.ts` cannot reveal that the workspace ontology `.reqcoon/ontology.json` forbids
   calling the deliverable a `"review-ready branch"` (`avoid: ["review-ready branch"]` on
   `pr-ready`), nor can source inspection alone detect that `SRQ-RIZ-075`'s wording changed
   since the task's `requirementContext.governing[].textHash` was captured in rattorney.
   reqcoon combines rattorney's live `textHash` freshness state with `.reqcoon/ontology.json`
   to either replace searching with exact governing IDs + forbidden terms, or flag only the
   drifted IDs for `reqcoon show <ID> --chain --tests`.
2. **Internal vs. external orphan surface and evidence-only suppression:** Inspecting
   `test/core.test.ts` or `src/unclaimed.ts` on disk does not indicate whether the project is
   `internal` or `external`, whether `test/core.test.ts` is claimed strictly as evidence (must
   stay silent) rather than a requirement-carrying file, or whether `src/unclaimed.ts` lies
   inside `coverage.tracked_impl` with zero claiming SRQs in `.reqcoon/projects/<id>.json`.
   reqcoon's in-process workspace evaluation supplies these distinctions deterministically
   without spawning subprocesses or leaking policy into `rizzstructions`.

## Safety Boundaries and Follow-Up Notes

- `createReqcoonSessionTool` runs at `REQCOON_TOOL_ORDER = 5` (after rattorney's `0`, before
  rizzstructions' `10`), never blocks tool calls (`handle` returns `[]`), and fails open on
  any service or workspace error.
- Historical adherence continuity (`SRQ-RIZ-086`) is preserved via `wireId` and
  `followUpChecks` declared directly in `reqcoon/rizzdeck/rizzdeck.json`.
- Existing public CLI commands (`reqcoon search`, `reqcoon show`, `reqcoon report`,
  `reqcoon init/update/doctor/uninstall`) and MCP tools (`reqcoon mcp --readonly`) remain
  unchanged.
