/**
 * The refusals of the command line of reqcoon.
 *
 * Every message carries the structure of a refusal: the verdict on the first line, the cause
 * with the values that were given, the nearest match where there is one, and the way out as
 * a command that works as it is written.
 */

/** The refusal of the command that writes the static cockpit without a file to write it into. */
export function cockpitWithoutOutRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not write the static cockpit.",
    "  the flag --out is missing: the static cockpit is written into a file.",
    "  Run: reqcoon cockpit --out <file.html>",
  ].join("\n")
}

/** The refusal of the command that shows nothing, because no id was named. */
export function showWithoutIdsRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not show a requirement.",
    "  no id was given: the command shows the requirements whose ids are named.",
    "  Run: reqcoon show <ID...> [--root <dir>] [--project <id>] [--chain | --tree] [--tests] [--json]",
  ].join("\n")
}

/** The refusal of the bridge that counts the gaps of no project. */
export function bridgeWithoutProjectRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not list the gaps.",
    "  the flag --project is missing: the gaps are counted for one project.",
    "  Run: reqcoon bridge gaps --project <id> [--filter <all|drifted|not-audited|outdated|review-outdated>] [--limit <n>]",
  ].join("\n")
}

/** The refusal of the bridge that does not serve the project that was asked for. */
export function bridgeAccessRefusal(code: string, message: string): string {
  return [
    "REFUSED: the read-only bridge of reqcoon did not answer.",
    `  ${code}: ${message}`,
    "  Run: reqcoon bridge --allow <csv> --help",
  ].join("\n")
}

/** The refusal of the search that names a kind of node nobody knows. */
export function unknownSearchKindRefusal(kind: string, kinds: readonly string[]): string {
  return [
    "REFUSED: the command line of reqcoon did not search.",
    `  unknown kind of node: ${kind || "(no kind was given)"}`,
    `  the kinds of node a search knows: ${kinds.join(", ")}`,
    "  Run: reqcoon search --kind <VIS|PRQ|UC|SRQ> [--root <dir>] [<query...>]",
  ].join("\n")
}

/** The refusal of a command of the past that is gone. */
export function goneCommandRefusal(command: string): string {
  return [
    `REFUSED: the command "reqcoon ${command}" is gone.`,
    "  the reviews of the humans live in the service of the records; the Cockpit writes them, after the login of the developer.",
    "  Run: reqcoon cockpit",
  ].join("\n")
}

/** The refusal of a command that the tool does not run. */
export function unknownCommandRefusal(command: string, commands: readonly string[]): string {
  return [
    `REFUSED: the command line of reqcoon did not run "${command}".`,
    `  unknown command: ${command}`,
    `  commands of this level: ${commands.join(", ")}`,
    "  Run: reqcoon --help",
  ].join("\n")
}

/** The warning of a report file that the Cockpit could not write. */
export function reportFileWarning(cause: string): string {
  return ["WARNING: the report file was not written.", `  ${cause}`].join("\n")
}

/** The failure of the command line, when something broke that was not expected. */
export function cliFailure(cause: string): string {
  return [
    "ERROR: the command line of reqcoon broke.",
    `  ${cause}`,
    "  The archive of the run holds the whole story: ~/.local/state/cmon-logging/reqcoon",
  ].join("\n")
}

/** The refusal of the command of reqcoon that the service of the records refused. */
export function recordsRefusedRefusal(cause: string): string {
  return [
    "REFUSED: the command of reqcoon did not do what it was asked to do.",
    `  ${cause}`,
    "  Run: reqcoon --help",
  ].join("\n")
}

/** The refusal of the proposal that names no target. */
export function proposeWithoutTargetRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not propose a change.",
    "  the flag --target is missing: a proposal names the requirement it is about.",
    "  Run: reqcoon propose --target <ID> (--text <text> | --text-file <path>) --reason <text>",
  ].join("\n")
}

/** The refusal of the proposal that carries no new text. */
export function proposeWithoutTextRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not propose a change.",
    "  the new text is missing: a proposal carries the text that is proposed.",
    "  Run: reqcoon propose --target <ID> (--text <text> | --text-file <path>) --reason <text>",
  ].join("\n")
}

/** The refusal of the proposal that carries no reason. */
export function proposeWithoutReasonRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not propose a change.",
    "  the flag --reason is missing: a proposal carries the reason of the change.",
    "  Run: reqcoon propose --target <ID> (--text <text> | --text-file <path>) --reason <text>",
  ].join("\n")
}

/** The refusal of the proposal of a requirement that no project of the workspace holds. */
export function proposeUnknownTargetRefusal(targetId: string, root: string): string {
  return [
    "REFUSED: the command line of reqcoon did not propose a change.",
    `  unknown requirement: ${targetId}`,
    `  looked for in the projects of the workspace: ${root}`,
    "  Run: reqcoon search <term> --root <dir>",
  ].join("\n")
}

/** The refusal of the proposal that names the wrong system. */
export function proposeWrongSystemRefusal(targetId: string, system: string, actual: string): string {
  return [
    "REFUSED: the command line of reqcoon did not propose a change.",
    `  the requirement ${targetId} belongs to the system ${actual}, not to ${system}.`,
    `  Run: reqcoon propose --target ${targetId} --system ${actual} (--text <text> | --text-file <path>) --reason <text>`,
  ].join("\n")
}

/** The refusal of the import that has no directory of old reviews. */
export function importWithoutReviewsRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not import the old reviews.",
    "  no directory of old reviews was named, and the workspace holds no manifest that names one.",
    "  Run: reqcoon import-reviews --from <dir> [--from <dir> ...] [--apply]",
  ].join("\n")
}

/** The refusal of the import whose access files cannot be read. */
export function importAccessRefusal(cause: string): string {
  return [
    "REFUSED: the command line of reqcoon did not import the old reviews.",
    `  the access of the developer cannot be read: ${cause}`,
    "  Run: reqcoon-records-access add --client developer --directory <dir>",
  ].join("\n")
}

/** The refusal of the import that has no service of the records. */
export function importWithoutServiceRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not import the old reviews.",
    "  the service of the records is not configured: the reviews are written into the service, not into a file.",
    "  Run: reqcoon-records-access add --client developer --directory <dir>",
  ].join("\n")
}

/** The refusal of the import that stopped at a conflict. */
export function importStoppedRefusal(detail: string): string {
  return [
    "REFUSED: the command line of reqcoon did not import every old review.",
    `  the import stopped: ${detail}`,
    "  Run: reqcoon import-reviews --from <dir> [--apply] — the conflicts need a decision of the developer",
  ].join("\n")
}

/** The refusal of the config command that names no command of its level. */
export function configUsageRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not migrate a config.",
    "  no command was named: the level of the config knows one command.",
    "  Run: reqcoon config migrate [--dir <path>] [--apply] [--json]",
  ].join("\n")
}

/** The refusal of the test command that names a project that does not exist. */
export function testUnknownProjectRefusal(projectId: string, projects: readonly string[]): string {
  return [
    "REFUSED: the command line of reqcoon did not run the tests.",
    `  unknown project: ${projectId}`,
    `  the projects of the workspace: ${projects.join(", ")}`,
    "  Run: reqcoon test --root <dir>",
  ].join("\n")
}

/** The refusal of the bridge that was not asked for in the read-only mode. */
export function mcpWithoutReadonlyRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not start the bridge.",
    "  the flag --readonly is missing: the bridge of reqcoon reads and writes nothing.",
    "  Run: reqcoon mcp --readonly [--client <id>] [--root <dir>] [--allow <csv>]",
  ].join("\n")
}

/** The refusal of the bridge that names a client nobody knows. */
export function mcpUnknownClientRefusal(clientId: string, clients: readonly string[]): string {
  return [
    "REFUSED: the command line of reqcoon did not start the bridge.",
    `  unknown client: ${clientId}`,
    `  the clients of the service of the records: ${clients.join(", ")}`,
    "  Run: reqcoon mcp --readonly --client <id>",
  ].join("\n")
}

/** The refusal of the audit of the records that names no system and no file. */
export function recordAuditUsageRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon did not record the audits.",
    "  the flag --system is missing, and no file of audits, tasks or records was named.",
    "  Run: reqcoon record-audit --system <id> [--audits-file <path>] [--tasks-file <path>] [--records-file <path>] [--json]",
  ].join("\n")
}

/** The refusal of the audit whose file is not there. */
export function auditFileMissingRefusal(kind: string, path: string): string {
  return [
    "REFUSED: the command line of reqcoon did not record the audits.",
    `  the file of the ${kind} is not there: ${path}`,
    `  Run: reqcoon record-audit --system <id> --${kind}-file <path>`,
  ].join("\n")
}

/** The refusal of the record that the service of the records would refuse. */
export function recordRefusedRefusal(path: string, issues: string): string {
  return [
    "REFUSED: the command line of reqcoon did not queue the records.",
    `  the record in ${path} was refused: ${issues}`,
    "  Run: reqcoon record-audit --system <id> --records-file <path>",
  ].join("\n")
}
