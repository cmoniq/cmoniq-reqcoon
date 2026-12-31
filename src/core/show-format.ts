import type { ShowRequirementsResult } from "./query.js"
import { showReviewLines } from "./show-review-lines.js"

/**
 * The text of `reqcoon show`.
 *
 * It prints the requirement verbatim, with the state of each kind beside it: the
 * documented state, the test result, and the two reviews with the human and the agent
 * of each kind named apart.
 */
export function formatShowText(result: ShowRequirementsResult): string {
  const lines: string[] = []
  if (result.ontologyWarning) lines.push(result.ontologyWarning)
  for (const item of result.items) {
    lines.push(`=== [${item.project}] ${item.kind} ${item.id} ===`)
    if (item.systemVersion) {
      lines.push(`Version: ${item.systemVersion.configurationName} (${item.systemVersion.id})`)
    } else if (item.release) {
      const relPrefix = item.release.name ? `${item.release.name} · ` : ""
      lines.push(`Version: ${relPrefix}${item.release.tag} (${item.release.revision.slice(0, 7)})`)
    }
    if (item.textHash) lines.push(`Text hash: ${item.textHash}`)
    if (item.workflowKind) lines.push(`Workflow kind: ${item.workflowKind}${item.workflowValid === false ? " (INVALID)" : ""}`)
    if (item.workflowHash) lines.push(`Workflow hash: ${item.workflowHash}`)
    if (item.title) lines.push(`Title: ${item.title}`)
    if (item.area) lines.push(`Area: ${item.area}`)
    if (item.requirement) lines.push(`Requirement: ${item.requirement}`)
    if (item.verification) lines.push(`Verification: ${item.verification}`)
    if (item.alignmentState) {
      lines.push(
        `State: alignment=${item.alignmentState}, doc=${item.docState ?? "?"}, tests=${item.testStatus ?? "?"}`,
      )
    } else if (item.draftState) {
      lines.push(`Draft state: ${item.draftState}`)
    }
    if (item.agenticState) {
      const a = item.agenticState
      if (a.status === "not-audited") {
        lines.push("Agentic state: not-audited")
      } else if (a.status === "outdated") {
        lines.push(
          `Agentic state: outdated (last=${a.verdict ?? "?"}, confidence=${a.confidence ?? "?"}%)`,
        )
      } else {
        lines.push(`Agentic state: ${a.status} (confidence=${a.confidence ?? "?"}%)`)
      }
    }
    if (item.isAiDraft) {
      lines.push(
        `AI draft: awaiting human requirement review${item.aiReason ? ` — ${item.aiReason}` : ""}`,
      )
    }
    for (const line of showReviewLines({
      ...(item.requirementReview ? { requirement: item.requirementReview } : {}),
      ...(item.alignmentReview ? { alignment: item.alignmentReview } : {}),
    })) {
      lines.push(line)
    }
    if (item.authorityFor?.length) {
      lines.push(`Authority for: ${item.authorityFor.map((c) => `${c.label} [${c.id}]`).join(", ")}`)
    }
    for (const ref of item.dependsOn ?? []) {
      lines.push(`Depends on: ${ref.id} [${ref.project}]${ref.contract ? ` — ${ref.contract}` : ""}`)
    }
    for (const ref of item.requiredBy ?? []) {
      lines.push(`Required by: ${ref.id} [${ref.project}]${ref.contract ? ` — ${ref.contract}` : ""}`)
    }
    if (item.serves?.length) lines.push(`Serves: ${item.serves.join(", ")}`)
    if (item.visions?.length) lines.push(`Vision: ${item.visions.join(", ")}`)
    if (item.prqs?.length) lines.push(`PRQs: ${item.prqs.join(", ")}`)
    if (item.epics?.length) lines.push(`Epics: ${item.epics.join(", ")}`)
    if (item.realised?.length) lines.push(`Realised by: ${item.realised.join(", ")}`)
    lines.push(`File: ${item.file}`)
    if (item.impl?.length) lines.push(`IMPL: ${item.impl.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    if (item.tests?.length) lines.push(`TESTS: ${item.tests.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    if (item.docs?.length) lines.push(`DOCS: ${item.docs.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`)
    if (item.references?.length) {
      lines.push(
        `REFERENCES: ${item.references.map((f) => `${f.path}${f.exists ? (f.sha256 ? ` (${f.sha256})` : "") : " (MISSING)"}`).join(", ")}`,
      )
    }
    if (item.kind === "WF") {
      if (item.tracesTo?.length) lines.push(`Traces to: ${item.tracesTo.join(", ")}`)
      if (item.actorSurfaces) lines.push(`Actor & surfaces: ${item.actorSurfaces}`)
      if (item.trigger) lines.push(`Trigger: ${item.trigger}`)
      if (item.interactionBudget) lines.push(`Interaction budget: ${item.interactionBudget}`)
      if (item.successCriterion) lines.push(`Success criterion: ${item.successCriterion}`)
      if (item.mapView) {
        lines.push(`Map view: ${item.mapView}${item.mapViewStatus ? ` [${item.mapViewStatus}]` : ""}`)
      }
      if (item.connectionStates?.length) {
        lines.push("Connections (cmoniq-map):")
        for (const conn of item.connectionStates) {
          const tags = [conn.status, conn.place, conn.checkResult].filter(Boolean).join(", ")
          lines.push(`  - ${conn.from} -> ${conn.to} (${conn.type}) [${tags}]${conn.address ? ` @ ${conn.address}` : ""}`)
        }
      } else if (item.connections?.length) {
        lines.push(`Connections: ${item.connections.map((c) => `${c.from} -> ${c.to} (${c.type})`).join(", ")}`)
      }
      if (item.proofs?.length) {
        lines.push(
          `Proofs: ${item.proofs.map((p) => `${p.path} (${!p.exists ? "MISSING" : p.tagged ? "tagged" : "untagged"})`).join(", ")}`,
        )
      }
      if (item.steps?.length) {
        lines.push(`Steps: ${item.steps.length}${item.moments?.length ? ` · Moments: ${item.moments.join(", ")}` : ""}${item.hasStatechart ? " · stateDiagram-v2" : ""}`)
      }
      if (item.recoveryBranches?.length) {
        lines.push(`Recovery branches: ${item.recoveryBranches.length}`)
      }
    }
    if (item.workflows?.length) {
      lines.push(
        `WORKFLOWS: ${item.workflows.map((w) => {
          const ownerTag = w.project && w.project !== item.project ? `[${w.project}] ` : ""
          return `${ownerTag}${w.id} [${w.kind}] — ${w.title} (${w.file}${w.valid ? "" : ", INVALID"})`
        }).join(" | ")}`,
      )
    }
    if (item.content) {
      lines.push("--- Content ---")
      lines.push(item.content)
    }
    if (item.chain) {
      lines.push("--- Chain ---")
      if (item.chain.visions.length) lines.push(`  VIS:   ${item.chain.visions.map((v) => `${v.id} — ${v.title}`).join(" | ")}`)
      if (item.chain.prqs.length) lines.push(`  PRQs:  ${item.chain.prqs.map((p) => `${p.id} — ${p.title}`).join(" | ")}`)
      if (item.chain.epics.length) lines.push(`  Epics: ${item.chain.epics.map((e) => `${e.id} — ${e.title}`).join(" | ")}`)
      if (item.chain.ucs.length) lines.push(`  UCs:   ${item.chain.ucs.map((u) => `${u.id} — ${u.title}`).join(" | ")}`)
      if (item.chain.srqs.length) {
        lines.push(`  SRQs (${item.chain.srqs.length}):`)
        for (const s of item.chain.srqs) {
          lines.push(`    - ${s.id} [${s.alignmentState}, test=${s.testStatus}]: ${s.requirement}`)
        }
      }
      if (item.chain.edges.length) {
        lines.push(`  Edges: ${item.chain.edges.map((e) => `${e.from} --${e.kind}--> ${e.to}${e.place ? ` [${e.place}]` : ""}${e.srq ? ` (${e.srq})` : ""}`).join(" | ")}`)
      }
    }
    if (item.testsInfo) {
      lines.push("--- Tests ---")
      lines.push(`  Status: ${item.testsInfo.testStatus}`)
      if (item.testsInfo.linkedTestFiles.length) {
        lines.push(
          `  Linked test files: ${item.testsInfo.linkedTestFiles.map((f) => `${f.path}${f.exists ? "" : " (MISSING)"}`).join(", ")}`,
        )
      } else {
        lines.push("  Linked test files: (none)")
      }
      if (item.testsInfo.projectCommand) {
        lines.push(`  Project suite: ${item.testsInfo.projectCommand}`)
      }
      for (const c of item.testsInfo.caseCommands) {
        lines.push(`  Case [${c.srq}]: ${c.command}`)
      }
      if (item.testsInfo.lastRun) {
        lines.push(
          `  Last run: ${item.testsInfo.lastRun.status} (exit ${item.testsInfo.lastRun.exitCode}, ${item.testsInfo.lastRun.durationMs}ms at ${item.testsInfo.lastRun.generatedAt})`,
        )
      }
    }
    lines.push("")
  }
  if (result.notFound.length) {
    lines.push(`Not found: ${result.notFound.join(", ")}`)
  }
  return lines.join("\n").trimEnd() + "\n"
}
