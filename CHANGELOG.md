# Changelog

All notable changes to `@cmoniq/cmoniq-reqcoon` are documented in this file.

## 0.3.0 - 2026-12-22

### added

- add reqcoon init and uninstall lifecycle commands (SRQ-HRN-093)

### fixed

- resolve symlinks via realpathSync in CLI entrypoint guards (SRQ-HRN-093)
- report not-audited or unknown in check_drift overallState instead of aligned (SRQ-REQ-008, SRQ-REQ-041)

### Documentation

- document reqcoon init and uninstall commands (SRQ-HRN-093)
- document check_drift overallState precedence in bridge-answers (SRQ-REQ-008, SRQ-REQ-041)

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
