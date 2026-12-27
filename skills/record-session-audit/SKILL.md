---
name: "record-session-audit"
description: "Record an interactive post-implementation audit as a parallel session-audit stand-in via reqcoon session-audit with deterministic disk hashing, optional structured sub-reviews, and citation verification."
license: "Apache-2.0"
---

# Record Interactive Post-Implementation Audit

## Record a session-audit stand-in

Use `reqcoon session-audit` to record an interactive post-implementation audit as a parallel `session-audit` stand-in record in `reqcoon` without writing `audit-report` (which stays exclusive to `reqoncile`).

## When to record a `session-audit`

Record a `session-audit` only after directly inspecting the connected requirement chain (the `SRQ` row, ancestor `UC`/`PRQ`/`VIS`, and every linked `IMPL`, `TEST`, `DOC`, and `REF` file) and verifying the claims against disk. Never record `aligned` without reading the linked artefacts.

## Quick command (flags)

Preview first with `--dry-run --json`, then persist:

```bash
reqcoon session-audit \
  --project <project-id> \
  --node <SRQ-ID|path> \
  --result <aligned|drifted> \
  --confidence <0-100> \
  --evidence "<concise observed evidence>" \
  [--difference "<evidence of drift>"] \
  --auditor "<agent-or-reviewer>" \
  [--model "<model-id>"] \
  [--session "<session-id>"] \
  [--request "<request-id>"] \
  [--dry-run] \
  --json
```

## Full structured payload (`--input <file.json|->`)

For `drifted` verdicts with multi-node `differences`, `requirementReview` (`sound` / `flawed`), `codeQuality` reviews, or declarative `auditPhases`, pass a JSON object via `--input <file.json>` (or `--input -` on stdin). Do **not** include `nodes`, `id`, `kind`, or `schemaVersion` in `--input` — `reqcoon` computes all requirement and file hashes deterministically from disk, auto-binds `systemVersionId` when a clean post-land snapshot matches, omits `systemVersionId` cleanly pre-land, and verifies every line citation in `codeQuality` and `auditPhases` against the files on disk before storing.

> [!IMPORTANT]
>
> **Verify chain on disk and dry-run before storing a session-audit**: Before reqcoon session-audit: preview with --dry-run --json first, inspect the full connected chain on disk before recording aligned, and let reqcoon compute hashes and verify line citations.
