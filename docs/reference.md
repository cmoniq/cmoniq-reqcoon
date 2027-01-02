<!-- generated: public-kit.docs-breadcrumb -->
<p align="left">
  <img src="../assets/icon.svg" alt="reqcoon" width="28" height="28" align="absmiddle" />
  &nbsp;&nbsp;
  <a href="../README.md">README</a> &nbsp;/&nbsp; <a href="quickstart.md">Quickstart</a> &nbsp;/&nbsp; <strong>Technical Reference</strong> &nbsp;/&nbsp; <a href="../llms.txt"><code>llms.txt</code></a>
</p>
<!-- /generated -->

# reqcoon Technical Reference

Complete CLI commands, alignment status model, JSON manifest structure, ontology rules, read-only MCP bridge, and records store reference for `@cmoniq/cmoniq-reqcoon`.

<!-- generated: public-kit.reference-jump -->
> **Jump to:** [Six Status Dimensions](#six-status-dimensions) · [CLI Commands](#cli-commands) · [Workspace Configuration & Manifests](#workspace-configuration--manifests) · [Read-Only MCP Bridge (reqcoon mcp --readonly)](#read-only-mcp-bridge-reqcoon-mcp---readonly) · [Records Store, Offline Mode & Companion Integrations](#records-store-offline-mode--companion-integrations)
<!-- /generated -->

---

## Six Status Dimensions

`reqcoon` separates six independent status dimensions so deterministic checks, agentic audits, and human decisions never overwrite one another:

| Dimension | Values | Written by | Source of truth |
| :--- | :--- | :--- | :--- |
| **Documented State** | `proposed`, `planned`, `open`, `partial`, `blocked`, `implemented`, `verified`, `violated`, `declined` | Author in `.specify/` | Markdown requirement row |
| **Test Result** | `passed`, `failed`, `unknown` (unit and deployment tests shown separately) | Linked test reports | Records store / `.reqcoon/test-results/` |
| **Agentic Requirement Review** | `sound` or `flawed` with findings and confidence (`0%`–`100%`), `not-audited`, or `outdated` | Selected `reqoncile` `audit-report` or `session-audit` stand-in (current `audit-report` takes precedence) | Records store (never overwritten by human review) |
| **Agentic Alignment Review** | `aligned` or `drifted` with confidence (`0%`–`100%`), `not-audited`, or `outdated` | Selected `reqoncile` `audit-report` or `session-audit` stand-in (current `audit-report` takes precedence) | Records store (never overwritten by human review) |
| **Human Requirement Review** | `unreviewed`, `accepted`, or `disputed` (with reason); may also be `outdated` or `unavailable` | Human reviewer in the Topology Cockpit or `reqflect` | Records store (never changes `.specify/`) |
| **Human Alignment Review** | `unreviewed`, `fulfilled`, or `violated`; may also be `outdated` or `unavailable` | Human reviewer in the Topology Cockpit or `reqflect` | Records store (never changes `.specify/`) |

- **Missing linked files & deterministic rollups:** missing linked files and failed tests are reported on their own alongside summary rollup states (`aligned`, `stale`, `drifted`, `unimplemented`, `orphan`); on graph cards, the Topology Cockpit summarizes requirement reviews and alignment reviews into compact **Spec** and **Product** pills while the detail view shows all six dimensions separately.
- **Provenance (`isAiDraft`)** is orthogonal: an AI-drafted requirement still carries its true documented, test, agentic, and human states.
- **Review staleness:** every human review stores the hashes inspected at sign-off (`srqHash` for requirement reviews; `srqHash`, `implHash`, `testHash`, `docHash` for alignment reviews). Human requirement reviews become outdated when the requirement text changes; human alignment reviews become outdated when the requirement text changes or when a subsequent audit finds an affecting change in the linked files (unaudited file edits or non-affecting aligned audits leave the human alignment review current).
- **Unavailable vs. empty:** when a remote records service cannot be reached, human reviews and audits report `unavailable` — never silently `unreviewed` or empty.

---

## CLI Commands

The package installs three binaries (`reqcoon` / `alignment`, `reqcoon-records`, and `reqcoon-records-access`). Every command level supports `--help` / `-h` (exit `0`) and refuses unknown commands or flags by name (exit `2`).

### `reqcoon` (alias `alignment`)

| Command | Options & arguments | Purpose |
| :--- | :--- | :--- |
| `reqcoon version` | — | Print the package version from `package.json` |
| `reqcoon report` | `[--root <dir>] [--project <id>] [--system-version <id\|name>] [--json]` | Compute alignment report with version configuration name, unit & deployment test results, per-project and all-projects documented-state and test-result summaries, and ontology status |
| `reqcoon search` | `[--root <dir>] [--project <id>] [--path <file>] [--kind <VIS\|PRQ\|UC\|SRQ>] [--limit <n>] [--json] [<query...>]` | Search requirements by keywords (AND within one row), linked code/test/doc/reference file (`--path`), tier, or ontology concept |
| `reqcoon impact` | `[--root <dir>] [--project <id>] [--path <file> ...] [--base <ref>] [--id <ID> ...] [--query <text>] [--no-git] [--json]` | Automatic change-start and linked-file impact lookup across Git changes, active `rattorney` work, and explicit files/IDs, returning every affected requirement, its full chain (`VIS → PRQ → EPI → UC → SRQ`), and all linked artefacts (`impl`, `tests`, `docs`, `references`, test commands) |
| `reqcoon show` | `<ID...> [--root <dir>] [--project <id>] [--chain \| --tree] [--tests] [--hashes-only] [--json]` | Inspect `VIS`, `PRQ`, `EPI`, `UC`, `SRQ`, or `WF` IDs with active version, `textHash`, agentic audit state (result/confidence/`outdated`/`not-audited`), AI provenance/reason, direct dependencies, workflows, chain, and linked tests (`--hashes-only` returns text hashes directly without full alignment or remote review lookups) |
| `reqcoon workflows` | `[--root <dir>] [--project <id>] [--kind <kind>] [--check] [--map-layer] [--json]` | List and validate multi-kind workflow specifications (`ui`, `agent`, `dev`, `ops`, `cli`, or custom lowercase kebab-case kinds) declared via `paths.workflows`, verify live `@cmoniq/cmoniq-map` `Connections:` / `Map view:`, verify that `Step commands:` and pointers to other workflows name steps that exist, surface non-blocking rizzdeck-creation nudges (`nudges` in `--json`) for workflows with `Step commands:` not compiled by any workspace rizzdeck, or emit a `@cmoniq/cmoniq-map` `LayerSnapshot` (`--map-layer`). A project whose folder does not exist on the machine is named as not checked and gives no finding (`notChecked` in `--json`). |
| `reqcoon workflows nudge dismiss` | `(--project <id> \| --workflow <WF-ID>) (--for <duration> \| --until <iso> \| --silence \| --clear) [--root <dir>] [--json]` | Persist a local snooze (`--for`, `--until`), permanent silence (`--silence`), or restoration (`--clear`) for workflow rizzdeck-creation nudges under `$XDG_STATE_HOME/reqcoon/workflow-nudge-dismissals.json` (mode `0600`) without blocking workflow checks. |
| `reqcoon ontology` | `[<term or SRQ> \| --check] [--root <dir>] [--json]` | Query or validate `.reqcoon/ontology.json` concepts, aliases, and `dependsOn` edges |
| `reqcoon test` | `[--root <dir>] [--project <id>]` | Execute declared functional test commands and store verdicts in `.reqcoon/test-results/` |
| `reqcoon ui` | `[--root <dir>] [--manifest <path>] [--host <h>] [--port <p>] [--no-open] [--report-file <path>] [--report-interval <s>]` | Serve the interactive Topology Cockpit HTTP UI |
| `reqcoon cockpit` | `[--root <dir>] --out <file.html>` | Render a standalone static HTML Topology Cockpit |
| `reqcoon bridge` | `<summary\|gaps\|drift> [--root <dir>] [--project <id>] [--filter <f>] [--limit <n>] [--allow <csv>]` | Query the strictly read-only bridge from the CLI |
| `reqcoon mcp` | `--readonly [--client <id>] [--root <dir>] [--allow <csv>]` | Serve the strictly read-only JSON-RPC 2.0 MCP server over stdio |
| `reqcoon propose` | `--target <ID> (--text <text> \| --text-file <path>) --reason <text> [--root <dir>] [--system <id>] [--proposer <name>]` | Submit a requirement wording proposal to the records store or offline outbox |
| `reqcoon session-audit` | `--node <ID\|path> --result <aligned\|drifted> --confidence <0-100> --evidence <text> [--project <id>] [--difference <text>] [--auditor <name>] [--model <id>] [--session <id>] [--request <id>] [--client <agents\|cli\|developer>] [--input <file.json\|->] [--dry-run] [--json] [--root <dir>]` | Record an interactive post-implementation `session-audit` stand-in with deterministic disk hashing, automatic committed-version binding, and line-citation verification |
| `reqcoon landing-records` | `[--root <dir>] --base <sha> --commit <sha> [--url <url>] [--json]` | Snapshot a landed commit and plan/record audits of changed requirement nodes |
| `reqcoon record-audit` | `[--root <dir>] --system <id> [--audits-file <path>] [--tasks-file <path>] [--records-file <path>] [--json]` | Store audit records into the local `.reqcoon/records.db` store (when `REQCOON_RECORDS_URL` is unset) or the offline outbox |
| `reqcoon cache-status` | `[--root <dir>] [--json]` | Report the state of the offline records cache |
| `reqcoon sync` | `[--root <dir>] [--dry-run] [--json]` | Synchronize the offline cache with the records service |
| `reqcoon import-reviews` | `[--from <dir> ...] [--apply]` | Compare and optionally import legacy human reviews into the records store |
| `reqcoon config migrate` | `[--root <dir>] [--dir <path>] [--apply] [--json]` | Plan or execute migration from legacy TOML configs to JSON |
| `reqcoon init` | `[--yes] [--ide <ide>] [--dry-run] [--json]` | Preview or apply machine setup: register `tools.reqcoon` (including MCP agent permissions) in `cmoniq-tools.json` and install compiled IDE skills via `@cmoniq/cmoniq-rizzler` |
| `reqcoon update` | `[--ide <ide>] [--dry-run] [--json]` | Refresh `tools.reqcoon` registry metadata and compiled IDE skills idempotently |
| `reqcoon doctor` | `[--ide <ide>] [--json]` | Verify shipped rizzdeck, `tools.reqcoon` registry entry, and installed IDE skills |
| `reqcoon uninstall` | `[--purge] [--dry-run] [--json]` | Remove installed `reqcoon` skills/rizzplays and unregister `tools.reqcoon` from `cmoniq-tools.json` (`--purge` also deletes user `~/.config/reqcoon/config.json`; `.specify/` and `.reqcoon/` stay intact) |
| `reqcoon telemetry` | `[status\|preview\|enable\|mute\|disable\|reset-id] [--json]` | Inspect, preview, enable, mute, disable, or rotate optional anonymous telemetry (`dailyPulse` defaults to off) |
| `reqcoon feedback` | `[--rating 1-5] [--category <cat>] [--summary <text>] [--origin human\|agent_assisted] [--dry-run\|--send] [--json]` | Preview (default) or send redacted voluntary product feedback |
| `reqcoon ide` | `<mcp\|tools\|settings> <command> [options]` | Manage IDE MCP wiring, agent permissions, and Cmoniq registry toggles (the command line of `@cmoniq/cmoniq-ide-adapter`) |
| `reqcoon reqflect` | `<command> [options]` | Delegate to the `reqflect` companion CLI |

### `reqcoon-records` & `reqcoon-records-access`

| Command | Purpose |
| :--- | :--- |
| `reqcoon-records snapshot --system <id> --workspace <dir> [--commit <ref>] [--dry-run]` | Capture an immutable system-version snapshot (`VIS`, `PRQ`, `SRQ`, linked files, normative `reference` nodes, committed package metadata, and hashes) |
| `reqcoon-records version set \| resolve \| list` | Stamp canonical SemVer names and release tags onto `system-version` records, resolve `(system, name)` directly, or list recorded versions |
| `reqcoon-records prompt put \| sync \| list \| show` | Store immutable `prompt-version` records, idempotently sync `install-prompts.lock.json`, and query or inspect versioned prompts |
| `reqcoon-records test --system <id> --workspace <dir> [--status <passed\|failed\|error>]` | Run or record unit/deployment test verdicts bound to a system version |
| `reqcoon-records release-notes --system-version <id> --file <path> [--name <text>] [--supersedes <id>] [--workspace <dir>] [--json]` | Attach immutable release notes (or a correction superseding an earlier entry) to a system version |
| `reqcoon-records show (<version-id> \| --system-version <id> \| --system <id> --name <semver>) [--workspace <dir>] [--json]` | Inspect a recorded system version with its configuration name, latest unit/deployment test results, bound audit reports, test reports, release notes, and missing records |
| `reqcoon-records serve [--host <h>] [--port <p>] [--access-dir <dir>]` | Run the HTTP records service |
| `reqcoon-records switch <rehearse\|compare\|run>` | Rehearse, compare, or run migration of legacy reviews into the records service |
| `reqcoon-records-access add \| list` | Manage per-client bearer access files in the records access directory |

---

## Workspace Configuration & Manifests

All workspace and project manifests use pure JSON managed through `@cmoniq/cmoniq-config`:

| File | Role |
| :--- | :--- |
| `.reqcoon/workspace.json` | Registers multi-project workspaces, allowlists, and optional sibling UI links |
| `.reqcoon/projects/<id>.json` | Per-project specification paths (including optional `paths.workflows` and `paths.design`), `links` (`impl`, `unit_tests`, `deployment_tests`, `docs`), functional `tests`, and `coverage` declarations |
| `alignment.json` | Standalone single-project manifest when no workspace root exists |
| `.reqcoon/ontology.json` | Optional version-1 concept/alias dictionary (`concepts[]`) and explicit cross-project `dependsOn[]` links |

### Normative Reference Files (`ref:<path>`)

Any `VIS`, `PRQ`, `EPI`, `UC`, or `SRQ` row can cite normative files inline with `ref:<relative-path>`. Reference files are resolved relative to the project root, hashed separately from the requirement's `textHash`, included as `reference` nodes in system-version snapshots, and reported as `broken-link` findings if missing or escaping the project root.

### Functional Test Classes

Linked tests and project test suites distinguish two classes:

| Class | Scope |
| :--- | :--- |
| `unit_test` | Self-contained code, fixture, or hermetic test suite (default when omitted) |
| `deployment_test` | Verification executed against a deployed or running environment |

A failing linked test forces the requirement to `drifted` (`test-failed`) and never reports `aligned`.

---

## Read-Only MCP Bridge (`reqcoon mcp --readonly`)

The MCP server exposes exactly five read-only tools scoped to the explicit `--allow` / workspace allowlist and hard-refuses any mutating method or unknown argument:

| MCP tool | Purpose |
| :--- | :--- |
| `reqcoon_project_summary` | Return counts, version provenance, and alignment health for an allowlisted project |
| `reqcoon_list_gaps` | List `drifted`, `not-audited`, `outdated`, and stale-review requirements |
| `reqcoon_check_drift` | Inspect specific drift findings with evidence and linked nodes |
| `reqcoon_search` | Search requirements by keyword, file path, kind, or ontology concept |
| `reqcoon_show` | Return full requirement details, chains, tests, and `textHash` digests |

### The `overallState` of `reqcoon_check_drift`

`reqcoon_check_drift` answers with one `overallState` for everything it checked. The first of these that applies wins, so the state names the worst of the checked projects:

1. `unknown` — the records could not be read: the answer is unavailable, never empty and never "nothing is wrong".
2. `drifted` — a checked requirement drifted.
3. `outdated` — nothing drifted, but an audit speaks about hashes the version no longer has.
4. `not-audited` — nothing drifted and nothing outdated, but a requirement was never audited.
5. `unknown` — a checked project has no known version.
6. `aligned` — every checked requirement is audited and aligned.

A requirement that nobody audited is never counted as `aligned`: the states of the gaps (`drifted`, `outdated`, `not-audited`, `unknown`) come before it.

---

## Records Store, Offline Mode & Companion Integrations

- **Local default:** zero-config embedded SQLite (`records.db`) stores snapshots, reviews, proposals, and benchmark records locally.
- **Offline outbox & sync:** when a remote records service is configured via `REQCOON_RECORDS_URL` and is temporarily unreachable, `reqcoon` queues records in a durable local outbox and replays them cleanly once reachable. See [docs/offline-mode.md](offline-mode.md) and [docs/records-service.md](records-service.md).
- **Optional `rattorney` read-only lane:** setting `REQCOON_RATTORNEY_URL` and `REQCOON_RATTORNEY_READ_TOKEN` lets `reqcoon` read `GET /read/ongoing` to badge in-flight requests in reports and the Cockpit and emit report-only `untracked-incomplete-srq` warnings for `partial` or `open` system requirements cited by neither an active request nor an unfinished non-`audit-plans` task (silent when unconnected or unavailable) without ever writing to `rattorney`.
- **Serialized post-landing audit planning (`landing-records`):** when `.reqcoon/records.json` enables `"automatic_audits": "on"`, `reqcoon landing-records` stores the landed snapshots and schedules one detached, serialized workspace-wide `reqoncile plan-audits` pass behind a repository lock, coalescing overlapping landings instead of spawning one process per project.
- **Per-SRQ definition hashing, chain freshness & doc isolation (`SRQ-REQ-006`, `SRQ-REQ-008`):** each SRQ's `srqHash` covers its row fields plus the defining file's `## Terms` section, while the defining `.specify/system-requirements/*.md` file is excluded from `srq.docs` so editing an unrelated neighbor SRQ row or non-terms note never stales unchanged SRQs. Changed test results (`test-report` transitions or post-audit failing test runs) and edited upstream chain nodes (`VIS`, `PRQ`, `EPI`, `UC`) mark affected SRQ and whole-chain audits outdated while keeping unrelated neighbor SRQs current, and agentic audit state (`aligned`/`drifted` + confidence, `outdated`, or `not-audited`) is surfaced for PRQs, epics, use cases, and SRQs alike.
- **Logging:** structured run archives write through `@cmoniq/cmoniq-logging` under `$CMON_LOG_DIR` or `~/.local/state/cmon-logging/reqcoon/`.
- **Shared System Map & compact map layers (`@cmoniq/cmoniq-map`):** the live Cockpit mounts the shared interactive Cmoniq interface map (`GET /api/map` + `/assets/cmoniq-map/*`, merging `~/.config/cmoniq/map.json` strictly in memory) opening with `reqcoon`'s compact `Requirements` layer (`GET /api/map/layers/requirements` — proven and open counts per part, with outdated audit checks shown only in the side panel) alongside the toggleable `Workflows` layer (`GET /api/map/layers/workflows`).
- **Always-on local Cockpit unit:** from a built clone, `scripts/install_systemd_unit.sh [--root <dir>] [--host 127.0.0.1] [--port 4173] [--records-url <url>] [--no-start] [--print-unit] [--remove]` installs and enables a `Restart=always` loopback `reqcoon-ui.service` user unit serving `reqcoon ui --no-open` (probeable at `GET /healthz`). The script records the unit as `tools.reqcoon.serviceOwner` in `~/.config/cmoniq/cmoniq-tools.json`; `--remove` stops and deletes the unit and gives the service back to reqcoon. Supports `#project=<id>&node=<VIS|PRQ|EPI|UC|SRQ|WF>` / `#node=<id>` / `#map` deep-linking and falls back to `~/.config/cmoniq/cmoniq-tools.json` `uiUrl` entries for sibling `rattorney` and `rizzstructions` links.

<!-- generated: public-kit.docs-footer -->
---

<p align="center">
  <a href="quickstart.md">&larr; Back to Quickstart</a> &nbsp;&middot;&nbsp; <a href="../README.md">README</a>
  <br /><br />
  <img src="../assets/cmoniq-wordmark.svg" alt="Cmoniq" height="20" />
</p>
<!-- /generated -->
