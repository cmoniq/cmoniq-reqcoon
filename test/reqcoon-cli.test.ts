import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { handleMcpMessage } from "../src/bridge/mcp-server.js"
import { runCli } from "../src/cli.js"
import type { LevelNode } from "../src/cli-levels.js"
import { REQCOON_DELEGATED_LEVELS, REQCOON_LEVELS } from "../src/cli-level-tree.js"
import { runRecordsAccessCli } from "../src/records/access-cli.js"
import { ACCESS_LEVELS } from "../src/records/access-level-tree.js"
import { runRecordsCli } from "../src/records/records-cli.js"
import { RECORDS_LEVELS } from "../src/records/records-level-tree.js"

/**
 * The command lines of Reqcoon — the levels of the tools.
 *
 * A level is a word of the path of the command line: the tool itself, a command, a
 * subcommand. Each of them prints its own usage when it is asked for it, and a word it
 * does not know is refused by its name.
 */

/** One command line of the suite of Reqcoon. */
interface Tool {
  /** The name of the tool, as the usage of its levels names it. */
  readonly name: string
  /** The path of the built binary, from the directory of the test. */
  readonly binary: string
  /** In-process entrypoint for fast stream-captured CLI dispatch. */
  readonly invoke: (args: readonly string[]) => Promise<number>
  /** The levels of the command line, with the words that lead to them. */
  readonly levels: readonly (readonly string[])[]
}

/**
 * The levels of a command line: every level of its tree, with the words that lead to it.
 *
 * The list comes from the tree itself, so that a command added to the tree is covered
 * without a hand-written list that can drift away from it. A level the tree shares with
 * another path is covered once: the reqflect pilot holds the same commands, and the level
 * answers the same way under both paths. The levels another tool answers for are left
 * out: they print the usage of that tool, not their own.
 */
function levelsOf(tree: LevelNode, delegated: readonly string[]): readonly (readonly string[])[] {
  const paths: (readonly string[])[] = [[]]
  const seen = new Set<LevelNode>()
  const walk = (node: LevelNode, prefix: readonly string[]): void => {
    for (const child of node.children) {
      if (prefix.length === 0 && delegated.includes(child.name)) continue
      if (seen.has(child)) continue
      seen.add(child)
      const path = [...prefix, child.name]
      paths.push(path)
      walk(child, path)
    }
  }
  walk(tree, [])
  return paths
}

/** The three command lines of the suite of Reqcoon. */
const TOOLS: readonly Tool[] = [
  {
    name: "reqcoon",
    binary: "../src/cli.js",
    invoke: (args) => runCli([...args]),
    levels: levelsOf(REQCOON_LEVELS, REQCOON_DELEGATED_LEVELS),
  },
  {
    name: "reqcoon-records",
    binary: "../src/records/records-cli.js",
    invoke: (args) => runRecordsCli(args),
    levels: levelsOf(RECORDS_LEVELS, []),
  },
  {
    name: "reqcoon-records-access",
    binary: "../src/records/access-cli.js",
    invoke: (args) => runRecordsAccessCli(args),
    levels: levelsOf(ACCESS_LEVELS, []),
  },
]

/** Run the command line of a tool in-process while capturing stdout and stderr. */
async function run(tool: Tool, args: readonly string[]): Promise<{ status: number; stdout: string; stderr: string }> {
  const out: string[] = []
  const err: string[] = []
  const origOut = process.stdout.write
  const origErr = process.stderr.write
  process.stdout.write = ((chunk: string | Uint8Array) => {
    out.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"))
    return true
  }) as typeof process.stdout.write
  process.stderr.write = ((chunk: string | Uint8Array) => {
    err.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"))
    return true
  }) as typeof process.stderr.write
  try {
    const status = await tool.invoke(args)
    return { status, stdout: out.join(""), stderr: err.join("") }
  } finally {
    process.stdout.write = origOut
    process.stderr.write = origErr
  }
}

test("TST-HRN-093: every level of every command line prints its own usage and does nothing else", async () => {
  for (const tool of TOOLS) {
    for (const level of tool.levels) {
      for (const option of ["--help", "-h"]) {
        const words = [...level, option]
        const answer = await run(tool, words)

        assert.equal(answer.status, 0, `\`${[tool.name, ...words].join(" ")}\` fails`)
        assert.equal(answer.stderr, "", `\`${[tool.name, ...words].join(" ")}\` writes a note`)
        assert.ok(
          answer.stdout.includes(`${tool.name} ${level.join(" ")}`.trimEnd()),
          `\`${[tool.name, ...words].join(" ")}\` does not print the usage of its level`,
        )
      }
    }
  }
})

test("TST-HRN-094: a word the level does not know is refused by its name", async () => {
  const reqcoon = TOOLS[0]
  const unknownCommand = await run(reqcoon, ["bogus"])

  assert.equal(unknownCommand.status, 2)
  assert.equal(unknownCommand.stdout, "")
  assert.ok(unknownCommand.stderr.includes("unknown command: bogus"))
  assert.ok(unknownCommand.stderr.includes("at the level: reqcoon"))
  assert.ok(unknownCommand.stderr.includes("commands of this level:"))
  for (const command of ["report", "search", "show", "bridge", "propose", "help"]) {
    assert.ok(unknownCommand.stderr.includes(command), `the refusal does not name ${command}`)
  }

  const unknownSubcommand = await run(reqcoon, ["bridge", "bogus"])

  assert.equal(unknownSubcommand.status, 2)
  assert.equal(unknownSubcommand.stdout, "")
  assert.ok(unknownSubcommand.stderr.includes("unknown command: bogus"))
  assert.ok(unknownSubcommand.stderr.includes("at the level: reqcoon bridge"))
  assert.ok(unknownSubcommand.stderr.includes("commands of this level: summary, gaps, drift"))

  const unknownFlag = await run(reqcoon, ["report", "--bogus"])

  assert.equal(unknownFlag.status, 2)
  assert.equal(unknownFlag.stdout, "")
  assert.ok(unknownFlag.stderr.includes("unknown flag: --bogus"))
  assert.ok(unknownFlag.stderr.includes("at the level: reqcoon report"))
  assert.ok(unknownFlag.stderr.includes("flags of this level:"))
  assert.ok(unknownFlag.stderr.includes("--root"))

  const badInitFlag = await run(reqcoon, ["init", "--bogus"])
  assert.equal(badInitFlag.status, 2)
  assert.ok(badInitFlag.stderr.includes("unknown flag: --bogus"))
  assert.ok(badInitFlag.stderr.includes("--yes"))

  const badUninstallFlag = await run(reqcoon, ["uninstall", "--bogus"])
  assert.equal(badUninstallFlag.status, 2)
  assert.ok(badUninstallFlag.stderr.includes("unknown flag: --bogus"))
  assert.ok(badUninstallFlag.stderr.includes("--dry-run"))
})

test("the console of a refusal shows one verdict per line", async () => {
  const reqcoon = TOOLS[0]
  const refused = await run(reqcoon, ["bogus"])

  assert.equal(refused.status, 2)
  const lines = refused.stderr.split("\n").filter((line) => line.trim().length > 0)
  assert.ok(lines[0]?.startsWith("REFUSED: "), `the first line carries no verdict: ${lines[0]}`)
  for (const line of lines) {
    const verdicts = line.match(/REFUSED:|ERROR:|WARNING:/g) ?? []
    assert.ok(verdicts.length <= 1, `the line carries two verdicts: ${line}`)
    assert.doesNotMatch(line, /^(ERR|WARN): /, `the line carries a second verdict: ${line}`)
  }
})

test("TST-HRN-094: the records refuse the words they do not know by their name", async () => {
  const records = TOOLS[1]
  const unknownCommand = await run(records, ["bogus"])

  assert.equal(unknownCommand.status, 2)
  assert.equal(unknownCommand.stdout, "")
  assert.ok(unknownCommand.stderr.includes("unknown command: bogus"))
  assert.ok(unknownCommand.stderr.includes("at the level: reqcoon-records"))
  assert.ok(unknownCommand.stderr.includes("commands of this level:"))
  for (const command of ["snapshot", "release-notes", "serve", "switch", "help"]) {
    assert.ok(unknownCommand.stderr.includes(command), `the refusal does not name ${command}`)
  }

  const unknownSubcommand = await run(records, ["switch", "bogus"])

  assert.equal(unknownSubcommand.status, 2)
  assert.ok(unknownSubcommand.stderr.includes("unknown command: bogus"))
  assert.ok(unknownSubcommand.stderr.includes("at the level: reqcoon-records switch"))
  assert.ok(unknownSubcommand.stderr.includes("commands of this level: rehearse, compare, run"))

  const unknownFlag = await run(records, ["snapshot", "--bogus"])

  assert.equal(unknownFlag.status, 2)
  assert.equal(unknownFlag.stdout, "")
  assert.ok(unknownFlag.stderr.includes("unknown flag: --bogus"))
  assert.ok(unknownFlag.stderr.includes("at the level: reqcoon-records snapshot"))
  assert.ok(unknownFlag.stderr.includes("flags of this level:"))
  assert.ok(unknownFlag.stderr.includes("--system"))
})

test("TST-HRN-094: the accesses refuse the words they do not know by their name", async () => {
  const access = TOOLS[2]
  const unknownCommand = await run(access, ["bogus"])

  assert.equal(unknownCommand.status, 2)
  assert.equal(unknownCommand.stdout, "")
  assert.ok(unknownCommand.stderr.includes("unknown command: bogus"))
  assert.ok(unknownCommand.stderr.includes("at the level: reqcoon-records-access"))
  assert.ok(unknownCommand.stderr.includes("commands of this level: add, list, help"))

  const unknownFlag = await run(access, ["add", "--bogus"])

  assert.equal(unknownFlag.status, 2)
  assert.equal(unknownFlag.stdout, "")
  assert.ok(unknownFlag.stderr.includes("unknown flag: --bogus"))
  assert.ok(unknownFlag.stderr.includes("at the level: reqcoon-records-access add"))
  assert.ok(unknownFlag.stderr.includes("flags of this level:"))
  assert.ok(unknownFlag.stderr.includes("--client"))
})

test("reqcoon CLI, records CLI, and MCP server report the version from package.json", async () => {
  const pkgPath = fileURLToPath(new URL("../../package.json", import.meta.url))
  const expected = (JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string }).version

  const cliVersion = await run(TOOLS[0], ["version"])
  assert.equal(cliVersion.status, 0)
  assert.equal(cliVersion.stdout.trim(), expected)

  const recordsHelp = await run(TOOLS[1], ["--help"])
  assert.equal(recordsHelp.status, 0)
  assert.ok(recordsHelp.stdout.includes(`reqcoon-records ${expected}`))

  const mcpInit = handleMcpMessage(
    { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
    { workspaceRoot: process.cwd() },
  )
  assert.ok(mcpInit && "result" in mcpInit)
  const serverInfo = (mcpInit.result as { serverInfo: { version: string } }).serverInfo
  assert.equal(serverInfo.version, expected)
})

test("reqcoon and reqcoon-records-access CLIs run when invoked through renamed symlinks", () => {
  const pkgPath = fileURLToPath(new URL("../../package.json", import.meta.url))
  const expected = (JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string }).version
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-symlink-"))
  try {
    const cliTarget = fileURLToPath(new URL(TOOLS[0].binary, import.meta.url))
    const cliLink = join(dir, "custom-reqcoon-alias")
    symlinkSync(cliTarget, cliLink)
    const cliResult = spawnSync(process.execPath, [cliLink, "version"], { encoding: "utf8" })
    assert.equal(cliResult.status, 0, cliResult.stderr)
    assert.equal(cliResult.stdout.trim(), expected)

    const accessTarget = fileURLToPath(new URL(TOOLS[2].binary, import.meta.url))
    const accessLink = join(dir, "custom-access-alias")
    symlinkSync(accessTarget, accessLink)
    const accessResult = spawnSync(process.execPath, [accessLink, "--help"], { encoding: "utf8" })
    assert.equal(accessResult.status, 0, accessResult.stderr)
    assert.ok(accessResult.stdout.includes("reqcoon-records-access"), accessResult.stdout)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
