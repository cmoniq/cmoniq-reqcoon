/**
 * The arguments of the command line: the flags and the words that are left.
 *
 * The rules of the arguments live here, apart from the commands that use them: a flag
 * that takes a value takes the word after it with it, and a flag that may be given more
 * than once is read as often as it is given.
 */

/**
 * The value of a flag.
 *
 * A flag without a value is no flag: the command that asked for it has to say so.
 */
export function readFlag(args: readonly string[], name: string): string | undefined {
  const idx = args.indexOf(name)
  if (idx < 0 || idx + 1 >= args.length) return undefined
  return args[idx + 1]
}

/**
 * Read every value of a flag that may be given more than once.
 *
 * The manifests of a workspace are named one by one: a board evaluates the project it
 * hosts, not every project the workstation knows.
 */
export function readFlags(args: readonly string[], name: string): string[] {
  const values: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== name) continue
    const value = args[i + 1]
    if (value === undefined || value.startsWith("--")) continue
    values.push(value)
    i++
  }
  return values
}

/**
 * The words of a command that are not flags.
 *
 * A flag that takes a value takes the word after it with it: that word is the value of
 * the flag and not a word of the command. The words that are left are the words the
 * command works with.
 */
export function readPositionals(
  args: readonly string[],
  flagsWithVal: readonly string[],
): string[] {
  const valued = new Set(flagsWithVal)
  const positionals: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (valued.has(arg)) {
      i++
      continue
    }
    if (arg.startsWith("--")) continue
    positionals.push(arg)
  }
  return positionals
}

/** Parse and strictly validate an optional `--port` TCP port number (0..65535). */
export function parsePortFlag(
  raw: string | undefined,
  usageCmd: string,
): { readonly ok: true; readonly port: number } | { readonly ok: false; readonly refusal: string } {
  if (raw === undefined) return { ok: true, port: 0 }
  const trimmed = raw.trim()
  const parsed = Number(trimmed)
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    return {
      ok: false,
      refusal: `REFUSED: --port must be an integer between 0 and 65535 (got "${raw}").\nRun: ${usageCmd}`,
    }
  }
  return { ok: true, port: parsed }
}
