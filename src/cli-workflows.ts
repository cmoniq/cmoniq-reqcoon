import { existsSync } from "node:fs"
import { readFlag } from "./cli-args.js"
import { runWorkflowsNudgeCommand } from "./cli-workflows-nudge.js"
import type { AlignmentFinding } from "./core/findings.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./core/manifest.js"
import { evaluateWorkspace } from "./core/report.js"
import { buildWorkflowMapLayer } from "./core/workflow-map.js"
import { readActiveWorkflowNudgeDismissals } from "./core/workflow-nudge-dismissals.js"
import { collectUnwiredWorkflowNudges } from "./core/workflow-rizzdeck-nudge.js"
import { WORKFLOW_KIND_PATTERN, type EvaluatedWorkflowNode } from "./core/workflow-types.js"
import { eventOf } from "./logging/events.js"
import { reportRefusal } from "./logging/output.js"

/**
 * The `reqcoon workflows` subcommand (SRQ-REQ-097).
 *
 * Lists multi-kind anticipated workflows (`ui`, `agent`, `dev`, `ops`, `cli`, custom)
 * declared via `paths.workflows`, validates workflow contracts (`--check`, exit 1 on
 * findings), and emits a `@cmoniq/cmoniq-map` `LayerSnapshot` (`--map-layer`).
 */

const WORKFLOW_FINDING_KINDS: ReadonlySet<AlignmentFinding["kind"]> = new Set([
  "workflow-contract",
  "unknown-workflow-trace",
  "undeclared-workflow-dependency",
  "unknown-workflow-connection",
  "unknown-workflow-map-view",
])

interface WorkflowListingItem {
  readonly project: string
  readonly workflow: EvaluatedWorkflowNode
}

function isWorkflowFinding(finding: AlignmentFinding, workflowFiles: ReadonlySet<string>): boolean {
  if (WORKFLOW_FINDING_KINDS.has(finding.kind)) return true
  if (finding.nodeId && finding.nodeId.startsWith("WF-")) return true
  if (finding.kind === "broken-link" && finding.path && workflowFiles.has(finding.path)) return true
  return false
}

export async function runWorkflowsCommand(
  rest: readonly string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  if (rest[0] === "nudge") {
    return await runWorkflowsNudgeCommand(rest.slice(1), writeOut)
  }

  const projectFilter = readFlag(rest, "--project")
  const kindFilterRaw = readFlag(rest, "--kind")
  const kindFilter = kindFilterRaw?.trim().toLowerCase()
  const check = rest.includes("--check")
  const mapLayer = rest.includes("--map-layer")
  const asJson = rest.includes("--json")

  if (rest.includes("--kind") && (!kindFilter || !WORKFLOW_KIND_PATTERN.test(kindFilter))) {
    reportRefusal(
      [
        "REFUSED: reqcoon workflows received an invalid --kind value.",
        `  invalid workflow kind: ${kindFilterRaw ?? "(missing)"}`,
        "  expected a lowercase kebab-case workflow kind (e.g. ui, agent, dev, ops, cli).",
        "  Run: reqcoon workflows [--project <id>] [--kind <kind>] [--check] [--json]",
      ].join("\n"),
      eventOf("reqcoon", "cli", "refused"),
    )
    return 2
  }

  let targetManifestPaths: string[] | undefined
  const allManifests = discoverWorkspaceManifests(root).map(loadSystemManifest)
  if (projectFilter) {
    const matched = allManifests.filter((m) => m.id === projectFilter)
    if (matched.length === 0) {
      const known = allManifests.map((m) => m.id).join(", ") || "(none)"
      reportRefusal(
        [
          `REFUSED: reqcoon workflows found no registered project "${projectFilter}".`,
          `  known projects: ${known}`,
          "  Run: reqcoon workflows --root <dir>",
        ].join("\n"),
        eventOf("reqcoon", "cli", "refused"),
      )
      return 2
    }
    targetManifestPaths = matched.map((m) => m.manifestPath)
  }

  const report = evaluateWorkspace(root, targetManifestPaths)
  if (mapLayer) {
    const layer = buildWorkflowMapLayer(report)
    if (asJson) {
      await writeOut(`${JSON.stringify(layer, null, 2)}\n`)
    } else {
      const lines = [
        `Reqcoon Workflow Map Layer (${layer.entries.length} part(s), ${(layer.connections ?? []).length} connection(s))`,
        ...layer.entries.map((entry) => `  [${entry.state}] ${entry.part}: ${entry.text}`),
        ...(layer.connections ?? []).map(
          (conn) => `  [${conn.state}] ${conn.from} -> ${conn.to} (${conn.type}): ${conn.text}`,
        ),
      ]
      await writeOut(`${lines.join("\n")}\n`)
    }
    return 0
  }

  const manifestsById = new Map(allManifests.map((m) => [m.id, m]))
  const items: WorkflowListingItem[] = []
  const workflowFindings: Array<{ readonly project: string; readonly finding: AlignmentFinding }> = []
  const notChecked: Array<{ readonly project: string; readonly reason: string }> = []

  for (const sys of report.systems) {
    const manifest = manifestsById.get(sys.id)
    const wfFiles = new Set((manifest?.paths.workflows ?? []).map((p) => p.replace(/\\/g, "/")))
    if (wfFiles.size > 0 && manifest && !existsSync(manifest.rootDir)) {
      notChecked.push({ project: sys.id, reason: `project folder does not exist: ${manifest.rootDir}` })
    }
    const sysWorkflows = (sys.workflows ?? []).filter((wf) => !kindFilter || wf.kind === kindFilter)
    const matchedIds = new Set(sysWorkflows.map((wf) => wf.id))
    for (const wf of sysWorkflows) items.push({ project: sys.id, workflow: wf })

    for (const finding of sys.findings) {
      if (!isWorkflowFinding(finding, wfFiles)) continue
      if (kindFilter && finding.nodeId && finding.nodeId.startsWith("WF-") && !matchedIds.has(finding.nodeId)) {
        continue
      }
      workflowFindings.push({ project: sys.id, finding })
    }
  }

  const dismissals = readActiveWorkflowNudgeDismissals({ env: process.env })
  const nudges = collectUnwiredWorkflowNudges({
    workspaceRoot: root,
    manifests: allManifests,
    ...(projectFilter ? { projectFilter } : {}),
    ...(kindFilter ? { kindFilter } : {}),
    dismissals,
  })

  const ok = workflowFindings.length === 0
  const payload = {
    generatedAt: report.generatedAt,
    readOnly: true,
    ...(projectFilter ? { project: projectFilter } : {}),
    ...(kindFilter ? { kind: kindFilter } : {}),
    ok,
    totalWorkflows: items.length,
    workflows: items.map(({ project, workflow }) => ({ project, ...workflow })),
    notChecked,
    findings: workflowFindings.map(({ project, finding }) => ({ project, ...finding })),
    nudges,
  }

  if (asJson) {
    await writeOut(`${JSON.stringify(payload, null, 2)}\n`)
    return check && !ok ? 1 : 0
  }

  const lines: string[] = []
  const scope = [
    projectFilter ? `project=${projectFilter}` : "all projects",
    kindFilter ? `kind=${kindFilter}` : "all kinds",
  ].join(", ")
  lines.push(
    `Reqcoon workflows (${scope}) — ${items.length} workflow(s), ${workflowFindings.length} finding(s)`,
  )
  if (items.length === 0) {
    lines.push("  (no workflows declared)")
  }
  for (const { project, workflow: wf } of items) {
    const status = wf.valid ? "ok" : "invalid"
    const connSuffix = wf.connectionStates?.length
      ? ` · map=${wf.connectionStates.map((c) => `${c.from}->${c.to}(${c.type}):${c.place ?? c.status}`).join(",")}`
      : ""
    lines.push(
      `  [${project}] ${wf.id} (${wf.kind}, ${status}) hash=${wf.workflowHash} — ${wf.title} [${wf.file}:${wf.startLine}]${connSuffix}`,
    )
  }
  for (const { project, reason } of notChecked) {
    lines.push(`  [${project}] not checked: ${reason}`)
  }
  if (workflowFindings.length > 0) {
    lines.push("")
    lines.push("Workflow findings:")
    for (const { project, finding } of workflowFindings) {
      lines.push(`  - [${project}] (${finding.kind}) ${finding.message}`)
    }
  }
  if (nudges.length > 0) {
    lines.push("")
    lines.push("Rizzdeck nudges (non-blocking — workflows with Step commands not compiled by any rizzdeck):")
    for (const nudge of nudges) {
      lines.push(
        `  - [${nudge.project}] ${nudge.workflow} (${nudge.file}:${nudge.startLine}) — declare in a rizzdeck, or dismiss:`,
      )
      lines.push(`      ${nudge.snoozeCommand}`)
      lines.push(`      ${nudge.silenceCommand}`)
      lines.push(`      ${nudge.silenceProjectCommand}`)
    }
  }
  await writeOut(`${lines.join("\n")}\n`)
  return check && !ok ? 1 : 0
}
