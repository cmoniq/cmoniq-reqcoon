# Changelog

All notable changes to `@cmoniq/cmoniq-reqcoon` are documented in this file.

## 0.3.0 - 2026-12-22

### Added

- Add `reqcoon init` (`[--yes] [--ide <ide>] [--dry-run] [--json]`) to preview or apply machine setup: register `tools.reqcoon` (including MCP agent permissions) in `cmoniq-tools.json` and install compiled IDE skills.
- Add `reqcoon uninstall` (`[--ide <ide>] [--dry-run] [--json]`) to remove installed `reqcoon` skills and unregister `tools.reqcoon` from `cmoniq-tools.json` while keeping `.specify/` and `.reqcoon/` intact.

### Fixed

- Resolve symlinks via `realpathSync` in CLI entrypoint guards so globally installed npm bin symlinks invoke `reqcoon` and `reqcoon-records-access` reliably.
- Report `not-audited` or `unknown` in `check_drift` `overallState` instead of `aligned` when audited requirements are missing or indeterminate.

### Documentation

- Document `reqcoon init` and `reqcoon uninstall` in `README.md`, `docs/quickstart.md`, `docs/reference.md`, and `llms.txt`.
- Document `check_drift` `overallState` precedence in `docs/bridge-answers.md`.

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
