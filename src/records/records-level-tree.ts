import type { LevelNode } from "../cli-levels.js"
import { readPackageVersion } from "../read-package-version.js"

/**
 * The levels of the command line of the records of Reqcoon.
 *
 * The tree names every command of the tool and the flags it takes, so that the usage of
 * a level can be printed and a word the level does not know can be refused with the
 * words of that level.
 */

/** The version of the tool, read from package.json. */
export const RECORDS_VERSION = readPackageVersion()

/** The usage of the tool. */
export const RECORDS_HELP = `reqcoon-records ${RECORDS_VERSION} — the records of the versions of a system

Usage:
  reqcoon-records snapshot --system <id> --workspace <dir> [--repository name=path] [--commit <ref>] [--dry-run]
  reqcoon-records test --system <id> --workspace <dir> [--commit <ref>] [--dry-run]
  reqcoon-records release-notes --system-version <id> --file <path> [--name <text>] [--author <name>]
  reqcoon-records show <version-id> [--json]
  reqcoon-records serve [--host <address>] [--port <port>] [--endpoint <url>] [--access-dir <dir>]
  reqcoon-records switch rehearse [--json]
  reqcoon-records switch compare --reviews <dir> [--reviews <dir>] [--json]
  reqcoon-records switch run --reviews <dir> [--reviews <dir>] [--workspace <dir>] [--window <file>] [--json]

The run of the switch writes into the service. It needs the marker of the window
(--window <file> or REQCOON_RECORDS_SWITCH_WINDOW), the directories of the old reviews
(--reviews) and the root of the workspace, whose checkouts carry the outboxes.
The service is named with --url or REQCOON_RECORDS_URL; the accesses are read from the
access directory (REQCOON_RECORDS_ACCESS_DIR). No access is ever printed.
The service reads the login of its database from the environment:
REQCOON_RECORDS_COUCHDB_USER, REQCOON_RECORDS_COUCHDB_PASSWORD,
REQCOON_RECORDS_COUCHDB_ENDPOINT and REQCOON_RECORDS_PORT.`

/** The flags that take a value in the command line of the records. */
export const RECORDS_VALUE_FLAGS: readonly string[] = [
  "--system",
  "--system-version",
  "--workspace",
  "--repository",
  "--commit",
  "--file",
  "--name",
  "--author",
  "--host",
  "--port",
  "--endpoint",
  "--access-dir",
  "--reviews",
  "--window",
  "--url",
]

/** The commands of the records — the words the tool answers to. */
export const RECORDS_LEVELS: LevelNode = {
  name: "reqcoon-records",
  summary: "the records of the versions of a system",
  usage: RECORDS_HELP,
  flags: [],
  children: [
    {
      name: "snapshot",
      summary: "take the snapshot of a version",
      usage: "--system <id> --workspace <dir> [--repository name=path] [--commit <ref>] [--url <url>] [--dry-run]",
      flags: ["--system", "--workspace", "--repository", "--commit", "--url", "--dry-run"],
      children: [],
    },
    {
      name: "test",
      summary: "take the test report of a version",
      usage: "--system <id> --workspace <dir> [--commit <ref>] [--dry-run]",
      flags: ["--system", "--workspace", "--commit", "--dry-run"],
      children: [],
    },
    {
      name: "release-notes",
      summary: "write the release notes of a version",
      usage: "--system-version <id> --file <path> [--name <text>] [--author <name>]",
      flags: ["--system-version", "--file", "--name", "--author"],
      children: [],
    },
    {
      name: "show",
      summary: "show what a version has",
      usage: "<version-id> [--json]",
      flags: ["--json"],
      children: [],
    },
    {
      name: "serve",
      summary: "serve the service of the records",
      usage: "[--host <address>] [--port <port>] [--endpoint <url>] [--access-dir <dir>]",
      flags: ["--host", "--port", "--endpoint", "--access-dir"],
      children: [],
    },
    {
      name: "switch",
      summary: "the switch of the reviews of a version",
      usage: "<rehearse|compare|run>",
      flags: [],
      children: [
        {
          name: "rehearse",
          summary: "rehearse the switch without writing",
          usage: "[--json]",
          flags: ["--json"],
          children: [],
        },
        {
          name: "compare",
          summary: "compare the reviews of the directories",
          usage: "--reviews <dir> [--reviews <dir>] [--json]",
          flags: ["--reviews", "--url", "--json"],
          children: [],
        },
        {
          name: "run",
          summary: "run the switch and write it into the service",
          usage: "--reviews <dir> [--reviews <dir>] [--workspace <dir>] [--window <file>] [--json]",
          flags: ["--reviews", "--workspace", "--window", "--url", "--json"],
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
  ],
}
