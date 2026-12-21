/**
 * The refusals of the command lines of the records of reqcoon.
 *
 * Every message carries the structure of a refusal: the verdict on the first line, the cause
 * with the values that were given, the nearest match where there is one, and the way out as
 * a command that works as it is written.
 */
/** The refusal of a command of the records that the service or the workspace refused. */
export function recordsCommandRefusal(cause: string): string {
  return [
    "REFUSED: the command of reqcoon-records did not do what it was asked to do.",
    `  ${cause}`,
    "  Run: reqcoon-records --help",
  ].join("\n")
}

/** The refusal of the access command that did not write the access. */
export function accessWriteRefusal(cause: string): string {
  return [
    "REFUSED: the command line of reqcoon-records-access did not write the access.",
    `  ${cause}`,
    "  Run: reqcoon-records-access add --client <id> --directory <dir>",
  ].join("\n")
}

/** The refusal of a command that did not reach the service of the records. */
export function serviceNotNamedRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not reach the service of the records.",
    "  the service is not named: neither --url nor REQCOON_RECORDS_URL was given.",
    "  Run: reqcoon-records <command> --url <http://host:port>",
  ].join("\n")
}

/** The refusal of a command whose client has no access. */
export function clientWithoutAccessRefusal(clientId: string, directory: string): string {
  return [
    "REFUSED: the command line of reqcoon-records did not reach the service of the records.",
    `  the client ${clientId} has no access in the access directory: ${directory}`,
    `  Run: reqcoon-records-access add --client ${clientId} --directory <dir>`,
  ].join("\n")
}

/** The refusal of a command about a system that the workspace does not hold. */
export function unknownSystemRefusal(system: string, systems: readonly string[]): string {
  return [
    "REFUSED: the command line of reqcoon-records did not find the system.",
    `  unknown system: ${system}`,
    `  the systems of the workspace: ${systems.join(", ")}`,
    "  Run: reqcoon-records snapshot --system <id> --workspace <dir>",
  ].join("\n")
}

/** The refusal of a repository that is not written as name=path. */
export function repositoryRefusal(entry: string): string {
  return [
    "REFUSED: the command line of reqcoon-records did not read the repository.",
    `  the repository ${entry} is not written as name=path.`,
    "  Run: reqcoon-records snapshot --system <id> --workspace <dir> --repository name=path",
  ].join("\n")
}

/** The refusal of the snapshot that names no system and no workspace. */
export function snapshotUsageRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not make the snapshot.",
    "  the flags --system and --workspace are missing: the snapshot names the system and the workspace it is of.",
    "  Run: reqcoon-records snapshot --system <id> --workspace <dir> [--repository name=path]",
  ].join("\n")
}

/** The refusal of the test report that names no system and no workspace. */
export function testReportUsageRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not make the test report.",
    "  the flags --system and --workspace are missing: the report names the system and the workspace it is of.",
    "  Run: reqcoon-records test-report --system <id> --workspace <dir>",
  ].join("\n")
}

/** The refusal of the test report of a system that declares no tests. */
export function noTestsRefusal(system: string): string {
  return [
    "REFUSED: the command line of reqcoon-records did not make the test report.",
    `  the system ${system} declares no tests: its manifest holds no [tests] command.`,
    "  Run: reqcoon-records test-report --system <id> --workspace <dir>",
  ].join("\n")
}

/** The refusal of a version that the service does not hold. */
export function unknownVersionRefusal(versionId: string, command: string): string {
  return [
    `REFUSED: the command line of reqcoon-records did not answer the ${command}.`,
    `  the version ${versionId} is not stored: the service of the records holds no such version.`,
    "  Run: reqcoon-records snapshot --system <id> --workspace <dir>",
  ].join("\n")
}

/** The refusal of the release notes that name no version and no file. */
export function releaseNotesUsageRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not write the release notes.",
    "  the flags --system-version and --file are missing: the notes belong to a version and come from a file.",
    "  Run: reqcoon-records release-notes --system-version <id> --file <path>",
  ].join("\n")
}

/** The refusal of the view that names no version. */
export function versionViewUsageRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not show the version.",
    "  the flag --system-version is missing: the view shows one version.",
    "  Run: reqcoon-records view --system-version <id>",
  ].join("\n")
}

/** The refusal of a command of the switch that is not one of its own. */
export function unknownSwitchCommandRefusal(command: string): string {
  return [
    "REFUSED: the command line of reqcoon-records did not run the switch.",
    `  unknown command: ${command}`,
    "  commands of this level: rehearse, compare, run",
    "  Run: reqcoon-records switch --help",
  ].join("\n")
}

/** The refusal of the rehearsal that did not hold. */
export function rehearsalRefusal(detail: string): string {
  return [
    "REFUSED: the command line of reqcoon-records did not rehearse the switch.",
    `  the rehearsal did not hold: ${detail}`,
    "  Run: reqcoon-records switch rehearse --workspace <dir> --reviews <dir>",
  ].join("\n")
}

/** The refusal of the comparison that names no directory of old reviews. */
export function comparisonWithoutReviewsRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not compare the switch.",
    "  the flag --reviews is missing: the comparison needs one directory of old reviews per directory that is compared.",
    "  Run: reqcoon-records switch compare --workspace <dir> --reviews <dir> [--reviews <dir> ...]",
  ].join("\n")
}

/** The refusal of the switch that names no directory of old reviews. */
export function switchWithoutReviewsRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not run the switch.",
    "  the flag --reviews is missing: the switch needs one directory of old reviews per directory that is switched.",
    "  Run: reqcoon-records switch run --workspace <dir> --reviews <dir> [--reviews <dir> ...]",
  ].join("\n")
}

/** The refusal of the switch that did not reach the cutover. */
export function switchNotCutOverRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records did not finish the switch.",
    "  the switch did not reach the cutover: the old system writes again.",
    "  Run: reqcoon-records switch rehearse --workspace <dir> --reviews <dir>",
  ].join("\n")
}

/** The refusal of the access command that names no client. */
export function accessWithoutClientRefusal(): string {
  return [
    "REFUSED: the command line of reqcoon-records-access did not write an access.",
    "  the flag --client is missing: the access is written for one client of the service.",
    "  Run: reqcoon-records-access add --client <id> --directory <dir>",
  ].join("\n")
}

/** The refusal of the access command that names a client nobody knows. */
export function unknownClientRefusal(clientId: string, clients: readonly string[]): string {
  return [
    "REFUSED: the command line of reqcoon-records-access did not write an access.",
    `  unknown client: ${clientId}`,
    `  the clients of the service of the records: ${clients.join(", ")}`,
    "  Run: reqcoon-records-access add --client <id> --directory <dir>",
  ].join("\n")
}

/** The failure of a command line of the records, when something broke that was not expected. */
export function recordsCliFailure(cause: string): string {
  return [
    "ERROR: the command line of reqcoon-records broke.",
    `  ${cause}`,
    "  The archive of the run holds the whole story: ~/.local/state/cmon-logging/reqcoon-records",
  ].join("\n")
}
