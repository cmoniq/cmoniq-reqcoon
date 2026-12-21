import type { LevelNode } from "../cli-levels.js"
import { RECORDS_CLIENT_IDS } from "./access.js"

/**
 * The levels of the command line that writes the accesses of the clients.
 *
 * The tree names every command of the tool and the flags it takes, so that the usage of
 * a level can be printed and a word the level does not know can be refused with the
 * words of that level.
 */

/** The usage of the tool. */
export const ACCESS_HELP = `reqcoon-records-access — the accesses of the clients of the records service

Usage:
  reqcoon-records-access add --client <${RECORDS_CLIENT_IDS.join("|")}> [--projects <a,b>] [--directory <dir>]
  reqcoon-records-access list [--directory <dir>]

The access of a client is written into its own file with the rights of the owner alone.
The token is written into the file and nowhere else; the password of the developer is
asked for without an echo and only its hash is kept.`

/** The flags that take a value in the command line of the accesses. */
export const ACCESS_VALUE_FLAGS: readonly string[] = ["--client", "--projects", "--directory"]

/** The levels of the command line that writes the accesses of the clients. */
export const ACCESS_LEVELS: LevelNode = {
  name: "reqcoon-records-access",
  summary: "the accesses of the clients of the records service",
  usage: ACCESS_HELP,
  flags: [],
  children: [
    {
      name: "add",
      summary: "write the access of a client into its file",
      usage: `--client <${RECORDS_CLIENT_IDS.join("|")}> [--projects <a,b>] [--directory <dir>]`,
      flags: ["--client", "--projects", "--directory"],
      children: [],
    },
    {
      name: "list",
      summary: "show the clients that have an access",
      usage: "[--directory <dir>]",
      flags: ["--directory"],
      children: [],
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
