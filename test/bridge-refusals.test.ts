import test from "node:test"
import assert from "node:assert/strict"
import {
  blankAllowedProjectRefusal,
  bridgeFailure,
  emptyProjectRefusal,
  invalidLimitRefusal,
  noIdsRefusal,
  projectNotAllowedRefusal,
  unknownFileKindRefusal,
  unknownFilterRefusal,
  unknownMethodRefusal,
  unknownToolRefusal,
} from "../src/bridge/bridge-refusals.js"

/**
 * The refusals of the read-only bridge — the text of every message.
 *
 * The reader of a refusal is an agent that acts on it literally: the text is pinned here,
 * line by line, so that a change of a message is a change of a promise
 * (write-good-error-messages).
 */

test("the refusal of a project that is not on the allowlist names the project and the list", () => {
  assert.equal(
    projectNotAllowedRefusal("hermes", ["marvin", "board"]),
    [
      "REFUSED: the read-only bridge of reqcoon did not serve the project.",
      '  the project "hermes" is not in the personal-project allowlist: marvin, board',
      '  to serve "hermes" the allowlist of the caller must name it: the change of that list is the decision of the human who starts the bridge.',
      "  Run: reqcoon mcp --readonly --allow marvin,board",
    ].join("\n"),
  )
})

test("the refusal of an empty project id quotes the value as it was received", () => {
  assert.equal(
    emptyProjectRefusal("  ", ["marvin", "board"]),
    [
      "REFUSED: the read-only bridge of reqcoon did not serve the project.",
      '  the project id was given as "  ": a project is named by its id.',
      "  the projects the bridge may serve: marvin, board",
      "  Run: reqcoon mcp --readonly --allow marvin,board",
    ].join("\n"),
  )
})

test("the refusal of an unknown filter quotes the filter and names the filters of the bridge", () => {
  assert.equal(
    unknownFilterRefusal("driftedd", ["all", "drifted", "not-audited", "outdated", "review-outdated"]),
    [
      "REFUSED: the read-only bridge of reqcoon did not list the gaps.",
      '  unknown filter: "driftedd"',
      "  the filters of the bridge: all, drifted, not-audited, outdated, review-outdated",
      "  Run: reqcoon mcp --readonly --help",
    ].join("\n"),
  )
})

test("the refusal of a limit that does not fit names the limit and the range of the bridge", () => {
  assert.equal(
    invalidLimitRefusal(501, 1, 500),
    [
      "REFUSED: the read-only bridge of reqcoon did not answer with that limit.",
      "  the limit was given as 501: a limit is a whole number from 1 to 500.",
      "  Run: reqcoon mcp --readonly --help",
    ].join("\n"),
  )
})

test("the refusal of an unknown kind of file quotes the kind and names the kinds of the bridge", () => {
  assert.equal(
    unknownFileKindRefusal("implementaton", ["implementation", "test", "document", "reference"]),
    [
      "REFUSED: the read-only bridge of reqcoon did not answer with that kind of file.",
      '  unknown kind of file: "implementaton"',
      "  the kinds of a file the bridge knows: implementation, test, document, reference",
      "  Run: reqcoon mcp --readonly --help",
    ].join("\n"),
  )
})

test("the refusal of a call without ids quotes the empty array of the ids", () => {
  assert.equal(
    noIdsRefusal(),
    [
      "REFUSED: the read-only bridge of reqcoon did not show a requirement.",
      "  the array ids was given as []: a requirement is named by its id, and the call names the ids of the requirements.",
      "  Run: reqcoon mcp --readonly --help",
    ].join("\n"),
  )
})

test("the refusal of an unknown method quotes the method and names the methods of the bridge", () => {
  assert.equal(
    unknownMethodRefusal("tools/cal"),
    [
      "REFUSED: the read-only bridge of reqcoon did not answer the call.",
      '  unknown method: "tools/cal"',
      "  the methods of the bridge: initialize, ping, tools/list, tools/call",
      "  Run: reqcoon mcp --readonly --help",
    ].join("\n"),
  )
})

test("the refusal of an unknown tool quotes the tool and names the tools of the bridge", () => {
  assert.equal(
    unknownToolRefusal("reqcoon_write", ["reqcoon_project_summary", "reqcoon_list_gaps"]),
    [
      'REFUSED: the read-only bridge of reqcoon did not answer the tool "reqcoon_write".',
      '  unknown tool: "reqcoon_write"',
      "  the tools of the bridge: reqcoon_project_summary, reqcoon_list_gaps",
      "  Run: reqcoon mcp --readonly --help",
    ].join("\n"),
  )
})

test("the failure of the bridge names the cause and a command that reads the archive of the run", () => {
  assert.equal(
    bridgeFailure("the records of the service could not be read"),
    [
      "ERROR: the read-only bridge of reqcoon broke.",
      "  the records of the service could not be read",
      "  The archive of the run holds the whole story: ~/.local/state/cmon-logging/reqcoon",
      '  Run: tail -n 40 "$(ls -t ~/.local/state/cmon-logging/reqcoon/*_reqcoon*.log | head -1)"',
    ].join("\n"),
  )
})

test("the refusal of a blank project id of the allowlist names the list as it was received", () => {
  assert.equal(
    blankAllowedProjectRefusal(["marvin", " ", "board"]),
    [
      "REFUSED: the read-only bridge of reqcoon did not read its allowlist.",
      '  the allowlist of the caller names an empty project id: the list of the caller is "marvin", " ", "board".',
      "  Run: reqcoon mcp --readonly --allow marvin,board",
    ].join("\n"),
  )
})

test("every refusal of the bridge names the verdict on the first line and a way out", () => {
  const messages = [
    projectNotAllowedRefusal("hermes", ["marvin", "board"]),
    emptyProjectRefusal("", ["marvin", "board"]),
    unknownFilterRefusal("driftedd", ["all", "drifted"]),
    invalidLimitRefusal(501, 1, 500),
    unknownFileKindRefusal("implementaton", ["implementation"]),
    noIdsRefusal(),
    unknownMethodRefusal("tools/cal"),
    unknownToolRefusal("reqcoon_write", ["reqcoon_project_summary"]),
    bridgeFailure("the records of the service could not be read"),
    blankAllowedProjectRefusal(["marvin", ""]),
  ]
  for (const message of messages) {
    const lines = message.split("\n")
    assert.match(lines[0]!, /^(REFUSED|ERROR): /, `the first line carries no verdict: ${message}`)
    assert.ok(
      lines.some((line) => /^ {2}Run: /.test(line)),
      `the refusal names no way out: ${message}`,
    )
    assert.ok(
      !/\b<csv>\b/.test(message),
      `the refusal holds a placeholder where the program knows the value: ${message}`,
    )
  }
})
