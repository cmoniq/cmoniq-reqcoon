/**
 * The readers of a value of a JSON config.
 *
 * A config is JSON, so a value can be anything JSON holds. A reader takes what it
 * understands and leaves the rest alone: a field that is written in a way the tool does
 * not read belongs to another tool, not to a broken config.
 */

/** The string of a value, or the fallback when it is not a string. */
export function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback
}

/** The strings of a value, without the empty ones. */
export function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : []
}

/** The strings of a value, or the fallback when it holds none. */
export function strOrArr(v: unknown, fallback: string): string[] {
  if (typeof v === "string" && v.trim().length > 0) return [v]
  const arr = strArr(v)
  return arr.length > 0 ? arr : [fallback]
}
