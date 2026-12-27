`reqcoon session-audit` stores an immutable `session-audit` stand-in record in `reqcoon`'s records store (`.reqcoon/records.db`, remote service, or offline outbox):

- Preview first with `--dry-run --json` to confirm the resolved start node, computed disk hashes, and optional `systemVersionId`.
- Record `aligned` only after directly reading the connected requirement chain (`SRQ`, ancestor `UC`/`PRQ`/`VIS`) and every linked implementation, test, doc, and reference file on disk.
- Do not pass `nodes`, `id`, `kind`, or `schemaVersion` in `--input` — `reqcoon` hashes the connected chain deterministically from disk and refuses fabricated line citations in `codeQuality` or `auditPhases`.
