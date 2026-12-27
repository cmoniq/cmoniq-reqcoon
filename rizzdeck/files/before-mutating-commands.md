`reqcoon propose`, `reqcoon config migrate --apply`, and `reqcoon-records snapshot` / `version set` mutate requirement proposals, registry configs, or versioned CouchDB/SQLite records:

- Run `reqcoon config migrate` without `--apply` first to inspect the exact diff.
- For requirement edits under `.specify/`, show the full draft and obtain explicit approval before applying changes.
- Verify the target project, branch, and version string before recording a `reqcoon-records` snapshot or version change.
