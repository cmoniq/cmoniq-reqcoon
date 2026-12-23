---
title: "System requirements — reqcoon"
draft_state: ai-generated
verified: 2026-12-10
ai_reason: "Updated from Wave B2 v2 draft approved by Simon on 2026-12-10."
---

# System requirements — reqcoon

These rows say what Simon wants, **also when it is not built yet**. They cover expected usage and
common failures rather than rare edge failures.

**`verified`** means that the linked tests cover the whole row and passed on 2026-11-30 (revision
`7e79214`, in a copy without network access; all 152 tests passed). The suite ran again on
2026-11-30 with the state `partial`: 154 tests passed, 0 failed, and on 2026-12-02 in a copy
without network access: 161 tests passed, 0 failed, with SRQ-REQ-019 `verified`. On 2026-12-04
the suite of this project ran again: 299 tests, 285 passed, 0 failed, 14 skipped (the tests that
need docker) — with SRQ-REQ-020 and SRQ-REQ-043 `verified`. On 2026-12-05 the suite of this
project ran again with the pilot of reqflect: 360 tests, 346 passed, 0 failed, 14 skipped (the
tests that need docker). **`implemented`** means completely built, but with missing or incomplete
proof. **`violated`** means built in a way that breaks the row.
**`open`** means not built, also when that is not confirmed. **`partial`** means required, and only
partly built: the verification then starts with "Partly built:" and says what is missing.

## Terms

| Term | Meaning |
|---|---|
| **node** | a vision statement, product requirement, epic, use case or system requirement, or a linked code file, test or documentation page |
| **connected** | everything above and below a node in its chain |
| **alignment findings** | missing linked files, uncovered tracked code files, undocumented config parts, stale audits, and test failures reported by reqcoon |
| **audit** | the check by the agent of reqoncile whether the connected nodes fit together |
| **audit report** | the result of an audit: the verdict, its confidence, the evidence, unclear wording, the system version and the hashes of the connected nodes. If something that the audit used has changed, it is outdated, but is still shown |
| **system version** | a named configuration of versions that belong together: of the projects and, on the board, also of the deployed services |
| **test report** | all results of one run of unit or deployment tests, with its system version |
| **release notes** | the notes for one system version. The changelogs of the tools stay in Git, and are only linked |
| **prompt version** | an immutable, versioned prompt definition belonging to a system, with prompt identifier, prompt class, SemVer version, profile, target IDE, ordered turns, SHA-256 content hash, and optional expected promises, tool-version map, and predecessor link |
| **snapshot** | the nodes, links and hashes of exactly the commits of a system version, with the text of the requirements, but without code or other file contents. It never changes |
| **records** | audit reports, test reports, human reviews, system versions with their snapshots, release notes and, once they are built, proposals |
| **documented state** | what the requirements page says: `proposed`, `planned`, `open`, `partial`, `blocked`, `implemented`, `verified`, `violated` or `declined` |
| **agentic state** | the two agentic reviews of the last audit report |
| **agentic requirement review** | what the agent of reqoncile found about the wording and the content of the connected requirements: `sound` or `flawed` with its findings, each with a confidence from 0% to 100%, or `unaudited`. It can also be outdated |
| **agentic alignment review** | what the agent of reqoncile found about whether the connected nodes fit together: `aligned` or `drifted`, each with a confidence from 0% to 100%, or `unaudited`. It can also be outdated |
| **test result** | the last recorded run of the linked tests for the shown system version: `passed`, `failed` or `unknown`. Unit and deployment tests are shown separately |
| **human review** | the two human reviews of a requirement |
| **human requirement review** | what the developer decided about the wording and the content of a requirement: `accepted`, or `disputed` with a reason. It is a review verdict only — it never changes the documented state in `.specify/` — and is outdated when the text has changed |
| **human alignment review** | what the developer decided about whether the product fulfils a system requirement: `fulfilled` or `violated`. It can also be outdated |
| **unreviewed** | a requirement that has neither a human nor an agentic requirement review |
| **row** | a requirement row of a table: `ID \| Requirement \| Verification \| Serves \| State`. A cell may carry a pipe: it is written with a backslash before the pipe, and the reader takes it as one cell |
| **normative reference file** | a repository file (such as an active JSON configuration file or structured specification file) declared inline via `ref:<relative-path>` on a vision statement, product requirement, epic, use case, or system requirement, resolved relative to the project root with a content hash tracked separately from the declaring requirement's own text hash |

## UC-REQ-001 — Check whether my projects do what their requirements say

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-006 | WHEN the definition of a system requirement, the `## Terms` section of the system-requirements file defining the system requirement, or any linked implementation file, test file, external documentation file, or normative reference file of the system requirement has changed since the last audit of the system requirement, reqcoon shall show the agentic state from the last audit as outdated; AND reqcoon shall exclude the system-requirements file defining a system requirement from the linked documentation files of the system requirement so that editing an unrelated system requirement row or non-terms note in the same system-requirements file leaves the definition hash, documentation hash, and audit freshness of unchanged system requirements intact. | Test — TST-REQ-006: Partly built: changed files, outdated audits, `## Terms` hashing, and self-file exclusion preserving neighbor freshness are shown (`test/report.test.ts`, `test/audit-state.test.ts`, `test/srq-isolation-hash.test.ts`). Missing: changed test results, and audits of the whole chain | UC-REQ-001 | partial |
| SRQ-REQ-008 | reqcoon shall show, for each requirement, the result and the confidence of its last audit by reqoncile as its agentic state, or show it as `not-audited` when no audit exists and `outdated` when something the audit used has changed. | Test — TST-REQ-008: Partly built: `test/audit-state.test.ts` covers that the state of the reqcoon records service is the agentic state of a system requirement, and that the state of reqcoon wins over it. Missing: the product requirements, the epics and the use cases | UC-REQ-001 | partial |
| SRQ-REQ-009 | reqcoon shall expose the states and alignment findings of the projects through its command line. | Test — TST-REQ-009: `test/cli.test.ts`, `test/reqcoon-cli.test.ts`, `test/reqflect-cli.test.ts`, `test/reqflect-map.test.ts` | UC-REQ-001 | verified |
| SRQ-REQ-010 | reqcoon shall show, distinctly for each requirement, its documented state, test result, agentic requirement review, agentic alignment review, human requirement review, human alignment review, and any missing linked files. | Test — TST-REQ-010, TST-REQ-034: `test/cockpit-cards.test.ts`, `test/cockpit-marks.test.ts`, `test/review-kinds-panel.test.ts`, `test/audit-state.test.ts`, `test/partial-explain-box.test.ts`, `test/reqflect-ui.test.ts`, and `test/reqflect-map.test.ts` cover distinct rendering of documented state, test result, all four review kinds, and missing files. | UC-REQ-001 | verified |
| SRQ-REQ-011 | reqcoon shall report alignment findings without blocking any work. | Test — TST-REQ-011: `test/cli.test.ts` covers an output with outdated requirements, and `test/elements.test.ts` a warning. An output with an incident is not covered | UC-REQ-001 | implemented |
| SRQ-REQ-041 | reqcoon shall summarise the states for each project and for all projects. | Test — TST-REQ-041: Partly built: `test/report.test.ts` covers today's states for one project, and the reviews. Missing: the test results and documented states, and a test of the summary of all projects | UC-REQ-001 | partial |
| SRQ-REQ-091 | WHEN `reqcoon` evaluates a workspace while `rattorney` ongoing work is available, `reqcoon` shall emit a report-only `untracked-incomplete-srq` warning for every system requirement in state `partial` or `open` whose identifier is cited by neither an active `rattorney` request nor an unfinished non-`audit-plans` `rattorney` task; AND WHEN `rattorney` is unconnected or unavailable, `reqcoon` shall emit no `untracked-incomplete-srq` warning. | Test — TST-REQ-091: `test/untracked-incomplete-srq.test.ts` covers emitting report-only `untracked-incomplete-srq` warnings for untracked `partial`/`open` SRQs while `rattorney` ongoing work is available, suppressing warnings for tracked or verified SRQs, and emitting none when `rattorney` is unconnected or unavailable. | UC-REQ-001 | verified |
| SRQ-REQ-092 | reqcoon shall export a rizzplay push function that compiles and writes the `reqcoon` rizzplay into the rizzplay store through `@cmoniq/cmoniq-rizzler`, and WHEN `reqcoon init --yes` or `reqcoon update` registers `reqcoon` in `~/.config/cmoniq/cmoniq-tools.json`, reqcoon shall record that `pushFunction` in `tools.reqcoon` so `rizzstructions` can refresh and adopt `reqcoon` without failing `rizzstructions doctor`. | Test — `test/telemetry-cli.test.ts` covers exporting and invoking `reqcoon`'s rizzplay push function and recording `pushFunction` in `tools.reqcoon` during `reqcoon init --yes` and `reqcoon update`. | UC-REQ-001 | implemented |
| SRQ-REQ-093 | reqcoon shall expose `reqcoon telemetry [status\|preview\|enable\|mute\|disable\|reset-id] [--json]` and `reqcoon feedback [--rating 1-5] [--category <cat>] [--summary <text>] [--origin human\|agent_assisted] [--dry-run\|--send] [--json]` delegating to `cmoniq-config` and redacting summaries through `cmon-logging`, shall report `telemetry` status (`dailyPulse`, `checkIns`) in `reqcoon doctor --json`, shall opportunistically dispatch a `daily_pulse` when opted in and one opted-in `uninstall` pulse on `reqcoon uninstall` without ever sending network requests while `dailyPulse` is `false`, shall clear `installId` when `reqcoon uninstall --purge` removes the last registered Cmoniq tool, and shall record local command, refusal, and error counts in `$XDG_STATE_HOME/cmoniq/usage-state.json`. | Test — `test/telemetry-cli.test.ts` covers `reqcoon telemetry`/`feedback` subcommands, `doctor --json` telemetry field, opt-in daily and uninstall pulses with zero network when off, `--purge` cleanup, and local usage recording. | UC-REQ-001 | implemented |

## UC-REQ-002 — Keep a change and its requirements together

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-004 | reqcoon shall report each link to a missing file. | Test — TST-REQ-004: `test/report.test.ts` covers missing code. Missing tests and documentation are not covered | UC-REQ-002 | implemented |
| SRQ-REQ-005 | reqcoon shall show the tracked code files that no requirement covers. | Test — TST-REQ-005: `test/engine.test.ts` and `test/report.test.ts` | UC-REQ-002 | verified |
| SRQ-REQ-019 | reqcoon shall show the declared parts of a configuration that the documentation of the project does not name. | Test — TST-REQ-019: `test/elements.test.ts` | UC-REQ-002 | verified |
| SRQ-REQ-022 | WHEN a change starts or a linked file changes, reqcoon shall provide every affected requirement, its full chain, and all linked artefacts. | Test — TST-REQ-022, TST-REQ-048: Partly built: `test/query.test.ts`, `test/bridge-tools.test.ts`, and `test/bridge-answers.test.ts` cover lookup by search or code file returning the chain and linked tests. Missing: providing them automatically when a change starts, and covering changed tests or documentation pages | UC-REQ-002 | partial |
| SRQ-REQ-081 | rattorney and rizzstructions shall ask the agent of a session for a requirement search or for a citation of requirements only WHILE reqcoon is registered and enabled in the registry of Cmoniq tools. | Test — Partly built: `08_devOps_projects/rizzstructions/src/service/rules.ts` reads the registry of Cmoniq tools and adds the instruction of the requirement search when `isCmoniqToolEnabled("reqcoon", env)` holds — but it adds it as well when the toggle `reqcoonLookup` of rattorney is on, so the instruction speaks while reqcoon is not registered (`test/requirement-identification.test.ts` of rizzstructions proves it). Missing: making the registry the only gate, of the instruction and of the charter clause `contract.requirement-search` of rattorney, and reading the answer strictly on `cmoniq-tools.json` registration/enabled state, plus dedicated tests across all three registry states. | UC-REQ-002 | partial |
| SRQ-REQ-088 | reqcoon shall compute for each product requirement, use case and system requirement a text hash from the id and the requirement text alone, show the text hash in the search output, the show output and the MCP bridge of reqcoon, and WHEN asked for the text hashes of a list of requirement ids, reqcoon shall answer the current text hash of each id and name each id that reqcoon does not hold. | Test — TST-REQ-088: `test/requirement-text-hash.test.ts` covers the hash of the id and the wording with normalised line endings; the wording of a page without its front matter and its field block; a changed verification, state, date of the last check and status line that leave the text hash of a system requirement and of a use case unchanged, and a changed wording that changes both; the text hash in the search output, the show output and their JSON on the command line; the answer for a list of ids with the unknown ids in `notFound`; and the same text hash and `notFound` from the read-only bridge, in its search and its show and over the MCP protocol. | UC-REQ-002 | verified |

## UC-REQ-003 — Propose a change to my product

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-049 | The reqcoon records service shall accept requirement change proposals from any authorized proposing client (`developer`, `agents`, `cli`), and shall accept proposal decisions only from the logged-in developer. | Test — `test/cli-propose.test.ts`, `test/proposal-records.test.ts`, `test/proposal-cockpit.test.ts`, `test/records-access.test.ts` (all passing) | UC-REQ-003 | verified |
| SRQ-REQ-050 | reqcoon shall show a proposal next to the current requirements. | Test — `test/proposal-cockpit.test.ts` (side-by-side Current/Proposed card with accept/reject controls, passing) | UC-REQ-003 | verified |
| SRQ-REQ-073 | WHEN the developer rejects a proposal, reqcoon shall record the reason. | Test — `test/proposal-records.test.ts`, `test/proposal-cockpit.test.ts` (passing) | UC-REQ-003 | verified |
| SRQ-REQ-074 | WHEN the underlying facts of a proposal have changed before its acceptance is stored—whether online or during offline sync—reqcoon shall refuse acceptance and show the proposal as stale or conflicted to the developer. | Test — `test/proposal-records.test.ts`, `test/proposal-cockpit.test.ts` (stale refusal, reject-still-allowed, and parked offline conflict all passing) | UC-REQ-003 | verified |
| SRQ-REQ-075 | A decision shall apply to one proposal only, and shall not be reused. | Test — `test/proposal-records.test.ts`, `test/proposal-cockpit.test.ts` (passing) | UC-REQ-003 | verified |
| SRQ-REQ-077 | WHEN the developer accepts a proposed change of a requirement, reqcoon shall record a human requirement review of the new text as accepted. | Test — `test/proposal-records.test.ts`, `test/proposal-cockpit.test.ts` (passing) | UC-REQ-003 | verified |

## UC-REQ-004 — Monitor the tests and the work on my products

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-024 | reqcoon shall show the ongoing work of each project and the requirements that it belongs to. | Test — TST-REQ-024: `test/rattorney-bridge.test.ts` | UC-REQ-004 | verified |
| SRQ-REQ-038 | reqcoon shall name the system version that it currently displays in its web interface and command line. | Test — TST-REQ-038: Partly built: the web interface and the JSON output of the command line (`test/test-classes.test.ts`, `test/records-version-view.test.ts`) name the tag and the commit of the release. Missing: the text output, and a name for the configuration of versions | UC-REQ-004 | partial |
| SRQ-REQ-057 | reqcoon shall show the latest unit and deployment test results of a chosen system version. | Test — TST-REQ-057: Partly built: the latest result and its kind are shown (`test/test-classes.test.ts`). Missing: choosing a system version, and both kinds for one system version | UC-REQ-004 | partial |
| SRQ-REQ-065 | reqcoon shall keep each system version together with its audit reports, test reports and release notes. | Test — TST-REQ-065: Partly built: `test/records-snapshot.test.ts` covers the snapshot of a version, and `test/landing-records.test.ts` covers that a landing stores exactly one snapshot of the landed commit. Missing: the audit reports and the release notes of the version are not tied to it yet | UC-REQ-004 | partial |
| SRQ-REQ-086 | WHEN building a system-version snapshot, reqcoon shall include each committed vision (`VIS`) and product requirement (`PRQ`) node with its stable ID, content hash, text, and upward links so downstream assessments remain bound to the exact committed intent and a changed vision or PRQ produces a distinct hash. | Test — Built: `test/vision-snapshot.test.ts` snapshots a project with a committed `VIS` and two committed `PRQ` nodes, and proves that the vision statement and the product requirements are nodes with their text and their content hash, that a product requirement is linked upward to the vision statement it names, that a product requirement without a vision statement stays a node, and that an edit of a vision statement or of a product requirement gives a distinct hash while the snapshot of the earlier commit keeps its own hash. | UC-REQ-004 | verified |
| SRQ-REQ-089 | WHEN building or naming a `system-version` record, reqcoon shall preserve commit-based identity while capturing optional committed package metadata (`packageName`, `packageVersion`) and release tag (`releaseTag`), enforce uniqueness of `(system, name)` across distinct commits (accepting identical redelivery and refusing conflicting reuse with a conflict error), support direct lookup by `(system, name)` across the local SQLite store, the CouchDB store, the HTTP records service, the records client, and the benchmark boundary, and expose `reqcoon-records version set\|resolve\|list` so tools and release automation can stamp and resolve canonical released versions. | Test — TST-REQ-089: `test/records-tool-versions.test.ts` proves committed `packageName`/`packageVersion` capture without altering commit-based identity, immutable one-time `name` + `releaseTag` stamping, unique `(system, name)` conflict enforcement, SQLite `version_name` migration backfill and direct lookup across SQLite, HTTP, and `BenchmarkRecordsBoundary`, `renderVersionView`, and `reqcoon-records version set\|resolve\|list`; `08_devOps_projects/lib/test_reqcoon_release_versions.mjs` covers release-hook stamping and historical `release/<tool>-v*` backfill. | UC-REQ-004 | verified |

## UC-REQ-005 — Have all my projects and their connections in one place

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-001 | The developer shall be able to register a project in one central place without changing its repository. | Test — TST-REQ-001: `test/manifest.test.ts` and `test/engine.test.ts` cover the central place. That the repository stays unchanged is not covered | UC-REQ-005 | implemented |
| SRQ-REQ-003 | reqcoon shall read the requirements of a project from the Markdown pages in its `./.specify` folder, or in another folder that its registration names. | Test — TST-REQ-003: `test/engine.test.ts`, `test/parser.test.ts` and `test/manifest.test.ts` cover both | UC-REQ-005 | verified |
| SRQ-REQ-007 | reqcoon shall show each project's registered connections—its named dependencies with reasons, documentation links, and connected rizzstructions instructions. | Test — TST-REQ-007, TST-REQ-014, TST-REQ-018: `test/engine.test.ts` covers reading dependencies; `test/scope-and-docs.test.ts` and `test/ui-dom.test.ts` cover documentation links; `test/rizzstructions-bridge.test.ts` and `test/rizzstructions-manifest.test.ts` cover rizzstructions instructions | UC-REQ-005 | implemented |
| SRQ-REQ-026 | reqcoon shall explain its parts and symbols. | Test — TST-REQ-026: `test/cockpit-section-info.test.ts` covers the explanations of the parts, and `test/ui-dom.test.ts` that the parts exist. Opening the explanations and all symbols are not covered | UC-REQ-005 | implemented |
| SRQ-REQ-032 | WHEN the developer selects an item in the graph, reqcoon shall show only what is connected to it. | Test — TST-REQ-032: `test/cockpit-selection.test.ts` only compares text in the script, not the behaviour | UC-REQ-005 | implemented |
| SRQ-REQ-066 | WHEN the folder or the requirements folder of a registered project does not exist, reqcoon shall show the project as missing. | Test — TST-REQ-066: `test/missing-project.test.ts` covers missing project root and missing requirements folder emitting `missing: true`, a `missing-project` incident finding, and `[missing]` in CLI output. | UC-REQ-005 | verified |
| SRQ-REQ-082 | WHEN a developer looks up a concept, alias or SRQ in the workspace ontology, reqcoon shall show its definition, linked requirements and direct dependencies in both directions offline, and shall reject ambiguous names, unresolved or ambiguous references and cycles in broader terms. An ordinary search for a complete concept ID, label or alias shall rank its directly linked SRQs first within the requested filters and preserve keyword matches. When displaying an SRQ, reqcoon shall name its direct dependencies and dependents within the selected scope. | Test — TST-REQ-082 in `test/ontology.test.ts` covers lookup, validation and the command line. | UC-REQ-005 | implemented |
| SRQ-REQ-085 | reqcoon shall read project-level vision statements (`VIS-<PREFIX>-NNN`) from each project's `.specify/vision/` folder (or the vision path named in its registration), link product requirements upward to them via `**Vision:** VIS-...`, and expose the `VIS → PRQ → UC → SRQ` hierarchy in its report, search, show, and Cockpit graph while keeping direct `PRQ` nodes without a vision valid. | Test — Built: `test/vision-parser.test.ts` covers reading `.specify/vision/VIS-*.md`, resolving `**Vision:**` links on product requirements, keeping unlinked product requirements valid, reporting duplicate vision ids and broken vision links, and the `VIS → PRQ → UC → SRQ` hierarchy of the report. `test/vision-cli.test.ts` covers `search --kind VIS`, `search` without a kind, the refusal of an unknown kind, `show <VIS-ID>`, and `show --tree/--chain` with and without a linked vision statement. `test/vision-cockpit.test.ts` covers the Cockpit: the card of a vision statement and its place before the product requirement it serves, the chain edge from the vision statement to that product requirement, the chain of the selection, the window of the vision statement, a vision statement that no product requirement names, a product requirement without a vision statement beside the linked one, and a project without a vision statement rendering without an empty vision tier. | UC-REQ-005 | verified |
| SRQ-REQ-087 | WHEN a vision statement, product requirement, epic, use case, or system requirement declares one or more normative reference files inline via `ref:<relative-path>`, reqcoon shall resolve every declared normative reference file relative to the project root, keep the content hash of the declaring requirement unchanged when a normative reference file changes, track the content hash of every existing normative reference file separately, mark any audit reading a changed normative reference file outdated, expose every declared normative reference file with path, existence, and content hash in the report, show output, search output, and MCP bridge of reqcoon, and include every committed normative reference file as a `reference` node with content hash and bidirectional requirement links when building a system-version snapshot; AND IF a declared normative reference file escapes the project root or is missing or unreadable on disk, THEN reqcoon shall report a `broken-link` alignment finding naming the declaring requirement identifier and the offending path without aborting report generation. | Test — Built: `test/reference-files.test.ts` covers inline `ref:<relative-path>` extraction and deduplication across VIS, PRQ, UC, and SRQ; unchanged `srqHash` and `contentHash` on reference-file edits while tracking separate reference-file hashes and marking audits reading a changed reference file outdated; `broken-link` findings on missing and path-escaping (`..` / absolute) references without aborting report generation; exposure in `report`, `show`, and `search`; and `reference` snapshot nodes with hashes and bidirectional links in `buildSystemVersionSnapshot`. `08_devOps_projects/reqoncile/test/reference-files-audit.test.ts` covers `reqoncile` consuming `references` into audit material and start/changed nodes. | UC-REQ-002, UC-REQ-005 | verified |

## UC-REQ-006 — Review requirements myself

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-015 | reqcoon shall show which requirements come from an AI and are not accepted in a human requirement review yet, and why they were written. | Test — TST-REQ-015: Partly built: `test/scope-and-docs.test.ts` covers the data, and `test/ui-dom.test.ts` that the mark and the box exist. That the reason is displayed is not covered | UC-REQ-006 | partial |
| SRQ-REQ-020 | WHEN a human alignment review is recorded for a system requirement, reqcoon shall store it as `fulfilled` or `violated`. | Test — TST-REQ-020: `test/cockpit-review.test.ts` covers the review as fulfilled and as violated, a fulfilment whose linked file is missing and a fulfilment whose functional test fails: the decision of the developer is recorded either way, and the evidence against it stays visible next to it | UC-REQ-006 | verified |
| SRQ-REQ-043 | reqcoon shall keep human requirement reviews, human alignment reviews, agentic requirement reviews and agentic alignment reviews separate and independent. | Test — TST-REQ-043: Partly built: `test/review-state.test.ts`, `test/cockpit-review.test.ts`, `test/bridge-answers.test.ts`, and `test/review-kinds.test.ts` cover separation of human and agentic reviews and of requirement and alignment reviews. Missing: full end-to-end verification across all four review kinds in the UI | UC-REQ-006 | partial |
| SRQ-REQ-045 | WHEN the text of a requirement changes—or, for a human alignment review, when an audit finds an affecting change—reqcoon shall show the affected human review as outdated. | Test — TST-REQ-045: `test/human-review-staleness.test.ts` and `test/review-state.test.ts` cover requirement-review staleness on SRQ/PRQ/EPI/UC text edits, alignment-review staleness on text edits and audit-detected affecting changes (`drifted`, or `aligned` after a `violated` review) while leaving unaudited or non-affecting file edits current, `reqcoon show` `(outdated)` rendering, and read-only bridge snapshot staleness. | UC-REQ-006 | implemented |
| SRQ-REQ-067 | WHEN the developer records a human requirement review for any requirement, reqcoon shall store it as `accepted`, or as `disputed` with a recorded reason. | Test — Partly built: `test/records-review-kinds.test.ts`, `test/review-kinds.test.ts`, and `test/review-kinds-panel.test.ts` cover schema validation, writing accepted/disputed reviews with reasons, and UI panel endpoints. Missing: full live deployment verification against the board records service | UC-REQ-006 | partial |
| SRQ-REQ-071 | reqcoon shall show a requirement that has neither a human nor an agentic requirement review as unreviewed. | Test — TST-REQ-071: `test/missing-project.test.ts` and `test/review-kinds.test.ts` cover `requirementReview.state === "unreviewed"` when neither a human nor an agentic requirement review exists. | UC-REQ-006 | verified |

## UC-REQ-007 — Persist records durably and keep working offline via the records service

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-REQ-061 | WHEN a reqcoon records service is configured, reqcoon shall store its records in one shared database that every client accesses through the reqcoon records service, using the local snapshot and outbox only while the service is unreachable (SRQ-REQ-064) and falling back to `.reqcoon/records.db` only when no service is configured (SRQ-REQ-080). | Test — Partly built: `test/records-service.test.ts`, `test/records-http.test.ts`, `test/records-access.test.ts`, `test/records-scope.test.ts`, `test/records-secret-check.test.ts`, `test/records-serve.test.ts`, and `test/cockpit-records-access.test.ts` cover the CouchDB store, HTTP records service, access control, and secret checks. Missing: full cutover of all legacy file-backed records on the board | UC-REQ-007 | partial |
| SRQ-REQ-064 | WHILE the reqcoon records service cannot be reached, clients shall continue working against a local snapshot and durable outbox—including proposal decisions—and sync queued records automatically when the service returns. | Test — TST-REQ-064: Partly built: `test/offline-cache.test.ts`, `test/offline-records.test.ts`, `test/offline-shared-autosync.test.ts`, `test/records-sync.test.ts`, and `test/proposal-cockpit.test.ts` cover offline snapshot, durable outbox, report overlay, the delivery of the queued records by the command line, and reconnect sync against a mock service. Missing: end-to-end live verification against the deployed board service | UC-REQ-007 | partial |
| SRQ-REQ-080 | WHEN no service of the records is configured, reqcoon shall keep its records in the local store of the workspace — `.reqcoon/records.db` — and shall read and write them there. | Test — TST-REQ-080 includes `test/landing-records.test.ts` for offline and remote landing snapshots. `test/records-local-store.test.ts` covers the local store of the workspace: the records are read from it, a write goes into it, the rights of the client hold, and a service that is configured keeps the records where they are. Missing: the Cockpit has no test of its own in the local mode, and the client command `reqcoon-records` still asks for a service | UC-REQ-007 | implemented |
| SRQ-REQ-083 | WHEN receiving a benchmark setup, run or event, reqcoon shall validate the schema, content identity, version scope and parent references and accept identical redelivery without duplicating records. | Test — TST-REQ-083: `test/records-benchmark.test.ts` covers the service: the shape of the three kinds of the v1 contract of benchhound, the identity of a record (the ids of the synthetic example of the contract) and the storage of the fixture. `test/records-benchmark-schema.test.ts` covers the schema of the contract itself: the variables of a setup are named once, a limit of time is at least one millisecond and a record of another version is refused. `test/records-benchmark-rules.test.ts` covers the rules of the lifecycle: the parent of a record, the version it names, the order of the events of a run, the uniqueness of a key of the run and the seal of the run. `test/records-benchmark-store.test.ts` covers both stores — the local store of the workspace and the service over http — where a repeated delivery keeps one record. Missing: no trial with a real benchmark was run | UC-REQ-007 | implemented |
| SRQ-REQ-084 | WHEN queried by setup ID, run ID or system version ID, reqcoon shall return the authorized benchmark records in pages with stable identities and explicit delivery status. | Test — TST-REQ-084: `test/records-benchmark-read.test.ts` covers the read side: the runs of a setup and the events of a run come in pages through the service and through the client over http, the local store and the service answer the same pages, the local store of an older version keeps its records and gains the filter, a client that may not read the project of the parent is refused, a parent that is not there is refused instead of answered with a page of nothing, the service names the `benchmarkRecordsV1` capability, a peer that does not name it is an incompatibility and not an outage, a peer that cannot be reached is an outage, a store that cannot be reached is never read as zero trials, a record that waits in the outbox is provisional and the same record is confirmed after the replay, and the replay of an outage delivers the setup before the run and the run before its events. Missing: no trial with a real benchmark was run | UC-REQ-007 | implemented |
| SRQ-REQ-090 | reqcoon shall store immutable `prompt-version` records identified by the SHA-256 hash of their content, advertise the `promptVersionsV1` capability on the records service, verify the SHA-256 `contentHash` of ordered prompt turns, refuse prompts carrying detected credentials, enforce uniqueness of `(system, promptId, profile, ide, version)` across differing content (accepting identical redelivery and validating any non-null `previous` parent), restrict writes to `developer`, `recorder`, and `benchhound` while scoping reads to authorized projects, support filtered pagination by `system`, `promptId`, `version`, `profile`, and `ide`, expose `reqcoon-records prompt put\|sync\|list\|show` (including idempotent ingestion of `install-prompts.lock.json`), and validate optional `promptVersionId` on benchmark setup tasks and optional `systemVersionId` on benchmark setup components against stored authorized records. | Test — TST-REQ-090: `test/records-prompt-versions.test.ts` and `test/records-access.test.ts` prove `prompt-version` shape/SemVer/`contentHash` validation, secret refusal, `previous` parent check, unique `(system, promptId, profile, ide, version)` conflict guard and idempotent redelivery, role access and Marvin project scoping, `promptVersionsV1` capability negotiation (fail closed on older peers), SQLite/HTTP/client/benchmark-boundary filtering, `reqcoon-records prompt put\|sync\|list\|show`, and `benchmark-setup` parent validation of optional `promptVersionId` and component `systemVersionId`; `08_devOps_projects/lib/test_reqcoon_release_versions.mjs` proves idempotent sync of the real `install-prompts.lock.json`. | UC-REQ-007 | verified |

## Reasons and limits

- **SRQ-REQ-003:** A duplicate ID is an error. Today, it is only a warning.
- **SRQ-REQ-008:** reqcoon does not start audits. Today, it calculates `stale`, `drifted`, `aligned` and
  `unimplemented` from the documented state, the links, the test results and the audit reports of the
  service — and never from the reviews of the humans.
- **SRQ-REQ-010:** Consolidates former SRQ-REQ-010 and 034 (Wave B2 review, 2026-12-10). Missing files
  and failed tests are shown on their own; they do not set the agentic state, though the agent gets them
  in the audit. On graph cards, reqcoon aggregates the reviews into two compact pills — **Spec**
  (requirement review) and **Product** (alignment review) — showing the agentic verdict by default and
  switching to the human verdict with a human marker when a human review exists, plus small indicators
  for human-vs-agentic disagreement, failed tests, missing files, and AI-authored/unreviewed items. The
  detail window shows all six kinds of state separately.
- **SRQ-REQ-015:** That a requirement comes from an AI is a mark, and not a state.
- **SRQ-REQ-019:** The registration of the project names the pages that list its parts
  (`coverage.element_docs`), and a page names a part by its exact id (`skill:calendar-and-preparation`).
  A project that names no page is not checked against one.
- **SRQ-REQ-043:** Consolidates former SRQ-REQ-043 and 070 (Wave B2 review, 2026-12-10), ensuring no
  review kind overwrites or alters another.
- **SRQ-REQ-045:** Consolidates former SRQ-REQ-045 and 069 into one cross-area human-review staleness
  rule (Wave B2 review, 2026-12-10).
- **SRQ-REQ-061:** Consolidates former SRQ-REQ-061 and 062 (Wave B2 review, 2026-12-10). Requirements,
  links, code, tests and documentation stay in Git; tasks and work records stay in rattorney.
  Attestations are not records, and never become audit reports. This service boundary does not protect
  records from someone who controls the developer's account or has root access to the board.
- **SRQ-REQ-064:** Consolidates former SRQ-REQ-064 and 078 into one cross-area offline snapshot &
  outbox rule (Wave B2 review, 2026-12-10). The command line still shows the requirements and links of
  the local checkout and never shows unavailable records as missing, unaudited or unreviewed. The
  end-to-end live verification against the deployed board service is still missing: the attempt of
  2026-12-15 failed because the board was unreachable from the workspace and because the command line
  had no service of the records configured, so reqcoon sync delivered no record (the JSON reported
  `configured: false`).
- **SRQ-REQ-065:** Missing audits, tests and release notes are shown as missing. How release notes are
  generated is decided later. The snapshot is needed because the board has only a part of the files of
  simon-workbench.
- **SRQ-REQ-067:** Consolidates former SRQ-REQ-067 and 068 (Wave B2 review, 2026-12-10). `disputed` is
  strictly a human review verdict in reqcoon's store (flagging wording or scope that needs revision or
  removal); it never modifies the documented state (`declined`) in `.specify/`, keeping reqcoon
  read-only toward Git.
- **SRQ-REQ-049:** Consolidates former SRQ-REQ-049, 052 and 072. Work on an accepted proposal starts as
  today, in a chat.
- **Server:** A page cannot stop the server, and changes need a CSRF token. Both stay, without a
  requirement.
- **SRQ-REQ-087:** Approved by Simon on 2026-12-18 (draft v2). Inline `ref:<relative-path>` is the sole declaration syntax; edits to a normative reference file leave the declaring requirement's own text hash (`srqHash` / `contentHash`) unchanged and are tracked through the reference file's own content hash so active configuration files (such as JSON catalogs) stay live single sources of truth without invalidating human requirement-wording reviews.
- **SRQ-REQ-089:** Approved by Simon on 2026-12-22 (`1A`). `system-version` keeps commit-based identity so existing version IDs stay stable; `name` holds canonical released SemVer versions, unique per `system`, while `packageName`, `packageVersion`, and `releaseTag` carry non-identity package and release metadata.
- **SRQ-REQ-090:** Approved by Simon on 2026-12-22 (`2A`). `prompt-version` hashes semantic content (excluding wall-clock `createdAt`) so repeated lockfile syncs are deterministic and idempotent, while reusing `(system, promptId, profile, ide, version)` for different content is refused with `409 conflict`.

## Where the old IDs went

| Old ID | Place |
|---|---|
| SRQ-REQ-002 | removed: no project is external |
| SRQ-REQ-012 | removed: SRQ-RCL-013, 018 and 019 of reqoncile |
| SRQ-REQ-013 | removed: no project uses it |
| SRQ-REQ-014, 018 | merged into SRQ-REQ-007 (Wave B2, 2026-12-10) |
| SRQ-REQ-016 | removed: SRQ-PA-001 and SRQ-PA-002 of Marvin |
| SRQ-REQ-017 | SRQ-REQ-018 → SRQ-REQ-007 |
| SRQ-REQ-021 | SRQ-REQ-003 |
| SRQ-REQ-023 | removed: SRQ-REQ-008 uses the audits |
| SRQ-REQ-025, 027, 029, 030, 031, 033, 035 and 036 | retired design brief (live UI styles in `src/ui/page/styles/`) |
| SRQ-REQ-028 | removed: the behaviour and its test stay |
| SRQ-REQ-034 | merged into SRQ-REQ-010 (Wave B2, 2026-12-10) |
| SRQ-REQ-037 | SRQ-REQ-057 |
| SRQ-REQ-048 | merged into SRQ-REQ-022 (Wave B2, 2026-12-10) |
| SRQ-REQ-052, 072 | merged into SRQ-REQ-049 (Wave B2, 2026-12-10) |
| SRQ-REQ-062 | merged into SRQ-REQ-061 (Wave B2, 2026-12-10) |
| SRQ-REQ-063, 076 | retired: keeping historical records unchanged is trivial (Wave B2, 2026-12-10) |
| SRQ-REQ-068 | merged into SRQ-REQ-067 (Wave B2, 2026-12-10) |
| SRQ-REQ-069 | merged into SRQ-REQ-045 (Wave B2, 2026-12-10) |
| SRQ-REQ-070 | merged into SRQ-REQ-043 (Wave B2, 2026-12-10) |
| SRQ-REQ-078 | absorbed into SRQ-REQ-064 (Wave B2, 2026-12-10) |
| SRQ-REQ-079 | merged into SRQ-REQ-074 (Wave B2, 2026-12-10) |
