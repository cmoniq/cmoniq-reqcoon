/**
 * The names of the steps of reqcoon.
 *
 * The family names a step `<program>.<subject>.<outcome>`. The library writes that prefix on
 * the outcome lines; the rule is repeated here because the library does not export it.
 */
function eventPrefix(program: string): string {
  return program.toLowerCase().replace(/[^a-z0-9_]/g, "_")
}

/** What a step of a tool did. */
type StepOutcome = "refused" | "failed" | "warned" | "noted"

/** The step that starts a run of a tool: `<program>.run.started`. */
export function runStarted(program: string): string {
  return `${eventPrefix(program)}.run.started`
}

/**
 * The name of a step of a tool: `<program>.<subject>.<outcome>`.
 *
 * The subject names the part of the tool that did the step — the command line, the report,
 * the records — and the outcome names what it did: it refused, it broke, it warned or it
 * noted. A reader of the archive finds the step again by its name.
 */
export function eventOf(program: string, subject: string, outcome: StepOutcome): string {
  return `${eventPrefix(program)}.${subject}.${outcome}`
}
