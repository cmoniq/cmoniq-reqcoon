---
name: "install-reqcoon"
description: "Install, initialize, verify, update, or uninstall @cmoniq/cmoniq-reqcoon on a developer machine using non-interactive CLI commands with --json output."
license: "Apache-2.0"
---

# Install reqcoon

## Bootstrap

Use this skill when installing, initializing, diagnosing, updating, or removing `@cmoniq/cmoniq-reqcoon`.

## Safety Invariants

- Always pass `--json` to lifecycle commands so machine-readable results stay on `stdout` and diagnostics stay on `stderr`.
- Preview `reqcoon init --json` before applying changes; without `--yes`, `init` previews planned changes without modifying files.
- `reqcoon uninstall` never touches repository specifications (`.specify/`), workspace manifests (`.reqcoon/`), or SQLite review records; never pass `--purge` unless the user explicitly asks to remove `~/.config/reqcoon/config.json`.

## 1. Install

Requires **Node.js >= 22**.

```bash
node --version
npm install -g @cmoniq/cmoniq-reqcoon
reqcoon version
```

## 2. Preview and Initialize

```bash
# Preview without modifying files
reqcoon init --json

# Register reqcoon in ~/.config/cmoniq/cmoniq-tools.json and install bundled skills
reqcoon init --yes --json

# Optional: restrict skill installation to one IDE
reqcoon init --yes --ide opencode --json
```

## 3. Verify with Doctor

```bash
reqcoon doctor --json
```

Inspect every entry in `checks[]`. If any check reports `ok: false`, run its reported `remediation` command and re-run `reqcoon doctor --json`.

## 4. Update

```bash
npm update -g @cmoniq/cmoniq-reqcoon
reqcoon update --json
reqcoon doctor --json
```

`update` refreshes `tools.reqcoon` registry metadata and bundled skills idempotently without modifying project specs or manifests.

## 5. Uninstall

```bash
# Preview removal without modifying files
reqcoon uninstall --dry-run --json

# Remove installed skills and unregister reqcoon (keeps ~/.config/reqcoon/config.json, .specify/, and .reqcoon/)
reqcoon uninstall --json

# Remove installed skills, unregister reqcoon, and delete ~/.config/reqcoon/config.json
reqcoon uninstall --purge --json
```
