import { readFlag } from "./cli-args.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./core/manifest.js"
import { MAPPED_DEPENDENCY_KIND } from "./core/map-connections.js"
import { loadRattorneyOngoing } from "./core/rattorney-bridge.js"
import { evaluateWorkspace } from "./core/report.js"
import { rollupDocumentedStateLine, rollupReviewLines, rollupTestResultLine } from "./core/rollup-lines.js"
import { shownSystemVersions } from "./core/shown-versions.js"
import { readRecordsAs } from "./records/records-connection.js"
import { eventOf } from "./logging/events.js"
import { printResult, reportRefusal } from "./logging/output.js"

/**
 * The report of the alignment of the workspace.
 *
 * The command lives in its own module, because the command line of Reqcoon grew past the
 * budget of lines of its file: the report is the state of the workspace, and the command
 * line is the way to it.
 */

function formatKindTestSummary(
  kind: "unit" | "deployment",
  summary: { readonly status: string; readonly ranAt?: string; readonly failed: number; readonly total: number },
): string {
  if (summary.status === "unknown") return `${kind}=unknown`
  const detail = summary.total > 0 ? ` (${summary.total - summary.failed}/${summary.total})` : ""
  const when = summary.ranAt ? ` @ ${summary.ranAt}` : ""
  return `${kind}=${summary.status}${detail}${when}`
}

/** Write the report of the alignment of the workspace. */
export async function runReportCommand(
  rest: readonly string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  const projectFilter = readFlag(rest, "--project")
  const selectedVersion = readFlag(rest, "--system-version")

  let targetManifestPaths: string[] | undefined
  if (projectFilter) {
    const allManifests = discoverWorkspaceManifests(root).map(loadSystemManifest)
    const matched = allManifests.filter((m) => m.id === projectFilter)
    if (matched.length === 0) {
      const known = allManifests.map((m) => m.id).join(", ") || "(none)"
      reportRefusal(
        [
          `REFUSED: reqcoon report found no registered project "${projectFilter}".`,
          `  known projects: ${known}`,
          "  Run: reqcoon report --root <dir>",
        ].join("\n"),
        eventOf("reqcoon", "cli", "refused"),
      )
      return 2
    }
    targetManifestPaths = matched.map((m) => m.manifestPath)
  }

  // The ongoing work of `rattorney` is read from its service with the read-only
  // access; a service that cannot be read leaves the work unavailable.
  const rattorney = await loadRattorneyOngoing(root)
  // The records live in the service of reqcoon: the reviews and the audit reports are
  // read from there, and they are unavailable when the service cannot be reached.
  const versionOptions =
    selectedVersion === undefined
      ? {}
      : projectFilter
        ? { selectedVersions: { [projectFilter]: selectedVersion } }
        : { selectedVersion }
  const records = await readRecordsAs("cli", {
    workspaceRoot: root,
    shownVersions: shownSystemVersions(root, versionOptions),
  })
  const report = evaluateWorkspace(
    root,
    targetManifestPaths,
    rattorney,
    records,
    versionOptions,
  )

  const systems = report.systems
  if (selectedVersion !== undefined && !systems.some((sys) => sys.systemVersion !== undefined)) {
    const available = systems
      .flatMap((sys) =>
        (sys.availableVersions ?? []).map((v) =>
          v.name ? `${sys.id}@${v.name} (${v.id})` : `${sys.id} (${v.id})`,
        ),
      )
      .join(", ")
    reportRefusal(
      [
        `REFUSED: reqcoon report found no stored system version matching "${selectedVersion}".`,
        `  available system versions: ${available || "(none)"}`,
        "  Run: reqcoon-records version list --workspace <dir>",
      ].join("\n"),
      eventOf("reqcoon", "cli", "refused"),
    )
    return 2
  }
  if (rest.includes("--json")) {
    await writeOut(`${JSON.stringify(report, null, 2)}\n`)
    return 0
  }
  printResult(`Alignment Report (${report.workspaceRoot})`)
  if (report.versionConfigurationName) {
    printResult(`System version configuration: ${report.versionConfigurationName}`)
  } else {
    printResult("System version configuration: (unversioned)")
  }
  printResult(
    `Overall (${report.systems.length} project(s)): ${report.rollup.state} | ${report.rollup.aligned}/${report.rollup.total} aligned, ` +
      `${report.rollup.stale} stale, ${report.rollup.drifted} drifted, ${report.rollup.unimplemented} open, ` +
      `${report.rollup.orphanImpl} orphan impl, ${report.rollup.incidents} incident(s)`,
  )
  printResult(rollupDocumentedStateLine(report.rollup))
  printResult(rollupTestResultLine(report.rollup))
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
    printResult(`    ${rollupDocumentedStateLine(r)}`)
    printResult(`    ${rollupTestResultLine(r)}`)
    for (const line of rollupReviewLines(r)) printResult(`    ${line}`)
    printResult(`    AI drafts: ${r.aiGenerated}`)
    if (sys.systemVersion) {
      const releaseSuffix = sys.release
        ? ` | release: ${sys.release.name ? `${sys.release.name} · ` : ""}${sys.release.tag} (${sys.release.revision.slice(0, 7)})`
        : ""
      printResult(
        `    version: ${sys.systemVersion.configurationName} (${sys.systemVersion.id})${releaseSuffix}`,
      )
    } else if (sys.release) {
      const relPrefix = sys.release.name ? `${sys.release.name} · ` : ""
      printResult(
        `    version: ${relPrefix}${sys.release.tag} (${sys.release.revision.slice(0, 7)})`,
      )
    } else {
      printResult("    version: (unknown)")
    }
    printResult(
      `    tests: ${formatKindTestSummary("unit", sys.testResultsByKind.unit)}, ${formatKindTestSummary("deployment", sys.testResultsByKind.deployment)}`,
    )
    if (sys.versionBindings) {
      printResult(
        `    version records: ${sys.versionBindings.auditReports.length} audit report(s), ` +
          `${sys.versionBindings.testReports.length} test report(s), ` +
          `${sys.versionBindings.releaseNotes.length} release note(s)`,
      )
    }
    const mapConns = sys.mapConnections
    if (mapConns) {
      for (const conn of mapConns.connections) {
        const srqSuffix = conn.srqs?.length ? ` (via ${conn.srqs.join(", ")})` : ""
        const recSuffix = conn.recommended ? " [recommended]" : ""
        printResult(`    map ${conn.from} -> ${conn.to} (${conn.type}) [${conn.place}]${recSuffix}${srqSuffix}`)
      }
      for (const lib of mapConns.libraries) {
        const srqSuffix = lib.srqs?.length ? ` (via ${lib.srqs.join(", ")})` : ""
        printResult(`    lib ${lib.role} ${lib.id} [${lib.place}]${srqSuffix}`)
      }
      for (const item of mapConns.notCheckable) {
        printResult(
          `    [not-checkable] mapped ${item.target}${item.srq ? ` (via ${item.srq})` : ""}: ${item.reason} -> ${item.wayOut}`,
        )
      }
    }
    for (const dep of sys.dependencies) {
      if (dep.kind === MAPPED_DEPENDENCY_KIND) continue
      printResult(`    -> ${dep.kind} ${dep.target}${dep.srq ? ` (via ${dep.srq})` : ""}`)
    }
    if (sys.workflows?.length) {
      const valid = sys.workflows.filter((w) => w.valid).length
      const kinds = [...new Set(sys.workflows.map((w) => w.kind))].sort().join(", ")
      printResult(`    workflows: ${valid}/${sys.workflows.length} valid (${kinds})`)
    }
    const incidents = sys.findings.filter((f) => f.severity === "incident")
    for (const inc of incidents) {
      printResult(`    [INCIDENT] ${inc.message}`)
    }
    const mapFindings = sys.findings.filter((f) => f.kind === "unconfirmed-mapped-dependency")
    for (const finding of mapFindings) {
      printResult(`    [FINDING] ${finding.message}`)
    }
  }
  return 0
}
