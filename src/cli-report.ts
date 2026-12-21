import { loadRattorneyOngoing } from "./core/rattorney-bridge.js"
import { evaluateWorkspace } from "./core/report.js"
import { rollupReviewLines } from "./core/rollup-lines.js"
import { readRecordsAs } from "./records/records-connection.js"
import { printResult } from "./logging/output.js"

/**
 * The report of the alignment of the workspace.
 *
 * The command lives in its own module, because the command line of Reqcoon grew past the
 * budget of lines of its file: the report is the state of the workspace, and the command
 * line is the way to it.
 */

/** Write the report of the alignment of the workspace. */
export async function runReportCommand(
  rest: readonly string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  // The ongoing work of `rattorney` is read from its service with the read-only
  // access; a service that cannot be read leaves the work unavailable.
  const rattorney = await loadRattorneyOngoing(root)
  // The records live in the service of reqcoon: the reviews and the audit reports are
  // read from there, and they are unavailable when the service cannot be reached.
  const records = await readRecordsAs("cli", { workspaceRoot: root })
  const report = evaluateWorkspace(root, undefined, rattorney, records)
  if (rest.includes("--json")) {
    await writeOut(`${JSON.stringify(report, null, 2)}\n`)
    return 0
  }
  printResult(`Alignment Report (${report.workspaceRoot})`)
  printResult(
    `Overall: ${report.rollup.state} | ${report.rollup.aligned}/${report.rollup.total} aligned, ` +
      `${report.rollup.stale} stale, ${report.rollup.drifted} drifted, ${report.rollup.unimplemented} open, ` +
      `${report.rollup.orphanImpl} orphan impl, ${report.rollup.incidents} incident(s)`,
  )
  for (const line of rollupReviewLines(report.rollup)) printResult(line)
  printResult(`AI drafts: ${report.rollup.aiGenerated}`)
  printResult("")
  for (const sys of report.systems) {
    const r = sys.rollup
    if (sys.missing) {
      printResult(`- ${sys.id} (${sys.name}): [missing] ${sys.missingReason ?? "project folder is missing"}`)
    } else {
      printResult(
        `- ${sys.id} (${sys.name}): [${r.state}] ${r.aligned}/${r.total} aligned, ${r.stale} stale, ${r.drifted} drifted, ${r.unimplemented} open, ${r.orphanImpl} orphan(s)`,
      )
    }
    // The vision statements of the project sit above its product requirements: they say
    // what the project is for, and the report reads them first.
    for (const vision of sys.visions) {
      printResult(`    vision: ${vision.id} — ${vision.title}${vision.draftState ? ` [${vision.draftState}]` : ""}`)
    }
    for (const line of rollupReviewLines(r)) printResult(`    ${line}`)
    printResult(`    AI drafts: ${r.aiGenerated}`)
    if (sys.systemVersion) {
      printResult(`    version: ${sys.systemVersion.name ?? "(unnamed)"} (${sys.systemVersion.id})`)
    }
    for (const dep of sys.dependencies) {
      printResult(`    -> ${dep.kind} ${dep.target}${dep.srq ? ` (via ${dep.srq})` : ""}`)
    }
    const incidents = sys.findings.filter((f) => f.severity === "incident")
    for (const inc of incidents) {
      printResult(`    [INCIDENT] ${inc.message}`)
    }
  }
  return 0
}
