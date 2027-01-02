# Changelog

All notable changes to `@cmoniq/cmoniq-reqcoon` are documented in this file.

## 0.13.1 - 2027-01-02

### Fixed

- Included `WORKFLOWS.md` in the published npm tarball so `reqcoon init`, `reqcoon update`, and `reqcoon doctor` validate the bundled rizzdeck cleanly after installing from npm.

## 0.13.0 - 2027-01-02

### Added

- Added a low-priority, snoozeable `rizzstructions` nudge (`reqcoon workflows nudge dismiss [--clear]`) when an agent reads or edits a `WORKFLOWS.md` file whose `Step commands:` are not yet wired into a project `rizzdeck`.

### Changed

- Retired runtime `workflow-steps` live-guidance delivery from `reqcoon`; workflow `Step commands:` are now compiled directly into `rizzdeck` `tool.before` guards via `@cmoniq/cmoniq-rizzler`.

### Fixed

- Skipped 2-column *"Where the old IDs went"* migration tables in the `req-house-style` adherence check so legacy ID mapping tables are not misflagged as requirement tables.
- Fixed test-path resolution in cross-tool test suites.

### Documentation

- Documented `reqcoon workflows nudge` and updated `README.md`, `docs/reference.md`, and `llms.txt` for `rizzdeck`-compiled workflow step guards.

## 0.12.1 - 2027-01-01

### Changed

- Updated MCP server latency verification to check response times against the live records service.

### Documentation

- Updated `README.md` and `llms.txt` with companion integrations for `rizzstructions`, `wotter`, and `tracehound`, plus workflow tracing and shared interface map summaries.

## 0.12.0 - 2026-12-31

### Added

- An agent gets the steps of a workflow at the moment when it starts one of them. Name the commands or MCP tools under `Step commands:` in `WORKFLOWS.md`; the agent then gets these steps and the ways to recover, word for word. This needs `rizzstructions`. Its version 0.16.0 takes at most 4 KB for one text, so longer steps need a newer version.
- A workflow can point to steps of another workflow instead of repeating them. `reqcoon workflows --check` reports a pointer or a step command that leads nowhere.
- A workflow can cover several projects: it may trace to the requirements of every project that the manifest lists under `dependencies`.
- The new skill `workflow-house-style` helps agents to write workflows that are short and true.
- The Cockpit opens the map of connected tools from a button in its header.
- `reqcoon landing-records --snapshots-only` stores the version of a landing without starting audits in the background.

### Changed

- Reading from a records service is much faster when it holds many versions. `reqcoon` now fetches the content of only those versions that an answer needs. Update the service and the clients: a new client works with an older service, but stays slow.
- The local cache is much smaller for the same reason. An older version that you select while you are offline is shown without its content, and the view says so.
- `reqcoon workflows --check` names a project whose folder is missing on this computer as not checked, and no longer reports its files as missing.
- For programs that use the package: `requirementCount` of a listed system version is missing when the content of that version was not read.

### Fixed

- The MCP server starts at once and reads the records at the first tool call. Before, an editor with a time limit for the start could drop the server.
- Files of a project inside another project no longer cause the warning that they are not linked to a requirement.
- `reqcoon` now recognizes that `rizzstructions` has delivered a hint. Before, no hint ever counted as delivered.

## 0.11.1 - 2026-12-31

### Changed

- Read the decider and reviewer defaults from the configured operator identity.

### Fixed

- Use a synthetic workspace identifier in the map siblings and lenses test suite.

## 0.11.0 - 2026-12-31

### added

- move requirement lookup and chain propagation guidance into reqcoon via contribution contract (SRQ-REQ-081, SRQ-REQ-092, SRQ-RIZ-009, SRQ-RIZ-040, SRQ-RIZ-075, SRQ-RIZ-086)
- wire multi-kind workflows and mount shared cmoniq-map with Requirements layer (SRQ-REQ-097, SRQ-REQ-007, SRQ-REQ-010)

### changed

- update SRQ verification cells after reqcoon guidance migration (SRQ-REQ-081, SRQ-REQ-092, SRQ-RIZ-009, SRQ-RIZ-040, SRQ-RIZ-075, SRQ-RIZ-086)

### fixed

- isolate reqcoon preview renderer from host map and config env (SRQ-REQ-007)

### quality

- sanitize public test fixtures for public-leak-scan hygiene (SRQ-REQ-097)

### Documentation

- use lowercase canonical tool names in guidance docs (SRQ-REQ-081)
- document reqcoon native lookup and chain guidance, provenance, and updated boundary (SRQ-REQ-081, SRQ-REQ-092, SRQ-RIZ-009, SRQ-RIZ-040, SRQ-RIZ-075, SRQ-RIZ-086)
- document multi-kind workflows and shared cmoniq-map integration (SRQ-REQ-097, SRQ-REQ-007, SRQ-REQ-010)

## 0.10.1 - 2026-12-30

### Changed

- Require `@cmoniq/cmoniq-rizzler` `^0.8.0`.

### Fixed

- Remove failed atomic temporary files and sweep orphaned snapshot temp files left behind by dead processes in offline mode.
- Fix vision-linked use-case column layout, version chip sizing, and empty-project tier header reset in `reqcoon ui`.
- Compare requirement table rows by ID in the requirement wording check.
- Report concrete skill drift causes and non-looping remediation steps in `reqcoon doctor`.

### Documentation

- Document offline-mode atomic temporary-file orphan cleanup.

## 0.10.0 - 2026-12-28

### Added

- `reqcoon impact` names the requirements, their whole chains and all linked files that a change affects. It reads the Git changes, the active rattorney work, or the paths and ids you pass.
- `reqcoon report` takes `--project` and `--system-version`, and names the version and its unit and deployment test results. `reqcoon show` names the active version and the state of the last audit, also for product requirements, epics and use cases.
- `reqcoon-records show` finds a system version by its name.
- The web page opens a requirement from its address and has a compact view for IDE panes.

### Changed

- An audit of a requirement or a whole chain counts as outdated when a test result or a requirement above it changes. A change to an unrelated neighbour no longer affects it.
- Refusals name the way out.
- The web page clears old content as soon as it loads something new, and the layout no longer jumps.

### Fixed

- Known discovery calls of MCP clients are logged as information and no longer as errors.
- The top bar of the web page fits narrow phone screens, and the page no longer shifts when its fonts arrive.

### Documentation

- Describe the impact lookup, outdated audits and the views of a version.

## 0.9.2 - 2026-12-28

### fixed

- enforce strict systemVersionId validation and committed UC/EPI chain checks (SRQ-REQ-095)
- fix 375px reqflect/HUD/Filters collisions, self-host fonts, and default to Dark (SRQ-REQ-032, SRQ-HRN-109)
- center Projects drawer cleanly inside viewport and enforce 44px pull-tab on narrow screens (SRQ-REQ-032, SRQ-HRN-109)
- filter Cockpit semantic audits and reviews by project (SRQ-REQ-008, SRQ-REQ-095)
- prevent session-audit stand-ins from masking current automated audit-reports (SRQ-REQ-008, SRQ-REQ-095)
- kill test process group on timeout and bound landing-audits worker subprocesses (SRQ-REQ-057, SRQ-REQ-080, SRQ-HRN-111)
- remove personal name and private path from CLI help and req-house-style rizzdeck (UC-REQ-001)

### Documentation

- document session-audit tables, local SQLite/outbox contract, and snapshot node kinds (SRQ-REQ-095, SRQ-REQ-080, SRQ-REQ-064)
- document current audit-report precedence in records-service.md (SRQ-REQ-008, SRQ-REQ-095)

## 0.9.1 - 2026-12-27

### Fixed

- Copy the `design-system/` stylesheets into the standalone container runtime image so `reqcoon` and `reqcoon-records` start cleanly in Docker without missing-stylesheet errors.

## 0.9.0 - 2026-12-27

### Added

- Add the parallel `reqcoon session-audit` workflow and stand-in views, with local `.reqcoon/records.db` persistence for `record-audit`, `--dry-run` preview, structured `--input` citation verification, and automatic post-land snapshot binding.
- Add ontology contract validation (`authority`, `ucs`, edge contracts, and explicit scoped `avoid` rules) along with local `Terms` parity checks.
- Add a live Cockpits switcher, `Ctrl+K` quick-jump palette, and running-UI reuse in the Topology Cockpit.
- Add a structural `DESIGN.md` contract for the `reqcoon` UI and `reqcoon-before-session-audit` conditional instruction guidance.

### Changed

- Align `auditPhases[].verdict` validation across `audit-report` and `session-audit` records to `adequate`, `gaps-found`, or `not-applicable`.

### Fixed

- Match the consolidated narrow-screen 44 px domain-chip rule in the Topology Cockpit drawer test and align `session-audit` CLI test fixtures with the `adequate` phase verdict vocabulary.

### Documentation

- Document all six requirement status dimensions in `docs/reference.md`, and document `session-audit` records, stand-in version views, access rights, and local `records.db` storage in `docs/records-service.md` and `docs/reference.md`.

## 0.8.1 - 2026-12-27

### Fixed

- Raise the default records service and CouchDB request timeout from 5 s to 30 s so large multi-megabyte `system-version` pages succeed over remote links and under concurrent startup load.
- Classify aborted or timed-out HTTP response body reads in `RecordsClient` and `CouchdbRecordsStore` as `RecordsUnavailableError` instead of swallowing them into generic internal errors, preserving offline cache and outbox fallback behavior.
- Bound CouchDB `_all_docs` scans by `<kind>:` `startkey`/`endkey` prefix when `filter.kind` is set, avoiding full-database scans over unrelated `system-version` documents on filtered queries.

### Changed

- Route offline CLI output through standard stream writes and build package outputs atomically.

## 0.8.0 - 2026-12-26

### Added

- Validate and persist optional `codeQuality` and `auditPhases` sub-review arrays on `audit-report` records while preserving content IDs of legacy reports.
- Support `reqcoon-records test --status <passed|failed|error>` (with `--command`, `--kind`, `--detail`, `--url`, offline outbox/local recording, and cross-repo snapshot ID parity), explicit `record_test_reports` opt-in in `.reqcoon/records.json`, and scoped external-repository audit planning on landing.
- Add Cockpit `#project/#node` deep links, sibling rattorney/Studio links, and inbound `Tasks in rattorney` links on requirement and artefact detail windows.

### Fixed

- Ignore angle-bracket template placeholders (`<...>`) when scanning inline `ref:` file links.
- Automatically snapshot changed or unrecorded same-repository workspace projects during `reqcoon landing-records`.

### Documentation

- Document `audit-report` sub-review fields (`codeQuality`, `auditPhases`) and `reqcoon-records test` CLI flags in `docs/records-service.md` and `docs/reference.md`.

## 0.7.0 - 2026-12-26

### Added

- Add a `Restart=always` `systemd --user` unit installer for `reqcoon ui`.

### Changed

- Judge audit freshness by requirement wording and snapshot `termsHash`.
- Tighten the requirements house-style guide to fit into a single compact skill message.

### Documentation

- Document the `reqcoon ui` systemd unit installer and wording-based audit freshness (`termsHash`).

## 0.6.0 - 2026-12-24

### Added

- Add opt-in telemetry (`reqcoon telemetry`), feedback submission (`reqcoon feedback`), `doctor` telemetry status, opt-in lifecycle pulses, local usage recording, and `rizzplay` `pushFunction` integration.
- Implement human requirement-review and audit-gated alignment-review staleness tracking.

### Changed

- Hash `Terms` per SRQ and exclude defining spec files from `srq.docs`.
- Set Tier 1 `alwaysLoad` metadata on the `reqcoon` MCP server and defer reporting tools via `_meta`.
- Require `@cmoniq/cmoniq-config` `^0.5.0`, `@cmoniq/cmoniq-logging` `^0.7.0`, and `@cmoniq/cmoniq-ide-adapter` `^0.8.0`.

### Fixed

- Batch offline snapshot writes into one atomic replace and match cross-version audits and monorepo paths in the read-only bridge.

### Documentation

- Document `reqcoon telemetry`, `reqcoon feedback`, audit-gated alignment-review and requirement-review staleness, per-SRQ `Terms` hashing, and self-spec doc exclusion across `README.md`, `docs/reference.md`, and `llms.txt`.

## 0.5.2 - 2026-12-23

### Fixed

- Make reqcoon test suites independent of host environment naming so verification runs deterministically across machines.

## 0.5.1 - 2026-12-23

### Fixed

- Read existing snapshots under the `recorder` client role in `landing-records` so single-client recorder hosts only snapshot changed projects, and periodically refresh remote `REQCOON_RECORDS_URL` records inside long-lived `reqcoon mcp --readonly` processes.
- Remove the unsupported `--ide` flag from `reqcoon uninstall` and refuse unsupported flags consistently across every lifecycle CLI level.

### Documentation

- Document `check_drift` `overallState` precedence and the `reqcoon ide` command in `docs/reference.md`.

## 0.5.0 - 2026-12-22

### Added

- Add real tool version records and immutable prompt version tracking (`version` and `prompt` CLI surfaces, storage, and client APIs).
- Add `update`, `doctor`, and `uninstall --purge` lifecycle commands, declarative `mcpServer` registration, delegated `reqcoon ide` CLI support, and the compiled `install-reqcoon` bootstrap skill.
- Serialize workspace landing audit planning and warn on untracked incomplete requirements in `reqcoon report`.

### Changed

- Relicense `@cmoniq/cmoniq-reqcoon` from FSL-1.1-ALv2 to Apache-2.0, update package `homepage` to `https://cmoniq.eu/#tool-reqcoon`, add thin GitHub Actions CI workflow and live npm/CI badges, and require `@cmoniq/cmoniq-config` `^0.4.0` and `@cmoniq/cmoniq-ide-adapter` `^0.7.0`.

### Fixed

- Fail closed on prompt and version-name queries and retry stale sockets cleanly.
- Refuse the unsupported `--ide` flag on `reqcoon uninstall`.
- Install `git` in the runtime `Dockerfile` and surface `git` spawn errors explicitly.

### Documentation

- Document tool versions, immutable prompt versions, lifecycle commands, serialized landing audits, untracked incomplete requirement warnings, aligned Clean Uninstall instructions, and an embedded architecture diagram.

## 0.4.0 - 2026-12-22

### added

- add lightweight requirement text-hash lookup and --hashes-only show mode (SRQ-REQ-088)

### changed

- ship verbatim FSL-1.1-ALv2 LICENSE (SRQ-HRN-116)

### fixed

- isolate REQCOON_CACHE_DIR in bridge, landing-records, and snapshot tests (SRQ-REQ-080)
- route queued records through their rightful writer role during read fallback and skip unauthorized kinds instead of parking (SRQ-REQ-061, SRQ-REQ-064)
- support --version and -V in reqcoon records CLIs and remove owner-specific phrasing (SRQ-HRN-093, SRQ-HRN-116)

### quality

- split node-detail.ts and ui/server.ts into single-responsibility modules (SRQ-REQ-007, SRQ-REQ-010, SRQ-REQ-015, SRQ-REQ-020, SRQ-REQ-049, SRQ-REQ-050, SRQ-REQ-080, SRQ-REQ-085)

### Documentation

- document --hashes-only on reqcoon show in reference (SRQ-REQ-088)

## 0.3.0 - 2026-12-22

### Added

- Add `reqcoon init` (`[--yes] [--ide <ide>] [--dry-run] [--json]`) to preview or apply machine setup: register `tools.reqcoon` (including MCP agent permissions) in `cmoniq-tools.json` and install compiled IDE skills.
- Add `reqcoon uninstall` (`[--ide <ide>] [--dry-run] [--json]`) to remove installed `reqcoon` skills and unregister `tools.reqcoon` from `cmoniq-tools.json` while keeping `.specify/` and `.reqcoon/` intact.

### Fixed

- Resolve symlinks via `realpathSync` in CLI entrypoint guards so globally installed npm bin symlinks invoke `reqcoon` and `reqcoon-records-access` reliably.
- Report `not-audited` or `unknown` in `check_drift` `overallState` instead of `aligned` when audited requirements are missing or indeterminate.

### Documentation

- Document `reqcoon init` and `reqcoon uninstall` in `README.md`, `docs/quickstart.md`, `docs/reference.md`, and `llms.txt`.
- Document `check_drift` `overallState` precedence in `docs/reference.md`.

## 0.2.0 - 2026-12-21

### Added

- Local-first, strictly report-only requirement traceability engine (`VIS → PRQ → EPI → UC → SRQ → IMPL / TEST / DOC`) with embedded SQLite default store and pure-JSON workspace/project manifests (`.reqcoon/workspace.json`, `.reqcoon/projects/<id>.json`, `alignment.json`, `reqcoon config migrate`).
- Concept-aware `reqcoon search` and `reqcoon show` with `textHash` digests, bidirectional direct SRQ dependencies, `.reqcoon/ontology.json` lookup and validation, and inline normative reference files (`ref:<path>`).
- Interactive Topology Cockpit (`reqcoon ui`, static `reqcoon cockpit`), strictly read-only JSON-RPC MCP bridge (`reqcoon mcp --readonly`, `reqcoon bridge`), declared functional test runner (`reqcoon test`, unit vs. deployment classes), wording proposals (`reqcoon propose`), immutable system-version snapshots (`reqcoon-records`), and durable offline outbox replay.
- Public Tier 2 kit (`README.md`, `docs/quickstart.md`, `docs/reference.md`, `llms.txt`, and `assets/`).

### Changed

- Resolved config and cache roots via `@cmoniq/cmoniq-config` and structured run archives via `@cmoniq/cmoniq-logging`.
- Separated Automated Alignment Status from Human Review Status so automated checks and audits never overwrite human decisions.

### Fixed

- `reqcoon`, `reqcoon-records`, and the read-only MCP bridge now read versions dynamically from `package.json`; fixed chronological latest-version selection, cross-repo landing snapshots, and local `records.db` reload in the MCP bridge.
