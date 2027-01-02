/**
 * The help of the command line of Reqcoon.
 *
 * The help lives in its own module, because the command line grew past the budget of
 * lines of its file: the text of the help is not the logic of the command line.
 */
import { printResult } from "./logging/output.js"
import { readPackageVersion } from "./read-package-version.js"

/** The version of the tool, read from package.json. */
export const VERSION = readPackageVersion()

/** The usage of the tool — the text that the help prints and that the root level shows. */
export const HELP_TEXT = `reqcoon ${VERSION} — visual requirement-to-code topology & alignment tracker

Usage:
  reqcoon version
  reqcoon report  [--root <dir>] [--project <id>] [--system-version <id|name>] [--json]
  reqcoon ontology [<term or SRQ> | --check] [--root <dir>] [--json]
  reqcoon workflows [--root <dir>] [--project <id>] [--kind <ui|agent|dev|ops|cli|...>] [--check] [--map-layer] [--json]
  reqcoon workflows nudge dismiss (--project <id> | --workflow <WF-ID>) (--for <duration> | --until <iso> | --silence | --clear) [--root <dir>] [--json]
  reqcoon search  [--root <dir>] [--project <id>] [--path <file>] [--kind <VIS|PRQ|UC|SRQ>] [--limit <n>] [--json] [<query...>]
  reqcoon impact  [--root <dir>] [--project <id>] [--path <file> ...] [--base <ref>] [--id <ID> ...] [--query <text>] [--no-git] [--json]
  reqcoon show    <ID...> [--root <dir>] [--project <id>] [--chain | --tree] [--tests] [--hashes-only] [--json]
  reqcoon test    [--root <dir>] [--project <id>]
  reqcoon ui      [--root <dir>] [--manifest <path>] [--host <h>] [--port <p>] [--no-open]
                 [--report-file <path>] [--report-interval <s>]
  reqcoon cockpit [--root <dir>] --out <file.html>
  reqcoon bridge  <summary|gaps|drift> [--root <dir>] [--project <id>] [--filter <f>] [--limit <n>] [--allow <csv>]
  reqcoon mcp     --readonly [--client <id>] [--root <dir>] [--allow <csv>]
  reqcoon propose --target <ID> (--text <text> | --text-file <path>) --reason <text>
                 [--root <dir>] [--system <id>] [--proposer <name>]
  reqcoon session-audit --node <ID|path> --result <aligned|drifted> --confidence <0-100> --evidence <text>
                 [--project <id>] [--difference <text>] [--auditor <name>] [--model <id>]
                 [--session <id>] [--request <id>] [--input <file.json|->] [--dry-run] [--json]
  reqcoon import-reviews --from <dir> [--from <dir> ...] [--apply]
  reqcoon config migrate [--dir <path>] [--apply] [--json]
  reqcoon init    [--yes] [--ide <ide>] [--dry-run] [--json]
  reqcoon update  [--ide <ide>] [--dry-run] [--json]
  reqcoon doctor  [--ide <ide>] [--json]
  reqcoon uninstall [--purge] [--dry-run] [--json]
  reqcoon telemetry [status|preview|enable|mute|disable|reset-id] [--json]
  reqcoon feedback [--rating 1-5] [--category <cat>] [--summary <text>] [--origin human|agent_assisted] [--dry-run|--send] [--json]
  reqcoon ide     <mcp|tools|settings> <command> [options]
  reqcoon reqflect <command> [options]
  reqcoon help

"reqcoon search" finds the requirements the way a reader would: the terms are split on
spaces and compared without regard to case, and EVERY term must occur in the SAME
requirement - in its id, its area, its text, its verification or the files it links. Fewer,
shorter terms find more: "store" finds every requirement that speaks of a store, while a
long phrase asks for one requirement that holds every word of it. "--path" looks the other
way round and finds the requirement by the file that realises it. A full concept name,
id or alias also finds its linked SRQs, marked "concept" and ranked first.

Every hit of "reqcoon search" and every item of "reqcoon show" carries a text hash
("text=" in the text, "textHash" in --json): the hash of the id and the wording alone. A
new verification, state or status line leaves it as it is; a new wording changes it.
"reqcoon show <ID...> --json" answers the text hash of each id and names the ids it does
not hold in "notFound".

"reqcoon test" runs the functional test command of every project that declares one and
records the result. It is report-only: reqcoon installs no git hook and blocks no commit.

"reqcoon search --kind VIS" finds the vision statements of the projects — the tier above
the product requirements, which say what the project is for. "reqcoon show VIS-<PREFIX>-NNN"
shows one of them with the product requirements that name it, and "--chain" shows the whole
way down: VIS, then the product requirements, then the use cases, then the requirements. A
product requirement that names no vision statement is a valid product requirement: its chain
simply starts at the product requirement.

The reviews of the humans live in the service of the records, not in a file: "reqcoon
report" reads them from there and shows them as unavailable when the service cannot be
reached. The Cockpit writes a review, after the login of the developer.

"reqcoon import-reviews" brings the old human reviews into the service: it compares them
with the records first and writes nothing, until "--apply" is given. A conflict — two
different reviews of the same requirement — stops the import, and the developer decides.

"reqcoon config migrate" migrates the configs of a workspace that still carries the TOML
files of the past: it reads them once, writes the JSON that replaces them, and writes
nothing, until "--apply" is given. A workspace that still carries a TOML config is refused
by every other command of the tool — the file that is there is not the config the tool
reads.

"reqcoon propose" writes a proposal of a change of a requirement: it names the target,
the exact new text, the reason of the change and the facts it was made on — the hash of
the text of today. The developer decides in the Cockpit; the proposal never changes.

"reqcoon session-audit" records an interactive post-implementation audit as a parallel
session-audit record in the records service or local workspace store. Connected requirement
and file hashes are computed deterministically from disk, and reqcoon displays the newest
session-audit as a Layer 2 stand-in reusing reqoncile's concepts with explicit provenance.

"reqcoon reqflect" is the pilot of reqflect: the command runs as it does without reqflect
and names the requirements that govern it on the error output. "reqcoon reqflect feedback"
hands the review or the proposal over to reqflect, which writes it into the service of
Reqcoon. A Reqcoon without reqflect works as before — the feedback is the only part it
cannot do.

"reqcoon mcp" is the strictly read-only bridge, and it reads the records as the client
that is named: "--client reader" gives it read-only access scoped to its own projects.
The access of that client comes from the file that REQCOON_RECORDS_ACCESS_FILE names, or
from the directory of the accesses when no file is named.
`

/** Print the usage of the tool. */
export function printHelp(): void {
  printResult(HELP_TEXT)
}
