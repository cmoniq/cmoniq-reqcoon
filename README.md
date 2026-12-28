<!-- generated: public-kit.readme-header -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/lockup-light.svg" />
    <img src="./assets/lockup-light.svg" alt="reqcoon by Cmoniq — Local-first requirement traceability and drift detection" width="640" height="110" />
  </picture>
</p>

<p align="center"><strong>Track every requirement from product intent to code, tests, and docs in a zero-config local graph — catching drift, gaps, and stale human reviews automatically.</strong></p>

<p align="center">
  <img src="./assets/badges.svg" alt="Apache-2.0 · Node.js >= 22 · Report-Only · Read-Only MCP" width="586" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@cmoniq/cmoniq-reqcoon"><img src="https://img.shields.io/npm/v/%40cmoniq%2Fcmoniq-reqcoon?style=flat-square&amp;color=0EB39C&amp;label=npm" alt="npm version" /></a>
  &nbsp;
  <a href="https://github.com/cmoniq/cmoniq-reqcoon/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/cmoniq/cmoniq-reqcoon/ci.yml?branch=main&amp;style=flat-square&amp;label=CI" alt="CI status" /></a>
</p>

<p align="center">
  <a href="docs/quickstart.md"><strong>Quickstart</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="docs/reference.md"><strong>Technical Reference</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="llms.txt"><strong><code>llms.txt</code> (For Agents)</strong></a>
</p>
<!-- /generated -->

---

**reqcoon** (`@cmoniq/cmoniq-reqcoon`) is a local-first, strictly report-only requirement traceability engine, content-hash drift detector, read-only MCP bridge, and interactive **Topology Cockpit** UI. It links `VIS → PRQ → EPI → UC → SRQ` specifications to implementation files, tests, normative references, and docs in a zero-config local graph — surfacing drift, gaps, and stale human reviews without ever blocking a commit.

<!-- generated: public-kit.readme-glance -->
- **Why** — Two orthogonal status sets · Zero-config local SQLite & JSON manifests · Concept-aware search & text hashes · Strictly read-only MCP bridge → [more](#why-reqcoon)
- **Better with** — <img src="./assets/companions/rattorney.svg" alt="" width="20" height="20" align="absmiddle" /> rattorney · <img src="./assets/companions/reqflect.svg" alt="" width="20" height="20" align="absmiddle" /> reqflect · <img src="./assets/companions/tracehound.svg" alt="" width="20" height="20" align="absmiddle" /> tracehound → [gains](#better-with-cmoniq)
- **Start** — `npm install -g @cmoniq/cmoniq-reqcoon` then `reqcoon report --json` → [Get Started](#get-started)
- **Surface** — `reqcoon report` · `reqcoon search` · `reqcoon impact` · `reqcoon show <ID...>` · `reqcoon ontology` · `reqcoon test` · `reqcoon ui` / `cockpit` · `reqcoon mcp --readonly` / `bridge` · `reqcoon propose` · `reqcoon session-audit` · `reqcoon config migrate` · `reqcoon init` / `uninstall` · `reqcoon-records` / `reqcoon-records-access` → [Interface Surface](#interface-surface)
<!-- /generated -->

<!-- diagram-spec: ./assets/architecture.json -->
<p align="center">
  <img src="./assets/architecture.svg" alt="reqcoon ecosystem: Markdown Specs govern Code Tests and Docs, feeding Topology Cockpit and Read-Only MCP over a shared SQLite graph" width="840" />
</p>

```text
WITHOUT reqcoon — scattered spec docs and stale checklists:
  specs drift from code -> tests fail or move -> nobody knows which human review still holds

WITH reqcoon — one deterministic local graph from intent to proof:
  1. search / show / ontology   find governing VIS/PRQ/UC/SRQ rows by keyword, file path, or concept alias
  2. report / test              verify file hashes, reference files, and declared test suites (report-only)
  3. ui / cockpit               inspect the interactive Topology Cockpit and record signed human reviews
  4. mcp --readonly             expose 5 strictly read-only lookup tools to coding agents
```

<p align="center"><sub><em>Strictly report-only requirement alignment, content-hash drift tracking, and Topology Cockpit UI.</em></sub></p>

## Why reqcoon

- **Two orthogonal status sets** — separates Automated Alignment Status (`aligned`, `stale`, `drifted`, `unimplemented`, `orphan`) from Human Review Status (`unreviewed`, `fulfilled`, `violated`, `unavailable`) so agents and audits never overwrite human sign-off.
- **Zero-config local SQLite & JSON manifests** — stores records locally in embedded SQLite by default with pure-JSON workspace and project configs (`.reqcoon/workspace.json`, `.reqcoon/projects/<id>.json`, `alignment.json`), plus an optional remote records service with durable offline outbox replay.
- **Concept-aware search & text hashes** — queries requirements by keyword, linked file (`--path`), tier (`--kind VIS|PRQ|UC|SRQ`), or shared `.reqcoon/ontology.json` concept aliases, returning stable `textHash` digests for downstream staleness checks.
- **Strictly read-only MCP bridge** — `reqcoon mcp --readonly` exposes exactly five read-only lookup tools (`reqcoon_project_summary`, `reqcoon_list_gaps`, `reqcoon_check_drift`, `reqcoon_search`, `reqcoon_show`) scoped to an explicit project allowlist and hard-refuses mutating calls.

<!-- generated: public-kit.readme-companions -->
## Better with Cmoniq

reqcoon runs on its own. Each tool below adds a gain when it runs next to it.

<details>
<summary><img src="./assets/companions/rattorney.svg" alt="" width="20" height="20" align="absmiddle" />&nbsp; <strong>+ rattorney</strong> — Bind agent request readings and tasks to reqcoon requirement IDs and live text hashes, and view ongoing work directly in the Cockpit.</summary>

rattorney queries reqcoon search and reqcoon show to anchor every request reading to governing requirements, while reqcoon optionally reads rattorney's read-only ongoing-work endpoint to show active request badges on requirements.

```bash
npm install -g @cmoniq/cmoniq-rattorney
rattorney init --yes
```

→ [github.com/cmoniq/cmoniq-rattorney](https://github.com/cmoniq/cmoniq-rattorney)

</details>

<details>
<summary><img src="./assets/companions/reqflect.svg" alt="" width="20" height="20" align="absmiddle" />&nbsp; <strong>+ reqflect</strong> — Surface governing requirements inline inside CLIs, HTTP routes, and web UIs — and route human reviews and wording proposals back to reqcoon.</summary>

reqflect fetches requirement chains from reqcoon and hands human requirement reviews, alignment reviews, and change proposals back to reqcoon's records service or durable local outbox.

```bash
npm install -g @cmoniq/cmoniq-reqflect
```

→ [github.com/cmoniq/cmoniq-reqflect](https://github.com/cmoniq/cmoniq-reqflect)

</details>

<details>
<summary><img src="./assets/companions/tracehound.svg" alt="" width="20" height="20" align="absmiddle" />&nbsp; <strong>+ tracehound</strong> — Inspect reqcoon and reqcoon-records run archives read-only alongside sibling tools in one timeline.</summary>

reqcoon logs every command, Cockpit request, bridge call, and records boundary through cmon-logging so tracehound can inspect warnings, refusals, and session timelines without touching reqcoon's SQLite store.

```bash
npm install -g @cmoniq/cmoniq-tracehound
tracehound summary --program reqcoon --json
```

→ [github.com/cmoniq/cmoniq-tracehound](https://github.com/cmoniq/cmoniq-tracehound)

</details>

<sub>All Cmoniq tools: <a href="https://cmoniq.eu">cmoniq.eu</a></sub>
<!-- /generated -->

## Get Started

Requires **Node.js >= 22**. Runs 100% locally against your repository's Markdown requirements and JSON alignment manifests.

```bash
npm install -g @cmoniq/cmoniq-reqcoon              # 1. Install reqcoon globally
reqcoon report --json                              # 2. Generate a live alignment report
reqcoon search --project my-app store --json       # 3. Look up governing requirements
reqcoon show SRQ-APP-001 --chain --tests           # 4. Inspect full VIS -> PRQ -> UC -> SRQ chain
reqcoon ui                                         # 5. Open the interactive Topology Cockpit
```

### MCP Client Config

Add `reqcoon mcp --readonly` (`io.github.cmoniq/reqcoon`) to your MCP client configuration for strictly read-only requirement lookups:

```json
{
  "mcpServers": {
    "reqcoon": {
      "command": "reqcoon",
      "args": ["mcp", "--readonly"]
    }
  }
}
```

[![reqcoon MCP server on Glama](https://glama.ai/mcp/servers/cmoniq/cmoniq-reqcoon/badges/score.svg)](https://glama.ai/mcp/servers/cmoniq/cmoniq-reqcoon)

Browse the `reqcoon` listing on [Glama](https://glama.ai/mcp/servers/cmoniq/cmoniq-reqcoon) to inspect its quality score and metadata, or test MCP servers with the [Glama MCP Inspector](https://glama.ai/mcp/inspector).

> [!TIP]
> Ready to wire a project manifest, configure `.reqcoon/ontology.json`, or connect the read-only MCP bridge? See the **[5-Minute Quickstart](docs/quickstart.md)** for a copy-paste agent prompt and core recipes.

## Interface Surface

| Command | Purpose |
| :--- | :--- |
| `reqcoon report` | Compute live alignment states, version configuration name, unit/deployment test results, documented-state summaries, and findings (`--project`, `--system-version`, `--json`) |
| `reqcoon search` | Search requirements by keywords, `--path` (code/tests/docs/references), `--kind <VIS\|PRQ\|UC\|SRQ>`, or ontology concept |
| `reqcoon impact` | Automatically resolve affected requirements, full `VIS → PRQ → EPI → UC → SRQ` chains, and all linked artefacts from Git changes, active `rattorney` work, or `--path`/`--id`/`--query` |
| `reqcoon show <ID...>` | Display `VIS`/`PRQ`/`EPI`/`UC`/`SRQ` details, active version, `textHash`, agentic audit state, direct dependencies, `--chain` / `--tree`, and `--tests` |
| `reqcoon ontology` | Look up shared ontology concepts/aliases or validate `.reqcoon/ontology.json` (`--check`) |
| `reqcoon test` | Run declared functional test commands and record pass/fail verdicts per project or requirement |
| `reqcoon ui` / `cockpit` | Serve the interactive Topology Cockpit UI or export a standalone static HTML cockpit |
| `reqcoon mcp --readonly` / `bridge` | Run the strictly read-only JSON-RPC MCP server or CLI bridge for coding agents |
| `reqcoon propose` | Submit a wording-change proposal (`--target`, `--text`, `--reason`) for human decision |
| `reqcoon session-audit` | Record an interactive post-implementation `session-audit` stand-in (`--node`, `--result`, `--confidence`, `--evidence`, `--input`, `--dry-run`, `--json`) |
| `reqcoon config migrate` | Plan or apply migration from legacy TOML manifests to pure JSON (`--apply`) |
| `reqcoon init` / `uninstall` | Register `reqcoon` and its MCP agent permissions in `cmoniq-tools.json`, install or remove its compiled IDE skills |
| `reqcoon-records` / `reqcoon-records-access` | Snapshot system versions, manage access credentials, and serve or sync the records store |

<!-- generated: public-kit.readme-footer -->
## Documentation

| Document | What's Inside |
| :--- | :--- |
| **[Quickstart Guide](docs/quickstart.md)** | 5-minute install, copy-paste agent prompt, workspace setup, search/show/report commands, and launching the Topology Cockpit |
| **[Technical Reference](docs/reference.md)** | Complete CLI commands and flags, two-status alignment model, JSON workspace and project manifests, ontology graph, read-only MCP bridge, and records service |
| **[`llms.txt`](llms.txt)** | Compact machine-friendly entry point for coding agents |

## License

> [!NOTE]
> Licensed under **Apache License 2.0 (`Apache-2.0`)** — free, local, open source software running on your machine.

---

<p align="center">
  <img src="./assets/cmoniq-wordmark.svg" alt="Cmoniq" height="24" />
  <br />
  <sub>Part of the <strong>Cmoniq</strong> modular AI-engineering toolset &middot; <code>@cmoniq/cmoniq-reqcoon</code></sub>
</p>
<!-- /generated -->
