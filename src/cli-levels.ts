/**
 * The levels of the command line.
 *
 * A level is a word of the path of the command line: the tool itself, a command, a
 * subcommand. Every level knows its own words and its own flags, so that the usage of a
 * level can be printed and an unknown word can be refused with the words of that level.
 */

/** One level of the command line. */
export interface LevelNode {
  /** The word that names the level. */
  readonly name: string
  /** What the level does, in one line. */
  readonly summary: string
  /** The synopsis of the level, without the path that leads to it. */
  readonly usage: string
  /** The flags of the level. */
  readonly flags: readonly string[]
  /** The levels below this one. */
  readonly children: readonly LevelNode[]
}

/** One word of the command line. */
interface CliToken {
  /** The word as it was written. */
  readonly text: string
  /** What the word is in the command line. */
  readonly kind: "flag" | "value" | "word"
}

/**
 * The words of a command line, told apart.
 *
 * The value of a flag belongs to the flag: a flag that takes a value swallows the word
 * that follows it, so that the value is never mistaken for a command.
 */
export function tokenize(argv: readonly string[], valueFlags: readonly string[]): CliToken[] {
  const tokens: CliToken[] = []
  for (let index = 0; index < argv.length; index += 1) {
    const word = argv[index]!
    if (word.startsWith("-") && word.length > 1) {
      tokens.push({ text: word, kind: "flag" })
      const value = argv[index + 1]
      if (valueFlags.includes(word) && value !== undefined && !value.startsWith("-")) {
        tokens.push({ text: value, kind: "value" })
        index += 1
      }
      continue
    }
    tokens.push({ text: word, kind: "word" })
  }
  return tokens
}

/** The level the words of a command line address. */
interface ResolvedLevel {
  /** The words that led to the level. */
  readonly path: readonly string[]
  /** The level itself. */
  readonly level: LevelNode
  /** The word of the command line that the level does not know. */
  readonly unknownCommand?: string
}

/**
 * The level the words of a command line address.
 *
 * The words of the command line are the words that are no flag and no value of a flag. A
 * level without words below it takes values, so the first word that names no level ends
 * the path there; a level with words below it refuses the word it does not know.
 */
export function resolveLevel(root: LevelNode, tokens: readonly CliToken[]): ResolvedLevel {
  const path: string[] = []
  let current: LevelNode = root
  for (const token of tokens) {
    if (token.kind !== "word") continue
    const child: LevelNode | undefined = current.children.find((entry) => entry.name === token.text)
    if (!child) {
      if (current.children.length === 0) break
      return { path, level: current, unknownCommand: token.text }
    }
    path.push(token.text)
    current = child
  }
  return { path, level: current }
}

/**
 * The usage of a level.
 *
 * The usage of the tool is the text it ships; the usage of a level below it names the
 * path, the words below it and the flags it takes.
 */
export function levelUsage(tool: string, path: readonly string[], level: LevelNode): string {
  if (path.length === 0) return level.usage
  const lines = ["Usage:", `  ${tool} ${path.join(" ")} ${level.usage}`.trimEnd()]
  if (level.children.length > 0) {
    lines.push("", "Commands:")
    for (const child of level.children) {
      lines.push(`  ${child.name} — ${child.summary}`)
    }
  }
  if (level.flags.length > 0) {
    lines.push("", "Flags:")
    for (const flag of level.flags) {
      lines.push(`  ${flag}`)
    }
  }
  return lines.join("\n")
}

/**
 * The refusal of an unknown word.
 *
 * The refusal names the word that is not known and lists every word and every flag of
 * the level, so that the developer sees what the level takes. The verdict is on the first
 * line, the way out is a command that works as it is written.
 */
export function unknownWordRefusal(
  tool: string,
  path: readonly string[],
  level: LevelNode,
  word: string,
  kind: "command" | "flag",
): string {
  const at = `${tool}${path.length > 0 ? ` ${path.join(" ")}` : ""}`
  const lines = [
    kind === "command"
      ? `REFUSED: the command line of ${at} did not run "${word}".`
      : `REFUSED: the command line of ${at} did not accept the flag "${word}".`,
    `  ${kind === "command" ? `unknown command: ${word}` : `unknown flag: ${word}`}`,
    `  at the level: ${at}`,
  ]
  const commands = level.children.map((child) => child.name)
  if (commands.length > 0) lines.push(`  commands of this level: ${commands.join(", ")}`)
  if (level.flags.length > 0) lines.push(`  flags of this level: ${level.flags.join(", ")}`)
  lines.push(`  Run: ${at} --help`)
  return lines.join("\n")
}

/**
 * The first flag of the command line that the level does not know.
 *
 * The value of a flag is not a flag: the tokenizer tells the two apart.
 */
export function unknownFlagOf(level: LevelNode, tokens: readonly CliToken[]): string | undefined {
  for (const token of tokens) {
    if (token.kind !== "flag") continue
    if (token.text === "--help" || token.text === "-h") continue
    if (!level.flags.includes(token.text)) return token.text
  }
  return undefined
}

/**
 * Tells whether the command line asks for the usage of the level.
 *
 * The options `--help` and `-h` ask for it at every level.
 */
export function asksForUsage(tokens: readonly CliToken[]): boolean {
  return tokens.some((token) => token.kind === "flag" && (token.text === "--help" || token.text === "-h"))
}
