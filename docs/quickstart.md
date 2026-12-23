<!-- generated: public-kit.docs-breadcrumb -->
<p align="left">
  <img src="../assets/icon.svg" alt="reqcoon" width="28" height="28" align="absmiddle" />
  &nbsp;&nbsp;
  <a href="../README.md">README</a> &nbsp;/&nbsp; <strong>Quickstart</strong> &nbsp;/&nbsp; <a href="reference.md">Technical Reference</a> &nbsp;/&nbsp; <a href="../llms.txt"><code>llms.txt</code></a>
</p>
<!-- /generated -->

# reqcoon Quickstart

Track requirements from vision (`VIS`) and product requirements (`PRQ`) down to use cases (`UC`), system requirements (`SRQ`), code, tests, and docs in under five minutes.

---

## Why reqcoon

Requirements drift silently when specification tables, code files, tests, and human sign-offs live in disconnected documents. **reqcoon** computes a deterministic alignment graph on every run:

- **Strictly report-only** — never blocks commits or installs intrusive git hooks; reports truthful live states (`aligned`, `stale`, `drifted`, `unimplemented`, `orphan`).
- **Human reviews stay sacred** — automated checks and audits never overwrite human decisions (`fulfilled`, `violated`, `unreviewed`); when requirement text changes or an audit finds an affecting change, reviews are flagged outdated instead of silently altered.
- **Agent-first `--json` CLI and read-only MCP** — every query command separates structured JSON on `stdout` from diagnostics on `stderr`, and `reqcoon mcp --readonly` exposes five read-only tools.

---

## 5-Minute Install

Requires **Node.js >= 22**.

```bash
# 1. Install globally and initialize skills + Cmoniq tool registry entry
npm install -g @cmoniq/cmoniq-reqcoon
reqcoon init --yes

# 2. Verify installation
reqcoon doctor --json
reqcoon version

# 3. Inspect a workspace with .reqcoon/workspace.json or a standalone alignment.json
reqcoon report --json
reqcoon search --project my-app auth --json
reqcoon show SRQ-APP-001 --chain --tests

# 4. Launch the interactive Topology Cockpit
reqcoon ui --port 4173
```

---

## Copy-Paste Agent Prompt

Paste this prompt into your coding agent so it installs `reqcoon` and uses requirement-first lookup before editing code:

```text
Install @cmoniq/cmoniq-reqcoon globally (`npm install -g @cmoniq/cmoniq-reqcoon`).
Verify it with `reqcoon version` and `reqcoon report --json` in this repository.
Before editing code, look up governing requirements using short keywords (`reqcoon search --project <id> <keyword>`) or reverse file lookup (`reqcoon search --path <file>`), then inspect full obligations and tests with `reqcoon show <ID> --chain --tests`.
Do not claim a requirement is fulfilled without running its linked tests.
```

---

## Core Recipes

### Search by keyword, file path, or tier

```bash
# Few short keywords match faster than long phrases (all terms must appear in one row)
reqcoon search --project my-app store --json

# Reverse-lookup requirements linked to a specific implementation file
reqcoon search --project my-app --path src/store/sqlite.ts --json

# List only Vision statements or Product Requirements
reqcoon search --kind VIS --json
reqcoon show PRQ-APP-001 --chain
```

### Resolve shared terms via ontology

```bash
# Resolve a shared concept, alias, or cross-project dependency in .reqcoon/ontology.json
reqcoon ontology "branch landing" --json
reqcoon ontology --check
```

### Run declared tests and generate a static Cockpit HTML

```bash
# Run functional tests declared in project manifests and record results
reqcoon test --project my-app

# Build a self-contained static HTML Topology Cockpit snapshot
reqcoon cockpit --out ./cockpit.html
```

### Run the strictly read-only MCP bridge

```bash
reqcoon mcp --readonly --root /path/to/workspace --allow my-app,shared-lib
```

### Migrate legacy TOML manifests to pure JSON

```bash
reqcoon config migrate            # Preview plan without writing files
reqcoon config migrate --apply    # Write .reqcoon/*.json and alignment.json
```

### Clean Uninstall

```bash
# 1. Remove installed IDE skills and unregister reqcoon from cmoniq-tools.json
reqcoon uninstall
# Pass --purge to also remove ~/.config/reqcoon/config.json (keeps .specify/ and .reqcoon/)
reqcoon uninstall --purge --json

# 2. Uninstall the global CLI package
npm uninstall -g @cmoniq/cmoniq-reqcoon
```

Your repository specifications (`.specify/`), JSON manifests (`.reqcoon/`), and local SQLite records remain untouched on disk. Pass `reqcoon uninstall --dry-run` to preview what would be removed without changing any files.

<!-- generated: public-kit.docs-footer -->
---

<p align="center">
  <a href="reference.md"><strong>Next: Technical Reference &rarr;</strong></a>
  <br /><br />
  <img src="../assets/cmoniq-wordmark.svg" alt="Cmoniq" height="20" />
</p>
<!-- /generated -->
