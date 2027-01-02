import { HELP_TEXT } from "./cli-help.js"
import type { LevelNode } from "./cli-levels.js"
import { WORKFLOWS_NUDGE_LEVEL } from "./cli-workflows-nudge.js"

/**
 * The levels of the command line of Reqcoon.
 *
 * The tree names every command of the tool and the flags it takes, so that the usage of
 * a level can be printed and a word the level does not know can be refused with the
 * words of that level.
 */

/** The flags that take a value in the command line of Reqcoon. */
export const REQCOON_VALUE_FLAGS: readonly string[] = [
  "--root",
  "--dir",
  "--project",
  "--path",
  "--id",
  "--query",
  "--kind",
  "--limit",
  "--manifest",
  "--host",
  "--port",
  "--report-file",
  "--report-interval",
  "--out",
  "--filter",
  "--allow",
  "--client",
  "--target",
  "--text",
  "--text-file",
  "--reason",
  "--system",
  "--system-version",
  "--proposer",
  "--from",
  "--audits-file",
  "--records-file",
  "--tasks-file",
  "--status",
  "--srq",
  "--note",
  "--base",
  "--commit",
  "--url",
  "--ide",
  "--rating",
  "--category",
  "--summary",
  "--origin",
  "--event-code",
  "--node",
  "--result",
  "--confidence",
  "--evidence",
  "--difference",
  "--auditor",
  "--model",
  "--session",
  "--request",
  "--input",
  "--workflow",
  "--for",
  "--until",
]

/** The read-only bridge of the records — the commands below `bridge`. */
const BRIDGE_COMMANDS: readonly LevelNode[] = [
  {
    name: "summary",
    summary: "the summary of one project",
    usage: "[--root <dir>] [--project <id>]",
    flags: ["--root", "--project", "--allow"],
    children: [],
  },
  {
    name: "gaps",
    summary: "the gaps of one project",
    usage: "--project <id> [--filter <all|drifted|not-audited|outdated|review-outdated>] [--limit <n>]",
    flags: ["--root", "--project", "--filter", "--limit", "--allow"],
    children: [],
  },
  {
    name: "drift",
    summary: "the drift of the projects",
    usage: "[--project <id>]",
    flags: ["--root", "--project", "--allow"],
    children: [],
  },
]

/** The commands of Reqcoon — the words the tool answers to. */
const REQCOON_COMMANDS: readonly LevelNode[] = [
  {
    name: "version",
    summary: "print the version",
    usage: "",
    flags: [],
    children: [],
  },
  {
    name: "report",
    summary: "the alignment of the workspace",
    usage: "[--root <dir>] [--project <id>] [--system-version <id|name>] [--json]",
    flags: ["--root", "--project", "--system-version", "--json"],
    children: [],
  },
  {
    name: "ontology",
    summary: "resolve shared terms and direct SRQ dependencies or validate the workspace ontology",
    usage: "[<term or SRQ> | --check] [--root <dir>] [--json]",
    flags: ["--root", "--check", "--json"],
    children: [],
  },
  {
    name: "workflows",
    summary: "list, validate (--check), manage rizzdeck nudges (nudge dismiss), or export a cmoniq-map layer (--map-layer)",
    usage: "[--root <dir>] [--project <id>] [--kind <ui|agent|dev|ops|cli|...>] [--check] [--map-layer] [--json] | nudge dismiss (--project <id> | --workflow <WF-ID>) (--for <duration> | --until <iso> | --silence | --clear) [--root <dir>] [--json]",
    flags: ["--root", "--project", "--kind", "--check", "--map-layer", "--json"],
    children: [WORKFLOWS_NUDGE_LEVEL],
  },
  {
    name: "search",
    summary: "the requirements that speak of the terms",
    usage: "[--root <dir>] [--project <id>] [--path <file>] [--kind <VIS|PRQ|UC|SRQ>] [--limit <n>] [--json] [<query...>]",
    flags: ["--root", "--project", "--path", "--kind", "--limit", "--json"],
    children: [],
  },
  {
    name: "impact",
    summary: "resolve every affected requirement, full chain, and linked artefacts for a change",
    usage: "[--root <dir>] [--project <id>] [--path <file> ...] [--base <ref>] [--id <ID> ...] [--query <text>] [--no-git] [--json]",
    flags: ["--root", "--project", "--path", "--base", "--id", "--query", "--no-git", "--json"],
    children: [],
  },
  {
    name: "show",
    summary: "the requirements of the given ids",
    usage: "<ID...> [--root <dir>] [--project <id>] [--chain | --tree] [--tests] [--hashes-only] [--json]",
    flags: ["--root", "--project", "--chain", "--tree", "--tests", "--hashes-only", "--json"],
    children: [],
  },
  {
    name: "test",
    summary: "run the test command of every project and record the outcome",
    usage: "[--root <dir>] [--project <id>]",
    flags: ["--root", "--project"],
    children: [],
  },
  {
    name: "ui",
    summary: "the live Topology Cockpit",
    usage: "[--root <dir>] [--manifest <path>] [--host <h>] [--port <p>] [--no-open] [--report-file <path>] [--report-interval <s>]",
    flags: [
      "--root",
      "--manifest",
      "--host",
      "--port",
      "--no-open",
      "--report-file",
      "--report-interval",
    ],
    children: [],
  },
  {
    name: "cockpit",
    summary: "the static Topology Cockpit as a file",
    usage: "[--root <dir>] --out <file.html>",
    flags: ["--root", "--out"],
    children: [],
  },
  {
    name: "bridge",
    summary: "the read-only bridge of the records",
    usage: "<summary|gaps|drift> [--root <dir>] [--project <id>] [--filter <f>] [--limit <n>] [--allow <csv>]",
    flags: ["--root", "--project", "--filter", "--limit", "--allow"],
    children: BRIDGE_COMMANDS,
  },
  {
    name: "mcp",
    summary: "the strictly read-only bridge of the records",
    usage: "--readonly [--client <id>] [--root <dir>] [--allow <csv>]",
    flags: ["--root", "--readonly", "--client", "--allow"],
    children: [],
  },
  {
    name: "ide",
    summary: "manage IDE MCP wiring, permissions, and Cmoniq registry toggles",
    usage: "<mcp|tools|settings> <command> [options]",
    flags: [],
    children: [],
  },
  {
    name: "propose",
    summary: "propose a change of a requirement",
    usage: "--target <ID> (--text <text> | --text-file <path>) --reason <text> [--root <dir>] [--system <id>] [--proposer <name>]",
    flags: ["--root", "--target", "--text", "--text-file", "--reason", "--system", "--proposer"],
    children: [],
  },
  {
    name: "session-audit",
    summary: "record an interactive post-implementation session audit stand-in",
    usage: "--node <ID|path> --result <aligned|drifted> --confidence <0-100> --evidence <text> [--project <id>] [--system <id>] [--difference <text>] [--auditor <name>] [--model <id>] [--session <id>] [--request <id>] [--system-version <id>] [--client <agents|cli|developer>] [--input <file.json|->] [--dry-run] [--json] [--root <dir>]",
    flags: [
      "--root",
      "--project",
      "--system",
      "--node",
      "--result",
      "--confidence",
      "--evidence",
      "--difference",
      "--auditor",
      "--model",
      "--session",
      "--request",
      "--system-version",
      "--client",
      "--input",
      "--dry-run",
      "--json",
    ],
    children: [],
  },
  {
    name: "import-reviews",
    summary: "bring the old human reviews into the service",
    usage: "--from <dir> [--from <dir> ...] [--apply]",
    flags: ["--root", "--from", "--apply"],
    children: [],
  },
  {
    name: "config",
    summary: "the configs of the workspace",
    usage: "<migrate> [--dir <path>] [--apply] [--json]",
    flags: ["--root", "--dir", "--apply", "--json"],
    children: [
      {
        name: "migrate",
        summary: "migrate the configs of the past to JSON",
        usage: "[--dir <path>] [--apply] [--json]",
        flags: ["--root", "--dir", "--apply", "--json"],
        children: [],
      },
    ],
  },
  {
    name: "help",
    summary: "print the usage of the tool",
    usage: "",
    flags: [],
    children: [],
  },
  {
    name: "attest",
    summary: "gone — the reviews live in the service of the records",
    usage: "",
    flags: ["--root", "--system", "--status", "--srq", "--kind", "--note", "--reason", "--text"],
    children: [],
  },
  {
    name: "review",
    summary: "gone — the reviews live in the service of the records",
    usage: "",
    flags: ["--root", "--system", "--status", "--srq", "--kind", "--note", "--reason", "--text"],
    children: [],
  },
  {
    name: "record-audit",
    summary: "put the audits of the records into the offline cache",
    usage: "[--root <dir>] --system <id> [--audits-file <path>] [--tasks-file <path>] [--records-file <path>] [--json]",
    flags: [
      "--root",
      "--system",
      "--audits-file",
      "--tasks-file",
      "--records-file",
      "--json",
    ],
    children: [],
  },
  {
    name: "landing-records",
    summary: "the records of a landing: the snapshot of the landed commit and the audits of the changed nodes",
    usage: "[--root <dir>] --base <sha> --commit <sha> [--url <url>] [--snapshots-only] [--json]",
    flags: ["--root", "--base", "--commit", "--url", "--snapshots-only", "--json"],
    children: [],
  },
  {
    name: "cache-status",
    summary: "the state of the offline cache",
    usage: "[--root <dir>] [--json]",
    flags: ["--root", "--json"],
    children: [],
  },
  {
    name: "sync",
    summary: "synchronise the offline cache with the service",
    usage: "[--root <dir>] [--dry-run] [--json]",
    flags: ["--root", "--dry-run", "--json"],
    children: [],
  },
  {
    name: "init",
    summary: "register reqcoon in the Cmoniq tools registry and install its IDE skills",
    usage: "[--yes] [--ide <ide>] [--dry-run] [--json]",
    flags: ["--yes", "--ide", "--dry-run", "--json"],
    children: [],
  },
  {
    name: "update",
    summary: "refresh reqcoon registry metadata and compiled IDE skills",
    usage: "[--ide <ide>] [--dry-run] [--json]",
    flags: ["--ide", "--dry-run", "--json"],
    children: [],
  },
  {
    name: "doctor",
    summary: "verify reqcoon deck, tools registry entry, and installed IDE skills",
    usage: "[--ide <ide>] [--json]",
    flags: ["--ide", "--json"],
    children: [],
  },
  {
    name: "uninstall",
    summary: "remove installed reqcoon skills and unregister reqcoon from the Cmoniq tools registry",
    usage: "[--purge] [--dry-run] [--json]",
    flags: ["--purge", "--dry-run", "--json"],
    children: [],
  },
  {
    name: "telemetry",
    summary: "inspect or toggle opt-in anonymous daily health pulses and local check-ins",
    usage: "[status|preview|enable|mute|disable|reset-id] [--json]",
    flags: ["--json"],
    children: [],
  },
  {
    name: "feedback",
    summary: "preview (default --dry-run) or submit voluntary redacted product feedback",
    usage: "[--rating 1-5] [--category <cat>] [--summary <text>] [--origin human|agent_assisted] [--ide <ide>] [--event-code <code>] [--dry-run|--send] [--json]",
    flags: ["--rating", "--category", "--summary", "--origin", "--ide", "--event-code", "--dry-run", "--send", "--json"],
    children: [],
  },
]

/**
 * The levels another tool answers for.
 *
 * `reqcoon ide` is the command line of the ide-adapter: the words are handed over to it,
 * so the level prints the usage of the other tool and not its own.
 */
export const REQCOON_DELEGATED_LEVELS: readonly string[] = ["ide"]

/**
 * The pilot of reqflect inside the command line of Reqcoon.
 *
 * The command runs the commands of Reqcoon unchanged, so it knows them; the feedback is
 * the one command that belongs to reqflect itself.
 */
const REQFLECT_LEVEL: LevelNode = {
  name: "reqflect",
  summary: "the pilot of reqflect: the command names the requirements that govern it",
  usage: "<command> [options]",
  flags: ["--root"],
  children: [
    ...REQCOON_COMMANDS.filter((cmd) => cmd.name !== "feedback"),
    {
      name: "feedback",
      summary: "hand the review or the proposal over to reqflect",
      usage: "<SRQ-ID> --kind <requirement|alignment|proposal> [--status <status>] [--reason <text>] [--note <text>] [--text <text>] [--proposer <name>]",
      flags: [
        "--root",
        "--kind",
        "--status",
        "--reason",
        "--note",
        "--text",
        "--proposer",
      ],
      children: [],
    },
  ],
}

/** The levels of the command line of Reqcoon. */
export const REQCOON_LEVELS: LevelNode = {
  name: "reqcoon",
  summary: "the requirement-to-code topology and the alignment of the workspace",
  usage: HELP_TEXT,
  flags: ["--root", "--json", "--version", "-v"],
  children: [...REQCOON_COMMANDS, REQFLECT_LEVEL],
}
